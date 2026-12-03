// All configuration comes from environment variables. See ../../.env.example for the full list.
// The server refuses to start (and every request fails) when a required secret is missing or weak,
// so there is no way to run it without authentication.

const MIN_PASSWORD = 12;
const MIN_SECRET = 32;

export function timezone(): string {
  return process.env.HAMOACH_TIMEZONE?.trim() || "UTC";
}

export type StorageKind = "local" | "github";

export function storageKind(): StorageKind {
  const v = (process.env.STORAGE ?? "").trim().toLowerCase();
  if (v === "local" || v === "github") return v;
  if (v) throw new Error(`STORAGE must be "local" or "github" (got "${v}")`);
  return process.env.VAULT_DIR ? "local" : "github";
}

// Returns a list of problems; empty means the configuration is usable.
export function configProblems(): string[] {
  const env = process.env;
  const problems: string[] = [];
  if (!env.ACCESS_PASSWORD) problems.push("ACCESS_PASSWORD is not set");
  else if (env.ACCESS_PASSWORD.length < MIN_PASSWORD) problems.push(`ACCESS_PASSWORD must be at least ${MIN_PASSWORD} characters`);
  if (!env.AUTH_SECRET) problems.push("AUTH_SECRET is not set");
  else if (env.AUTH_SECRET.length < MIN_SECRET) problems.push(`AUTH_SECRET must be at least ${MIN_SECRET} characters`);
  if (env.MCP_API_KEY && env.MCP_API_KEY.length < MIN_SECRET) problems.push(`MCP_API_KEY must be at least ${MIN_SECRET} characters (or leave it empty)`);
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone() });
  } catch {
    problems.push(`HAMOACH_TIMEZONE "${timezone()}" is not a valid IANA time zone`);
  }
  try {
    if (storageKind() === "local") {
      if (!env.VAULT_DIR) problems.push("STORAGE=local needs VAULT_DIR");
    } else if (!env.GITHUB_TOKEN || !env.GITHUB_OWNER || !env.GITHUB_REPO) {
      problems.push("STORAGE=github needs GITHUB_TOKEN, GITHUB_OWNER and GITHUB_REPO (or set STORAGE=local and VAULT_DIR)");
    }
  } catch (e) {
    problems.push((e as Error).message);
  }
  return problems;
}

export function assertConfig(): void {
  const problems = configProblems();
  if (problems.length) throw new Error(`Invalid configuration:\n- ${problems.join("\n- ")}`);
}

// Extra OAuth redirect URIs allowed in addition to the built-in list (comma separated, exact match).
export function extraRedirectUris(): string[] {
  return (process.env.OAUTH_REDIRECT_URIS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
