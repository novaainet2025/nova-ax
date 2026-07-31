import { execSync } from "node:child_process";

const health = execSync("curl -sS http://localhost:6300/api/health 2>&1", { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 });
process.stdout.write(health.slice(0, 300));
