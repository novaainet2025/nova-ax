/** Executes a verifier as a child process and records real exit code + wall-clock duration. */
import { spawnSync } from "child_process";
import { writeFileSync } from "fs";
const [script, tag, ...rest] = process.argv.slice(2);
const t0 = Date.now();
const r = spawnSync("node", [script, ...rest], { cwd: new URL(".", import.meta.url).pathname, encoding: "utf8" });
const ms = Date.now() - t0;
const here = n => new URL(`./${n}`, import.meta.url).pathname;
writeFileSync(here(`${tag}.exit`), String(r.status));
writeFileSync(here(`${tag}.duration`), String(ms));
writeFileSync(here(`${tag}.stdout`), r.stdout || "");
writeFileSync(here(`${tag}.stderr`), r.stderr || "");
console.log(`${tag}: exit=${r.status} duration=${ms}ms`);
console.log((r.stdout || "").trim());
if (r.stderr) console.error(r.stderr.trim());
