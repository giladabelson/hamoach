// Runs the same handlers as the Vercel deployment in a plain Node HTTP server,
// using the routes from vercel.json. Used by `npm start` and by the tests.
import http from "node:http";
import { readFileSync } from "node:fs";
import dashboardHandler from "../api/dashboard.js";
import mcpHandler from "../api/mcp.js";
import oauthHandler from "../api/oauth.js";

const MAX_BODY = 5 * 1024 * 1024; // 5 MB, enough for long meeting transcripts

const handlers: Record<string, (req: any, res: any) => unknown> = {
  "/api/dashboard": dashboardHandler,
  "/api/mcp": mcpHandler,
  "/api/oauth": oauthHandler,
};

const routes: { source: string; destination: string }[] = JSON.parse(
  readFileSync(new URL("../vercel.json", import.meta.url), "utf8"),
).rewrites;

function route(pathname: string): URL | null {
  for (const r of routes) {
    const re = new RegExp("^" + r.source.replace(/\./g, "\\.").replace("/:path*", "(/.*)?") + "$");
    if (re.test(pathname)) return new URL(r.destination, "http://x");
  }
  return null;
}

export function createHttpServer(): http.Server {
  return http.createServer(async (req, res: any) => {
    res.status = (s: number) => ((res.statusCode = s), res);
    res.json = (o: unknown) => (res.setHeader("Content-Type", "application/json"), res.end(JSON.stringify(o)), res);
    res.send = (s: string) => (res.end(s), res);
    res.redirect = (s: number, to: string) => (res.writeHead(s, { Location: to }), res.end(), res);
    try {
      const url = new URL(req.url!, "http://localhost");
      const dest = route(url.pathname);
      const handler = dest && handlers[dest.pathname];
      if (!handler) return res.status(404).send("Not found");

      const chunks: Buffer[] = [];
      let size = 0;
      for await (const c of req) {
        size += (c as Buffer).length;
        if (size > MAX_BODY) return res.status(413).send("Request too large");
        chunks.push(c as Buffer);
      }
      const raw = Buffer.concat(chunks).toString();
      const type = String(req.headers["content-type"] ?? "");
      let body: unknown;
      try {
        body = !raw ? undefined : type.includes("json") ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw));
      } catch {
        return res.status(400).json({ error: "invalid_json" });
      }
      (req as any).body = body;
      (req as any).query = { ...Object.fromEntries(url.searchParams), ...Object.fromEntries(dest.searchParams) };
      await handler(req, res);
    } catch (e) {
      console.error("hamoach: request failed:", (e as Error).message);
      if (!res.headersSent) res.status(500).json({ error: "internal_error" });
    }
  });
}
