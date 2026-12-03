# Agensi listing: hamoach

Ready-to-paste values for agensi.io/dashboard/submit. Upload `hamoach.zip`, which is in this folder.

## Name (60 characters max)
hamoach: Persistent Project Memory for AI Agents

## Summary (300 characters max)
A self-hosted MCP server and skill that gives Claude Code, Cursor and Claude one shared memory of your projects. Status, tasks, decisions and chat summaries are stored as plain Markdown you own, either in a local folder or in a private GitHub repo.

## What it does (3-6 items)
- Loads a project's status, next step, open tasks and recent decisions at the start of every chat, so the agent continues where you left off.
- Logs decisions, tasks with due dates, chat summaries and meeting notes as they happen, with overdue tracking and postponement counts.
- Full-text search across everything the agent has saved.
- Stores a plain Markdown vault that works in Obsidian, either in a local folder or in a private GitHub repo with one commit per change.
- Secure by default: OAuth with PKCE or an API key, no anonymous access, and no telemetry.

## Who it's for
- Developers who use Claude Code or Cursor across many projects
- Freelancers and founders who juggle several projects at once
- Anyone tired of re-explaining context at the start of every AI chat

## Description
hamoach ("the Brain") gives your AI agents a long-term memory that survives across chats, tools and devices.

Each project has a current status and next step, a dated decision log, chat summaries and tasks. The included SKILL.md tells the agent exactly when to load context (at the start of a project chat) and when to save it (decisions as they are made, tasks when action items come up, a summary at the end of an important chat). Future chats then pick up where you left off instead of starting from zero.

Everything is stored as Markdown files with YAML frontmatter that you own and can edit by hand. You can use a local folder, which makes no network calls, or a private GitHub repository, where every change is a commit.

The server exposes 13 MCP tools over Streamable HTTP: get_overview, get_project, list_tasks, search, create_project, update_status, add_decision, add_task, complete_task, postpone_task, log_chat_summary, save_meeting and set_calendar_event_id. A password-protected read-only dashboard shows overdue, this-week and open tasks.

## Technical details
- Node.js 22+, TypeScript. Dependencies are installed with `npm ci` and listed in package.json; none are bundled.
- Runs locally with `npm start`, listening on 127.0.0.1 by default. It can also be deployed to Vercel or any HTTPS host.
- Auth: single-user OAuth 2.1 (PKCE and dynamic client registration) and/or a static API key. The server refuses to start if its secrets are missing or weak.
- Network: none with local storage. With GitHub storage it contacts api.github.com only.
- Tests are included: every tool is run against an empty vault, plus a full auth flow.

## See it in action
Request (start of a new chat in Claude Code):
"Let's continue with the website relaunch."

Result: The agent calls get_project("Website relaunch") and replies: "Last time you chose a static site generator because hosting is cheap. Current status: CMS chosen. Next step: draft the homepage. Open tasks: 'Collect logos' (due Dec 20, postponed once) and 'Book photographer'. Shall we start on the homepage copy?"

Later the user says: "OK, we'll launch in January, and remind me to email the photographer on Friday." The agent calls add_decision ("Launch in January") and add_task ("Email the photographer", due Friday's date). At the end of the chat it calls log_chat_summary and update_status, so the next chat (in Claude Code, Cursor or Claude on the web) starts with the updated picture.

## Compatibility note
Works with any MCP client that supports Streamable HTTP. Verified over HTTP with both API key and OAuth. Cursor connects through ~/.cursor/mcp.json; paste the SKILL.md rules into a Cursor rule. Claude on the web needs a public HTTPS deployment.

## Categories (up to 3)
Productivity, Developer Tools, Knowledge Management

## Tags
mcp, memory, project-management, tasks, decisions, markdown, obsidian, claude-code, cursor, self-hosted

## Use cases
- Keep context between AI chats
- Track tasks and deadlines from chat
- Log project decisions
- Save meeting notes
- Search past conversations

## Pricing
To be decided by the owner. Agensi's minimums are $1 one-time or $5/month.

## Limitations
- Single user per server (one password, one vault).
- Local storage expects one server process per vault folder.
- Claude on the web or phone needs the server deployed at a public HTTPS URL.
