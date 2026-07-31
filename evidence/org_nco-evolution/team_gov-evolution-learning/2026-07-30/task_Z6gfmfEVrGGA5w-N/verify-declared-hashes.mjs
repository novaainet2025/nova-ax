// Post-submission check: every sha256 asserted anywhere in submission.json must
// be re-derivable from a file in the bundle. Closes the gap left by the
// pre-submission self-check, which could not cover files written after it ran.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

const byHash = new Map();
for (const file of readdirSync(HERE)) {
  try {
    byHash.set(sha256(readFileSync(resolve(HERE, file))), file);
  } catch { /* directories */ }
}

const submission = JSON.parse(readFileSync(resolve(HERE, "submission.json"), "utf8"));
const declared = [];
const walk = (node, path) => {
  if (typeof node === "string" && /^[a-f0-9]{64}$/i.test(node)) declared.push({ path, hash: node });
  else if (Array.isArray(node)) node.forEach((item, index) => walk(item, `${path}[${index}]`));
  else if (node && typeof node === "object") for (const [key, value] of Object.entries(node)) walk(value, `${path}.${key}`);
};
walk(submission, "submission");

// commandHash digests a command string, not a file; outputHash digests captured
// stdout, which is stored as test-output-*.txt and therefore is file-backed.
const NON_FILE_BACKED = /\.commandHash$/;
const unresolved = [];
for (const item of declared) {
  if (NON_FILE_BACKED.test(item.path)) continue;
  if (!byHash.has(item.hash)) unresolved.push(item);
}

console.log(`declared sha256 references: ${declared.length}`);
console.log(`file-backed and re-derived : ${declared.length - unresolved.length - declared.filter(d => NON_FILE_BACKED.test(d.path)).length}`);
console.log(`command-string digests     : ${declared.filter(d => NON_FILE_BACKED.test(d.path)).length}`);
for (const item of unresolved) console.error(`UNBACKED ${item.path} = ${item.hash}`);
if (unresolved.length) process.exit(1);
console.log("PASS every file-backed digest in the submission re-derives from bundle contents");
