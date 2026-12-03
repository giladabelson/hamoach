// Entry point for self-hosting: `npm start`.
// Loads ../.env (the package root) or ./.env if present, validates the configuration and listens.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { assertConfig, storageKind } from "./lib/config.js";
import { createHttpServer } from "./lib/http-server.js";

for (const candidate of ["./.env", "../.env"]) {
  const p = fileURLToPath(new URL(candidate, import.meta.url));
  if (existsSync(p)) {
    process.loadEnvFile(p);
    break;
  }
}

try {
  assertConfig();
} catch (e) {
  console.error((e as Error).message);
  console.error("See .env.example for every variable.");
  process.exit(1);
}

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "127.0.0.1"; // local only by default; set HOST=0.0.0.0 behind a TLS proxy

createHttpServer().listen(port, host, () => {
  const where = storageKind() === "local" ? `local folder ${process.env.VAULT_DIR}` : `GitHub repo ${process.env.GITHUB_OWNER}/${process.env.GITHUB_REPO}`;
  console.log(`hamoach listening on http://${host}:${port}/mcp (storage: ${where})`);
});
