import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const run = (script) => {
  const result = spawnSync(process.execPath, [join(evidenceDir, script)], {
    cwd: evidenceDir,
    encoding: "utf8",
    stdio: "pipe",
  });
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
};

run("prepare-evidence.mjs");
run("submit-remediation.mjs");
