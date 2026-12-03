# hamoach

A self-hosted MCP server that gives your AI agents one shared, persistent memory of your projects: status and next step, tasks with due dates, a decision log, chat summaries and meeting notes. Everything is stored as plain Markdown files with YAML frontmatter, so you can also read and edit the vault in Obsidian or any text editor.

Any MCP client (Claude Code, Cursor, Claude on the web or desktop) can load where a project stands at the start of a chat and write back what was decided and what is left to do. The included `SKILL.md` tells the agent exactly when to call each tool.

## What's in the package

```
hamoach/
├── SKILL.md        Instructions for the agent: when to call each tool
├── README.md       This file
├── LICENSE         MIT
├── .env.example    Every configuration variable, with an explanation
└── server/         The MCP server (TypeScript, Node 22)
```

## Tools

13 tools over MCP Streamable HTTP at `/mcp`:

| Read | Write |
| --- | --- |
| `get_overview`, `get_project`, `list_tasks`, `search` | `create_project`, `update_status`, `add_decision`, `add_task`, `complete_task`, `postpone_task`, `log_chat_summary`, `save_meeting`, `set_calendar_event_id` |

A password-protected, read-only dashboard is served at `/` (overdue / this week / open counters, project statuses, recent updates).

## Requirements

- Node.js 22 or newer, and npm.
- Storage, one of:
  - **Local folder** (`STORAGE=local`): nothing else needed. Best for Claude Code and Cursor on the same machine.
  - **GitHub repository** (`STORAGE=github`): a private repo with at least one commit, and a fine-grained personal access token limited to that repo with *Contents: Read and write*. Every write becomes one commit, so you get full history. Required for serverless hosting (for example Vercel), where the local disk is not persistent.

## Security model

- No anonymous access. Every request to `/mcp` needs a bearer credential: an OAuth access token (obtained by typing `ACCESS_PASSWORD` in the browser once), or `MCP_API_KEY` if you set one.
- The server refuses to start, and every endpoint answers `503`, if `ACCESS_PASSWORD` (12+ characters) or `AUTH_SECRET` (32+ characters) is missing or too short.
- OAuth redirect URIs are limited to claude.ai / claude.com, Cursor, and localhost, plus any exact URIs you list in `OAUTH_REDIRECT_URIS`.
- By default the server listens on `127.0.0.1` only.
- Network calls: with `STORAGE=local` the server makes no outbound requests. With `STORAGE=github` it talks only to `https://api.github.com`. There is no telemetry.
- Changing `ACCESS_PASSWORD` or `AUTH_SECRET` revokes every token and dashboard session.

## Install (local, step by step)

1. Unzip the package and open a terminal in the `hamoach` folder.

2. Create your configuration file:

   ```bash
   cp .env.example .env
   ```

3. Generate two random secrets (run it twice, one value for each):

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

4. Edit `.env` and set at least:

   ```
   ACCESS_PASSWORD=<a password of 12+ characters>
   AUTH_SECRET=<first random value>
   MCP_API_KEY=<second random value>
   STORAGE=local
   VAULT_DIR=/absolute/path/to/your/vault
   HAMOACH_TIMEZONE=<your IANA time zone, e.g. Europe/London>
   ```

   The vault folder is created on first write if it does not exist. To use GitHub instead, set `STORAGE=github` and the four `GITHUB_*` variables.

5. Install dependencies and start the server:

   ```bash
   cd server
   ```

   ```bash
   npm ci
   ```

   ```bash
   npm start
   ```

   You should see `hamoach listening on http://127.0.0.1:3000/mcp`. Keep this terminal open. `npm start` reads `.env` from the `hamoach` folder (or from `server/`).

6. Check it from a second terminal, in the `hamoach` folder. First load your `.env` into the shell:

   ```bash
   set -a; . ./.env; set +a
   ```

   ```bash
   curl -s http://127.0.0.1:3000/mcp -H "Authorization: Bearer $MCP_API_KEY" -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
   ```

   It returns a JSON list of 13 tools. Without the header you get `401`.

7. Optional: run the test suites (they use a temporary folder and never touch your vault):

   ```bash
   npm test
   ```

## Connect to Claude Code

With the API key (no browser step), from a shell where `.env` is loaded as in step 6:

