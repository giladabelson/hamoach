---
name: hamoach
description: Gives the agent a persistent project memory (status, tasks, decisions, chat and meeting summaries) through the hamoach MCP server, stored as plain Markdown. Use it when a chat is about one of the user's ongoing projects, when the user asks what is open, overdue or was decided, or says to remember, save, summarize or add a task.
---

# hamoach: shared project memory

hamoach ("the Brain") is an MCP server that keeps one memory for all of the user's chats and agents. Each project has a status and next step, a decision log, chat summaries and tasks. Everything is stored as Markdown files the user owns.

These instructions assume the `hamoach` MCP server is connected (see README.md for setup). If none of the tools below are available, tell the user the hamoach server is not connected and point them to README.md. Do not pretend to save anything.

## Tools

| Tool | Kind | Use it to |
| --- | --- | --- |
| `get_overview` | read | See every project, overdue and open tasks, recent updates |
| `get_project` | read | Load one project's status, tasks, decisions and recent chats |
| `list_tasks` | read | List tasks with their ids (filters: open, overdue, done, no_due, all) |
| `search` | read | Full-text search over everything in the Brain |
| `create_project` | write | Start tracking a new project |
| `update_status` | write | Overwrite a project's current status and next step |
| `add_decision` | write | Append one dated decision to a project's log |
| `add_task` | write | Create one task, optionally with a due date |
| `complete_task` | write | Mark a task done (never deletes) |
| `postpone_task` | write | Move a task's due date |
| `log_chat_summary` | write | Save a chat summary plus its decisions and tasks in one write |
| `save_meeting` | write | Save meeting notes or a transcript |
| `set_calendar_event_id` | write | Link a task to a calendar event during calendar sync only |

## When to call what

### 1. Start of a chat: load context first

- If the chat is about a specific project, call `get_project` with that project's name **before your first answer**. Continue from its status, next step and open tasks. Do not ask the user to repeat what is already there.
- If you do not know which project it is, or the name may not match exactly, call `get_overview` and pick the project from its list. If two projects could fit, ask the user which one.
- If the user asks a general question ("what's open?", "what should I work on?", "what's overdue?"), call `get_overview`.
- If the user asks about the past ("what did we decide about X?", "when did we talk about Y?"), call `search` with the key word, then `get_project` if you need more context.

### 2. During the chat: save as things happen

- **A decision was made** (the user chose a tool, approach, scope, price, design, who to contact, or approved your proposal): call `add_decision` once per decision, with one sentence for `decision` and one for `reason`.
- **An action item came up** (the user says they need to, should, or will do something, or asks to be reminded): call `add_task`. Set `due` (YYYY-MM-DD) only when the user named a real date or deadline. Otherwise leave it empty. Never invent a date.
- **The user finished something** that matches an open task: get the id from `get_project` or `list_tasks`, then call `complete_task`.
- **A task moves to another day**: get the id, then call `postpone_task` with `new_due`.
- **Real progress happened** in the project (something was built, solved, sent, finished, or the direction changed): call `update_status` at the end of that reply. Write the full current state in 1-3 sentences and one concrete next step, not a diff.
- **The user shares meeting notes or a transcript** and wants them kept: call `save_meeting`.
- **A new project starts**: first call `get_overview` to check it does not already exist under a similar name. Only then call `create_project`.

### 3. End of an important chat: summarize once

- When real work was done, decisions were made, or tasks came up, or when the user says "save", "summarize" or "remember this", call `log_chat_summary` with a short title, a few lines of summary, and the chat's `decisions` and `tasks`.
- `log_chat_summary` already writes those decisions and tasks. Do **not** also call `add_decision` or `add_task` for the same items. If you already saved some of them during the chat, leave those out of the summary's lists.
- Then call `update_status` if the project's state changed.

## Rules

- Use project names exactly as `get_overview` lists them. Matching ignores case, but not spelling.
- Write in the language the user is using.
- Save without asking for permission each time, unless the user has asked you to confirm first. Tell the user in one short line what you saved.
- Keep entries short and factual. Do not save secrets, passwords, API keys or other people's private data in the Brain.
- Only call `set_calendar_event_id` while syncing tasks with a calendar, right after creating the matching event or task.
- If a tool returns an error, read its message (it says what to fix, for example a wrong project name or date format), fix the input and retry once. If it still fails, tell the user.
