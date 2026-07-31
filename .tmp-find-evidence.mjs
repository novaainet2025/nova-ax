import { execSync } from "node:child_process";

const out = execSync("find evidence -path '*ui-inspection*' -o -path '*ui-e2e*' 2>&1", { encoding: "utf8" });
const lines = out.split("\n").slice(0, 20);
process.stdout.write(lines.join("\n"));
if (lines.length && lines[lines.length - 1] !== "") process.stdout.write("\n");
