// End-to-end check of authentication and the MCP endpoint over real HTTP, against a fresh empty vault.
// Usage: npx tsx test/oauth-flow.ts
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHttpServer } from "../lib/http-server.js";

const PASSWORD = "test-password-" + randomBytes(4).toString("hex");
const API_KEY = randomBytes(32).toString("hex");

async function main() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "hamoach-oauth-"));
  const server = createHttpServer();
  try {
    process.env.STORAGE = "local";
    process.env.VAULT_DIR = dir;
    delete process.env.PUBLIC_URL;
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://localhost:${(server.address() as any).port}`;
    const form = (o: Record<string, string>) => ({
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(o).toString(),
      redirect: "manual" as const,
    });
    const mcp = (token: string, body: unknown) =>
      fetch(`${base}/mcp`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify(body),
      });
    const LIST = { jsonrpc: "2.0", id: 1, method: "tools/list" };

    // 0. No secrets configured -> nothing is served, not even with an empty bearer
    delete process.env.ACCESS_PASSWORD;
    delete process.env.AUTH_SECRET;
    delete process.env.MCP_API_KEY;
    assert.equal((await mcp("", LIST)).status, 503);
    process.env.ACCESS_PASSWORD = "short";
    process.env.AUTH_SECRET = randomBytes(32).toString("hex");
    assert.equal((await mcp("", LIST)).status, 503, "weak password must be refused");
    process.env.ACCESS_PASSWORD = PASSWORD;
    console.log("0. missing or weak secrets -> 503, nothing served: OK");

    // 1. No token -> 401 pointing to metadata; API key not set -> empty/any key rejected
    const r1 = await mcp("", LIST);
    assert.equal(r1.status, 401);
    assert.match(r1.headers.get("www-authenticate")!, /resource_metadata=".*\/\.well-known\/oauth-protected-resource"/);
    assert.equal((await mcp(API_KEY, LIST)).status, 401);
    console.log("1. no token -> 401 with resource_metadata: OK");

    // 2. Metadata
    const prm = await (await fetch(`${base}/.well-known/oauth-protected-resource/mcp`)).json();
    const asm = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json();
    assert.equal(prm.resource, `${base}/mcp`);
    assert.equal(asm.token_endpoint, `${base}/token`);
    console.log("2. metadata: OK");

    // 3. Registration: foreign redirect rejected; claude.ai, Cursor and localhost accepted
    const regPost = (uris: string[]) =>
      fetch(`${base}/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ redirect_uris: uris, client_name: "t" }) });
    assert.equal((await regPost(["https://evil.example/cb"])).status, 400);
    assert.equal((await regPost(["cursor://anysphere.cursor-mcp/oauth/callback"])).status, 201);
    assert.equal((await regPost(["http://localhost:33418/callback"])).status, 201);
    const redirect = "https://claude.ai/api/mcp/auth_callback";
    const reg = await (await regPost([redirect])).json();
    assert.ok(reg.client_id);
    console.log("3. registration (foreign redirect rejected, Claude/Cursor/localhost accepted): OK");

    // 4. Authorize page, wrong and right password
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const params = { response_type: "code", client_id: reg.client_id, redirect_uri: redirect, code_challenge: challenge, code_challenge_method: "S256", state: "xyz" };
    const pageRes = await fetch(`${base}/authorize?${new URLSearchParams(params)}`);
    assert.equal(pageRes.status, 200);
    assert.match(await pageRes.text(), /Enter the access password/);
    assert.equal((await fetch(`${base}/authorize`, form({ ...params, password: "nope" }))).status, 401);
    const right = await fetch(`${base}/authorize`, form({ ...params, password: PASSWORD }));
    assert.equal(right.status, 302);
    const loc = new URL(right.headers.get("location")!);
    assert.equal(loc.origin + loc.pathname, redirect);
    assert.equal(loc.searchParams.get("state"), "xyz");
    const code = loc.searchParams.get("code")!;
    console.log("4. authorize (wrong password 401, right password redirects): OK");

    // 5. Token exchange: wrong verifier fails, right succeeds
    assert.equal((await fetch(`${base}/token`, form({ grant_type: "authorization_code", code, redirect_uri: redirect, client_id: reg.client_id, code_verifier: "wrong" }))).status, 400);
    const tok = await (await fetch(`${base}/token`, form({ grant_type: "authorization_code", code, redirect_uri: redirect, client_id: reg.client_id, code_verifier: verifier }))).json();
    assert.ok(tok.access_token && tok.refresh_token);
    console.log("5. token exchange with PKCE: OK");

    // 6. MCP with token: write, read, search over HTTP
    const init = await mcp(tok.access_token, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
    assert.equal(init.status, 200);
    const list = await (await mcp(tok.access_token, LIST)).json();
    assert.equal(list.result.tools.length, 13);
    const callTool = async (token: string, name: string, args: Record<string, unknown> = {}) =>
      (await (await mcp(token, { jsonrpc: "2.0", id: 9, method: "tools/call", params: { name, arguments: args } })).json()).result.content[0].text as string;
    assert.match(await callTool(tok.access_token, "create_project", { project: "HTTP Project" }), /created/);
    assert.match(await callTool(tok.access_token, "get_overview"), /HTTP Project/);
    assert.match(await callTool(tok.access_token, "search", { query: "http project" }), /status\.md/);
    console.log("6. MCP initialize, tools/list (13), write/read/search over HTTP: OK");

    // 7. Refresh, and a refresh token is not accepted as an access token
    const ref = await (await fetch(`${base}/token`, form({ grant_type: "refresh_token", refresh_token: tok.refresh_token }))).json();
    assert.ok(ref.access_token);
    assert.equal((await mcp(tok.refresh_token, LIST)).status, 401);
    console.log("7. refresh works, refresh token rejected at /mcp: OK");

    // 8. Static API key
    process.env.MCP_API_KEY = API_KEY;
    assert.equal((await mcp(API_KEY, LIST)).status, 200);
    assert.equal((await mcp(API_KEY.slice(0, -1) + "x", LIST)).status, 401);
    console.log("8. MCP_API_KEY accepted, wrong key rejected: OK");

    // 9. Dashboard requires the password
    const dash = await fetch(`${base}/`, { redirect: "manual" });
    assert.match(await dash.text(), /Enter the access password/);
    const login = await fetch(`${base}/`, form({ password: PASSWORD }));
    assert.equal(login.status, 303);
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    assert.match(await (await fetch(`${base}/`, { headers: { Cookie: cookie } })).text(), /HTTP Project/);
    console.log("9. dashboard behind password: OK");

    // 10. Changing the password revokes existing tokens
    process.env.ACCESS_PASSWORD = "changed-password-123";
    assert.equal((await mcp(ref.access_token, LIST)).status, 401);
    console.log("10. password change revokes tokens: OK");

    console.log("\nAUTH FLOW PASSED");
  } finally {
    server.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
