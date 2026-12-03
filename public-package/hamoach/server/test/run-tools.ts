// Calls every tool at least once against a fresh, empty local vault and checks the results.
// Usage: npx tsx test/run-tools.ts            (uses a new temporary folder, deleted afterwards)
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { LocalStore } from "../lib/store.js";
import { createServer } from "../lib/tools.js";
import { parseDoc } from "../lib/vault.js";

const EXPECTED_TOOLS = [
  "add_decision", "add_task", "complete_task", "create_project", "get_overview", "get_project", "list_tasks",
  "log_chat_summary", "postpone_task", "save_meeting", "search", "set_calendar_event_id", "update_status",
];
const PROJECT = "Test Project";

async function main() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "hamoach-test-"));
  const store = new LocalStore(dir);
  try {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer(store).connect(a);
    const client = new Client({ name: "test", version: "1" });
    await client.connect(b);

    const tools = (await client.listTools()).tools.map((t) => t.name).sort();
    console.log("tools:", tools.join(", "));
    assert.deepEqual(tools, EXPECTED_TOOLS);
    const used = new Set<string>();

    const call = async (name: string, args: Record<string, unknown> = {}, expectError = false) => {
      used.add(name);
      const r: any = await client.callTool({ name, arguments: args });
      const text = r.content[0].text as string;
      console.log(`\n=== ${name} ${expectError ? "(expect error)" : ""}\n${text.slice(0, 500)}`);
      assert.equal(!!r.isError, expectError, `${name} isError=${r.isError}: ${text}`);
      return text;
    };
    const files = async () => (await store.snapshot()).files;
    const taskByTitle = async (title: string) =>
      [...(await files()).entries()].map(([p, t]) => ({ p, d: parseDoc(t).data })).find((x) => x.d.title === title)!;

    // empty vault
    assert.match(await call("get_overview"), /No projects yet/);
    await call("get_project", { project: PROJECT }, true);

    // create + read
    await call("create_project", { project: PROJECT });
    await call("create_project", { project: "test project" }, true); // duplicate, case-insensitive
    assert.ok((await files()).has(`projects/${PROJECT}/status.md`));

    await call("update_status", { project: PROJECT, status: "In testing", next_step: "Finish the test" });
    const st = parseDoc((await files()).get(`projects/${PROJECT}/status.md`)!);
    assert.equal(st.data.state, "In testing");
    assert.match(st.body, /## Next step\nFinish the test/);

    await call("add_decision", { project: PROJECT, decision: "Use plain Markdown", reason: "Readable everywhere" });
    assert.match((await files()).get(`projects/${PROJECT}/decisions.md`)!, /\*\*Decision:\*\* Use plain Markdown/);

    await call("add_task", { title: "Dated task", project: PROJECT, due: "2020-01-01" });
    await call("add_task", { title: "Undated task", project: PROJECT });
    const dated = await taskByTitle("Dated task");
    const undated = await taskByTitle("Undated task");
    assert.equal(dated.d.due, "2020-01-01");
    assert.equal(undated.d.due, null);
    assert.equal(undated.d.status, "open");

    const overdue = await call("list_tasks", { filter: "overdue", project: PROJECT });
    assert.ok(overdue.includes(dated.d.id) && !overdue.includes(undated.d.id), "undated task must never be overdue");
    assert.ok((await call("list_tasks", { filter: "no_due", project: PROJECT })).includes(undated.d.id));

    await call("postpone_task", { id: dated.d.id, new_due: "2099-12-31" });
    const postponed = await taskByTitle("Dated task");
    assert.equal(postponed.d.due, "2099-12-31");
    assert.equal(postponed.d.postponed_count, 1);

    await call("set_calendar_event_id", { id: dated.d.id, calendar_event_id: "test-event-123" });
    assert.equal((await taskByTitle("Dated task")).d.calendar_event_id, "test-event-123");

    await call("complete_task", { id: undated.d.id });
    const done = await taskByTitle("Undated task");
    assert.equal(done.d.status, "done");
    assert.ok((await files()).has(done.p), "complete_task must not delete");
    assert.ok((await call("list_tasks", { filter: "done" })).includes(undated.d.id));

    await call("log_chat_summary", {
      project: PROJECT,
      title: "Planning chat",
      summary: "Agreed on the plan",
      decisions: ["Ship weekly"],
      tasks: [{ title: "Task from chat", due: "2099-01-01" }],
    });
    const f = await files();
    assert.ok([...f.keys()].some((p) => p.startsWith(`projects/${PROJECT}/chats/`)));
    assert.match(f.get(`projects/${PROJECT}/decisions.md`)!, /Ship weekly/);
    assert.ok(await taskByTitle("Task from chat"));

    await call("save_meeting", { project: PROJECT, title: "Kickoff", people: ["Alex"], summary: "Met the team", transcript: "Hello" });
    assert.ok([...(await files()).keys()].some((p) => p.startsWith("meetings/") && p.includes("Kickoff")));

    const proj = await call("get_project", { project: "test PROJECT" }); // name match is case-insensitive
    assert.ok(proj.includes("In testing") && proj.includes("Task from chat") && proj.includes("Planning chat") && proj.includes("Kickoff"));

    const ov = await call("get_overview");
    assert.ok(ov.includes(PROJECT) && ov.includes("Create project") && ov.includes("Save meeting"));

    const found = await call("search", { query: "plain markdown" });
    assert.ok(found.includes("decisions.md"));
    assert.match(await call("search", { query: "zzz-nothing" }), /Nothing found/);

    // error paths
    await call("complete_task", { id: "t000000-xxx" }, true);
    await call("add_task", { title: "x", project: PROJECT, due: "31/12/2026" }, true);
    await call("create_project", { project: "../../escape" }); // separators are stripped, stays inside the vault
    assert.ok([...(await files()).keys()].every((p) => !p.includes("..")));

    assert.deepEqual([...used].sort(), EXPECTED_TOOLS, "every tool must be exercised");
    console.log("\nALL TOOL CHECKS PASSED (13/13 tools exercised)");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
