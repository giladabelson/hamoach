// Vault model: file layout, frontmatter and the read/write operations behind each tool.
//
// Layout (plain Markdown with YAML frontmatter, readable in Obsidian or any editor):
//   projects/<name>/status.md       current state + next step
//   projects/<name>/decisions.md    dated decision log
//   projects/<name>/chats/*.md      chat summaries
//   tasks/*.md                      one file per task
//   meetings/*.md                   meeting notes
import YAML from "yaml";
import type { FileChange, Snapshot, Store } from "./store.js";
import { writeWithRetry } from "./store.js";
import { timezone } from "./config.js";

export const DIR = {
  projects: "projects",
  tasks: "tasks",
  meetings: "meetings",
  templates: "_templates",
};
const STATUS_FILE = "status.md";
const DECISIONS_FILE = "decisions.md";
const CHATS_DIR = "chats";

// ---------- dates (in HAMOACH_TIMEZONE, default UTC) ----------

function localParts(d = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone(),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour").replace("24", "00")}:${get("minute")}` };
}
export const today = () => localParts().date;
export const nowStamp = () => {
  const p = localParts();
  return `${p.date}T${p.time}`;
};

export function checkDate(value: string, field: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || isNaN(Date.parse(value))) {
    throw new Error(`${field} must be a date in YYYY-MM-DD format (got: ${value})`);
  }
  return value;
}

// ---------- frontmatter ----------

export interface Doc {
  data: Record<string, any>;
  body: string;
}

export function parseDoc(text: string): Doc {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: text };
  return { data: (YAML.parse(m[1]) as Record<string, any>) ?? {}, body: m[2] };
}

export function renderDoc(doc: Doc): string {
  const yaml = YAML.stringify(doc.data, { nullStr: "", lineWidth: 0 }).trimEnd();
  return `---\n${yaml}\n---\n${doc.body.replace(/^\n+/, "")}`;
}

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

// Replaces the content under "## heading" (up to the next "## "), or appends the section.
function setSection(body: string, heading: string, content: string): string {
  const lines = body.split("\n");
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (start === -1) return `${body.trimEnd()}\n\n## ${heading}\n${content}\n`;
  let end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  if (end === -1) end = lines.length;
  const before = lines.slice(0, start + 1);
  const after = lines.slice(end);
  return [...before, content, "", ...after].join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

// Strips path separators and other characters that are unsafe in file names.
function safeName(title: string): string {
  return title.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\.{2,}/g, ".").replace(/\s+/g, " ").trim().slice(0, 60) || "untitled";
}

// ---------- projects ----------