```bash
claude mcp add --transport http --scope user hamoach http://127.0.0.1:3000/mcp --header "Authorization: Bearer $MCP_API_KEY"
```

Or with OAuth (no key stored in the client): run the same command without `--header`, then type `/mcp` in Claude Code, choose `hamoach`, authenticate, and enter `ACCESS_PASSWORD` in the browser page that opens.

Then install the skill so Claude knows when to use the tools: copy this `hamoach` folder (or just `SKILL.md` inside a folder named `hamoach`) to `~/.claude/skills/hamoach/` for all projects, or to `.claude/skills/hamoach/` inside one project.

## Connect to Cursor

Add this to `~/.cursor/mcp.json` (all projects) or `.cursor/mcp.json` (one project):

```json
{
  "mcpServers": {
    "hamoach": {
      "url": "http://127.0.0.1:3000/mcp",
      "headers": { "Authorization": "Bearer ${env:HAMOACH_API_KEY}" }
    }
  }
}
```

Set the `HAMOACH_API_KEY` environment variable to your `MCP_API_KEY` before starting Cursor (or paste the key in place of `${env:HAMOACH_API_KEY}` in a file you never commit). To use OAuth instead, remove the `headers` line; Cursor opens a browser page where you enter `ACCESS_PASSWORD`.

Cursor does not read `SKILL.md` automatically. Paste its "When to call what" section into a Cursor rule (`.cursor/rules/hamoach.mdc`, or *Settings → Rules*) so the agent follows it.

## Connect to Claude on the web, desktop or phone (optional)

Claude's custom connectors need a public HTTPS URL. Deploy the `server` folder to Vercel (it includes `vercel.json`), with `STORAGE=github` and the other variables set in the Vercel project settings, and `PUBLIC_URL` set to the deployment URL. Then in Claude: *Settings → Connectors → Add custom connector*, URL `https://<your-deployment>/mcp`, and enter `ACCESS_PASSWORD` when asked. Any other host works too if it runs `npm start` behind HTTPS with `HOST=0.0.0.0`.

## Environment variables

All of them are listed with explanations in `.env.example`.

| Name | Required | Purpose |
| --- | --- | --- |
| `ACCESS_PASSWORD` | yes | Password for the OAuth login page and the dashboard. 12+ characters. |
| `AUTH_SECRET` | yes | Random string that signs tokens and cookies. 32+ characters. |
| `MCP_API_KEY` | no | Static bearer key for clients configured with a header. 32+ characters. Empty = OAuth only. |
| `STORAGE` | no | `local` or `github`. Default: `local` if `VAULT_DIR` is set, otherwise `github`. |
| `VAULT_DIR` | with `local` | Folder that holds the vault. |
| `GITHUB_TOKEN` | with `github` | Fine-grained token for the vault repo only, Contents read/write. |
| `GITHUB_OWNER` | with `github` | Owner of the vault repo. |
| `GITHUB_REPO` | with `github` | Name of the vault repo. |
| `GITHUB_BRANCH` | no | Branch to use. Default `main`. |
| `PORT` | no | Port for `npm start`. Default `3000`. |
| `HOST` | no | Listen address. Default `127.0.0.1`. |
| `PUBLIC_URL` | no | Public base URL behind a proxy or on a custom domain. |
| `HAMOACH_TIMEZONE` | no | IANA time zone for dates and overdue checks. Default `UTC`. |
| `OAUTH_REDIRECT_URIS` | no | Extra allowed OAuth redirect URIs, comma separated. |

## Vault layout

```
projects/<name>/status.md       current status + next step
projects/<name>/decisions.md    dated decision log
projects/<name>/chats/*.md      chat summaries
tasks/*.md                      one file per task (id, project, due, status, ...)
meetings/*.md                   meeting notes
```

With local storage, a `.hamoach-log.jsonl` file in the vault keeps the list of recent changes shown by `get_overview`. Files and folders starting with `.` are ignored when reading.

## Development

```bash
npm run typecheck
```

```bash
npm test
```

`test/run-tools.ts` calls all 13 tools against a fresh empty vault. `test/oauth-flow.ts` checks the full OAuth + API key flow, write/read/search over HTTP, the dashboard login, and that missing or weak secrets block all access.

## License

MIT. See `LICENSE`.