export function listProjects(snap: Snapshot): string[] {
  const names = new Set<string>();
  const prefix = `${DIR.projects}/`;
  const suffix = `/${STATUS_FILE}`;
  for (const p of snap.files.keys()) {
    if (!p.startsWith(prefix) || !p.endsWith(suffix)) continue;
    const name = p.slice(prefix.length, -suffix.length);
    if (name && !name.includes("/")) names.add(name);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

const norm = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

export function resolveProject(snap: Snapshot, name: string): string {
  const all = listProjects(snap);
  const hit = all.find((p) => norm(p) === norm(name));
  if (hit) return hit;
  throw new Error(
    all.length
      ? `No project named "${name}". Existing projects: ${all.join(", ")}. Use create_project to add a new one.`
      : `No project named "${name}". The vault has no projects yet; call create_project first.`,
  );
}

const statusPath = (project: string) => `${DIR.projects}/${project}/${STATUS_FILE}`;
const decisionsPath = (project: string) => `${DIR.projects}/${project}/${DECISIONS_FILE}`;

export interface ProjectStatus {
  project: string;
  state: string;
  next_step: string;
  updated: string;
}

export function readStatus(snap: Snapshot, project: string): ProjectStatus {
  const { data } = parseDoc(snap.files.get(statusPath(project)) ?? "");
  return { project, state: str(data.state), next_step: str(data.next_step), updated: str(data.updated) };
}

// ---------- tasks ----------

export interface Task {
  path: string;
  id: string;
  title: string;
  project: string;
  status: string;
  due: string;
  created: string;
  completed: string;
  calendar_event_id: string;
  postponed_count: number;
}

export function listAllTasks(snap: Snapshot): Task[] {
  const tasks: Task[] = [];
  for (const [p, text] of snap.files) {
    if (!p.startsWith(`${DIR.tasks}/`)) continue;
    const { data } = parseDoc(text);
    if (data.type !== "task") continue;
    tasks.push({
      path: p,
      id: str(data.id),
      title: str(data.title),
      project: str(data.project),
      status: str(data.status) || "open",
      due: str(data.due),
      created: str(data.created),
      completed: str(data.completed),
      calendar_event_id: str(data.calendar_event_id),
      postponed_count: Number(data.postponed_count) || 0,
    });
  }
  return tasks.sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999") || a.created.localeCompare(b.created));
}

export const isOverdue = (t: Task, day = today()) => t.status === "open" && !!t.due && t.due < day;

function newTaskId(snap: Snapshot): string {
  const d = today().replace(/-/g, "").slice(2);
  const taken = new Set(listAllTasks(snap).map((t) => t.id));
  for (;;) {
    const id = `t${d}-${Math.random().toString(36).slice(2, 5)}`;
    if (!taken.has(id)) return id;
  }
}

function taskFile(input: { title: string; project: string; due?: string }, id: string): FileChange {
  const doc: Doc = {
    data: {
      type: "task",
      id,
      title: input.title,
      project: input.project,
      status: "open",
      due: input.due || null,
      created: today(),
      completed: null,
      calendar_event_id: null,
      postponed_count: 0,
      updated: nowStamp(),
    },
    body: `# ${input.title}\n\nProject: [[${statusPath(input.project).replace(/\.md$/, "")}|${input.project}]]\n`,
  };
  return { path: `${DIR.tasks}/${safeName(input.title)} (${id}).md`, content: renderDoc(doc) };
}

function findTask(snap: Snapshot, id: string): { path: string; doc: Doc } {
  const clean = id.trim();
  for (const [p, text] of snap.files) {
    if (!p.startsWith(`${DIR.tasks}/`)) continue;
    const doc = parseDoc(text);
    if (doc.data.type === "task" && str(doc.data.id) === clean) return { path: p, doc };
  }
  throw new Error(`No task with id ${clean}. Use list_tasks to find task ids.`);
}

const taskLine = (t: Task) =>
  `- [${t.id}] ${t.title} | ${t.project}${t.due ? ` | due: ${t.due}` : ""}${t.status === "done" ? " | done" : ""}${t.postponed_count ? ` | postponed ${t.postponed_count}x` : ""}${t.calendar_event_id ? ` | calendar: ${t.calendar_event_id}` : ""}`;

// ---------- read operations ----------

export function overview(snap: Snapshot): string {
  const day = today();
  const tasks = listAllTasks(snap).filter((t) => t.status === "open");
  const overdue = tasks.filter((t) => isOverdue(t, day));
  const projects = listProjects(snap);
  const out: string[] = [`Today: ${day}`, "", "## Projects"];
  if (!projects.length) out.push("No projects yet. Create one with create_project.");
  for (const p of projects) {
    const s = readStatus(snap, p);
    const count = tasks.filter((t) => t.project === p).length;
    out.push(`- ${p}: ${s.state || "(no status)"}${s.next_step ? ` | next: ${s.next_step}` : ""}${count ? ` | ${count} open tasks` : ""}${s.updated ? ` | updated ${s.updated}` : ""}`);
  }
  out.push("", "## Overdue tasks");
  out.push(...(overdue.length ? overdue.map(taskLine) : ["None"]));
  out.push("", "## Open tasks by project");
  const byProject = new Map<string, Task[]>();
  for (const t of tasks) byProject.set(t.project, [...(byProject.get(t.project) ?? []), t]);
  if (!byProject.size) out.push("None");
  for (const [p, list] of byProject) out.push(`### ${p}`, ...list.map(taskLine));
  out.push("", "## Recent updates");
  out.push(...(snap.recent.length ? snap.recent.map((c) => `- ${c.date.slice(0, 10)}: ${c.message}`) : ["None"]));
  return out.join("\n");
}

export function projectDetails(snap: Snapshot, name: string): string {
  const project = resolveProject(snap, name);
  const s = readStatus(snap, project);
  const out = [`# ${project}`, "", `Current status: ${s.state || "(empty)"}`, `Next step: ${s.next_step || "(empty)"}`, `Updated: ${s.updated || "-"}`];

  const tasks = listAllTasks(snap).filter((t) => t.project === project && t.status === "open");
  out.push("", "## Open tasks", ...(tasks.length ? tasks.map(taskLine) : ["None"]));

  const decisions = parseDoc(snap.files.get(decisionsPath(project)) ?? "").body;
  const entries = decisions.split(/\n(?=### )/).filter((e) => e.startsWith("### "));
  out.push("", "## Recent decisions", ...(entries.length ? entries.slice(-10).map((e) => e.trim()) : ["None"]));

  const chatPrefix = `${DIR.projects}/${project}/${CHATS_DIR}/`;
  const chats = [...snap.files.entries()]
    .filter(([p]) => p.startsWith(chatPrefix))
    .map(([p, text]) => ({ p, doc: parseDoc(text) }))
    .sort((a, b) => str(b.doc.data.updated).localeCompare(str(a.doc.data.updated)))
    .slice(0, 5);
  out.push("", "## Recent chats");
  if (!chats.length) out.push("None");
  for (const c of chats) {
    const summary = c.doc.body.match(/## Summary\n([\s\S]*?)(\n## |$)/)?.[1].trim() ?? "";
    out.push(`- ${str(c.doc.data.date)} ${str(c.doc.data.title) || c.p.slice(chatPrefix.length, -3)}: ${summary.slice(0, 400)}`);
  }

  const meetings = [...snap.files.entries()]
    .filter(([p]) => p.startsWith(`${DIR.meetings}/`))
    .map(([p, text]) => ({ p, doc: parseDoc(text) }))
    .filter((m) => m.doc.data.project === project)
    .slice(-3);
  if (meetings.length) out.push("", "## Recent meetings", ...meetings.map((m) => `- ${m.p.slice(DIR.meetings.length + 1, -3)}`));
  return out.join("\n");
}

export type TaskFilter = "open" | "overdue" | "done" | "no_due" | "all";

export function tasksList(snap: Snapshot, filter: TaskFilter, project?: string): string {
  const day = today();
  const proj = project ? resolveProject(snap, project) : undefined;
  const tasks = listAllTasks(snap).filter((t) => {
    if (proj && t.project !== proj) return false;
    switch (filter) {
      case "open": return t.status === "open";
      case "overdue": return isOverdue(t, day);
      case "done": return t.status === "done";
      case "no_due": return t.status === "open" && !t.due;
      default: return true;
    }
  });
  return tasks.length ? tasks.map(taskLine).join("\n") : "No tasks found.";
}

export function searchVault(snap: Snapshot, query: string): string {
  const q = norm(query);
  if (!q) throw new Error("A search term is required");
  const hits: string[] = [];
  for (const [p, text] of snap.files) {
    if (p.startsWith(`${DIR.templates}/`)) continue;
    const lines = text.split("\n").filter((l) => norm(l).includes(q));
    const nameHit = norm(p).includes(q);
    if (!lines.length && !nameHit) continue;
    hits.push(`### ${p}`, ...lines.slice(0, 3).map((l) => `> ${l.trim().slice(0, 200)}`));
    if (hits.length > 120) break;
  }
  return hits.length ? hits.join("\n") : `Nothing found for "${query}".`;
}

// ---------- write operations ----------

export async function createProject(store: Store, rawName: string, state = "", nextStep = ""): Promise<string> {
  const name = safeName(rawName);
  return writeWithRetry(store, (snap) => {
    const existing = listProjects(snap).find((p) => norm(p) === norm(name));
    if (existing) throw new Error(`Project "${existing}" already exists.`);
    const doc: Doc = {
      data: { type: "status", project: name, state, next_step: nextStep, updated: nowStamp() },
      body: `# ${name}\n\n## Current status\n${state}\n\n## Next step\n${nextStep}\n`,
    };
    return {
      changes: [{ path: statusPath(name), content: renderDoc(doc) }],
      message: `Create project: ${name}`,
      result: `Project "${name}" created.`,
    };
  });
}

export async function updateStatus(store: Store, name: string, state: string, nextStep: string): Promise<string> {
  return writeWithRetry(store, (snap) => {
    const project = resolveProject(snap, name);
    const doc = parseDoc(snap.files.get(statusPath(project))!);
    doc.data.state = state;
    doc.data.next_step = nextStep;
    doc.data.updated = nowStamp();
    doc.body = setSection(setSection(doc.body, "Current status", state), "Next step", nextStep);
    return {
      changes: [{ path: statusPath(project), content: renderDoc(doc) }],
      message: `Update status: ${project}`,
      result: `Status of ${project} updated.`,
    };
  });
}

function decisionEntry(decision: string, reason: string): string {
  return `### ${today()}\n- **Decision:** ${decision}\n- **Reason:** ${reason}\n`;
}

function appendDecisions(snap: Snapshot, project: string, entries: string[]): FileChange {
  const doc = parseDoc(snap.files.get(decisionsPath(project)) ?? "");
  doc.data = { type: "decisions", project, ...doc.data, updated: nowStamp() };
  if (!doc.body.trim()) doc.body = `# Decisions: ${project}\n`;
  doc.body = `${doc.body.trimEnd()}\n\n${entries.join("\n")}`;
  return { path: decisionsPath(project), content: renderDoc(doc) };
}

export async function addDecision(store: Store, name: string, decision: string, reason: string): Promise<string> {
  return writeWithRetry(store, (snap) => {
    const project = resolveProject(snap, name);
    return {
      changes: [appendDecisions(snap, project, [decisionEntry(decision, reason)])],
      message: `Add decision: ${project}`,
      result: `Decision logged for ${project}.`,
    };
  });
}

export async function addTask(store: Store, title: string, name: string, due?: string): Promise<string> {
  if (due) checkDate(due, "due");
  return writeWithRetry(store, (snap) => {
    const project = resolveProject(snap, name);
    const id = newTaskId(snap);
    return {
      changes: [taskFile({ title, project, due }, id)],
      message: `Add task ${id}: ${project}`,
      result: `Created task ${id}: ${title}${due ? ` (due ${due})` : " (no due date)"}.`,
    };
  });
}

function editTask(store: Store, id: string, edit: (doc: Doc) => { message: string; result: string }): Promise<string> {
  return writeWithRetry(store, (snap) => {
    const { path, doc } = findTask(snap, id);
    const { message, result } = edit(doc);
    doc.data.updated = nowStamp();
    return { changes: [{ path, content: renderDoc(doc) }], message, result };
  });
}

export async function completeTask(store: Store, id: string): Promise<string> {
  return editTask(store, id, (doc) => {
    doc.data.status = "done";
    doc.data.completed = today();
    return { message: `Complete task ${doc.data.id}`, result: `Task ${doc.data.id} (${doc.data.title}) marked as done.` };
  });
}

export async function setCalendarEventId(store: Store, id: string, eventId: string): Promise<string> {
  return editTask(store, id, (doc) => {
    doc.data.calendar_event_id = eventId.trim() || null;
    return {
      message: `Link task ${doc.data.id} to calendar event`,
      result: eventId.trim()
        ? `Task ${doc.data.id} linked to calendar event ${eventId.trim()}.`
        : `Calendar link removed from task ${doc.data.id}.`,
    };
  });
}

export async function postponeTask(store: Store, id: string, newDue: string): Promise<string> {
  checkDate(newDue, "new_due");
  return editTask(store, id, (doc) => {
    const old = str(doc.data.due);
    doc.data.due = newDue;
    doc.data.postponed_count = (Number(doc.data.postponed_count) || 0) + 1;
    return {
      message: `Postpone task ${doc.data.id} to ${newDue}`,
      result: `Task ${doc.data.id} moved${old ? ` from ${old}` : ""} to ${newDue}. Postponed ${doc.data.postponed_count} time(s).`,
    };
  });
}

function uniquePath(snap: Snapshot, dir: string, base: string): string {
  let p = `${dir}/${base}.md`;
  for (let i = 2; snap.files.has(p); i++) p = `${dir}/${base} ${i}.md`;
  return p;
}

const bullets = (items: string[]) => (items.length ? items.map((i) => `- ${i}`).join("\n") : "- None");

export async function logChatSummary(
  store: Store,
  name: string,
  title: string,
  summary: string,
  decisions: string[],
  tasks: { title: string; due?: string }[],
): Promise<string> {
  for (const t of tasks) if (t.due) checkDate(t.due, `due of "${t.title}"`);
  return writeWithRetry(store, (snap) => {
    const project = resolveProject(snap, name);
    const day = today();
    const chatPath = uniquePath(snap, `${DIR.projects}/${project}/${CHATS_DIR}`, `${day} ${safeName(title)}`);
    const chatLink = `[[${chatPath.replace(/\.md$/, "")}|${title}]]`;

    const changes: FileChange[] = [];
    const taskLinks: string[] = [];
    const work: Snapshot = { ...snap, files: new Map(snap.files) };
    for (const t of tasks) {
      const id = newTaskId(work);
      const file = taskFile({ title: t.title, project, due: t.due }, id);
      work.files.set(file.path, file.content!);
      changes.push(file);
      taskLinks.push(`[[${file.path.replace(/\.md$/, "")}|${t.title}]] (${id})${t.due ? ` due ${t.due}` : ""}`);
    }
    if (decisions.length) {
      changes.push(appendDecisions(snap, project, decisions.map((d) => decisionEntry(d, `From chat ${chatLink}`))));
    }
    const doc: Doc = {
      data: { type: "chat", project, title, date: day, updated: nowStamp() },
      body: `# ${title}\n\n## Summary\n${summary}\n\n## Decisions\n${bullets(decisions)}\n\n## Tasks\n${bullets(taskLinks)}\n`,
    };
    changes.push({ path: chatPath, content: renderDoc(doc) });
    return {
      changes,
      message: `Log chat summary: ${project}`,
      result: `Chat summary saved to ${chatPath}. Added ${decisions.length} decision(s) and ${tasks.length} task(s).`,
    };
  });
}

export async function saveMeeting(
  store: Store,
  name: string,
  title: string,
  people: string[],
  summary: string,
  transcript?: string,
): Promise<string> {
  return writeWithRetry(store, (snap) => {
    const project = resolveProject(snap, name);
    const day = today();
    const p = uniquePath(snap, DIR.meetings, `${day} ${safeName(title)}`);
    const doc: Doc = {
      data: { type: "meeting", project, date: day, people, updated: nowStamp() },
      body:
        `# ${title}\n\nProject: [[${statusPath(project).replace(/\.md$/, "")}|${project}]]\n\n` +
        `## Participants\n${bullets(people.map((x) => `[[${x}]]`))}\n\n## Summary\n${summary}\n` +
        (transcript ? `\n## Transcript\n${transcript}\n` : ""),
    };
    return {
      changes: [{ path: p, content: renderDoc(doc) }],
      message: `Save meeting: ${project}`,
      result: `Meeting saved to ${p}.`,
    };
  });
}
