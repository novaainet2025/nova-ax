// Test run 3 — independently re-derives the binding-defect count for THIS bundle
// using the same three defect classes the baseline is built from:
//   hash            — a declared sha256 that does not match the file's contents
//   timestamp       — a provenance observedAt in the future (or stale past 24h)
//   observation     — an artifact URI that cannot be read or is not final
//
// The bundle manifest is the input rather than submission.json, because
// submission.json is written after this check and embeds this check's own output
// hash. The exclusion is declared in the manifest so the omission is auditable.
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const manifest = JSON.parse(readFileSync(resolve(HERE, "bundle-manifest.json"), "utf8"));

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const defects = [];

// --- class: hash ---
let hashChecked = 0;
for (const file of manifest.files) {
  const abs = resolve(HERE, file.path);
  let actual;
  try {
    actual = sha256(readFileSync(abs));
  } catch (err) {
    defects.push({ class: "observation", subject: file.path, detail: `unreadable: ${err.code ?? err.message}` });
    continue;
  }
  hashChecked += 1;
  if (actual !== file.sha256) {
    defects.push({ class: "hash", subject: file.path, detail: `declared ${file.sha256} != actual ${actual}` });
  }
}

// --- class: timestamp ---
const now = Date.now();
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
let timestampsChecked = 0;
for (const ts of manifest.provenanceTimestamps) {
  timestampsChecked += 1;
  const parsed = Date.parse(ts);
  if (Number.isNaN(parsed)) {
    defects.push({ class: "timestamp", subject: ts, detail: "unparseable" });
  } else if (parsed - now > FUTURE_TOLERANCE_MS) {
    defects.push({ class: "timestamp", subject: ts, detail: "observedAt is in the future" });
  } else if (now - parsed > MAX_AGE_MS) {
    defects.push({ class: "timestamp", subject: ts, detail: "evidence is stale (older than 24h)" });
  }
}

// --- class: observation ---
let artifactsChecked = 0;
for (const artifact of manifest.artifacts) {
  artifactsChecked += 1;
  try {
    const real = realpathSync(artifact.uri);
    const bytes = statSync(real).size;
    const actual = sha256(readFileSync(real));
    if (bytes === 0) {
      defects.push({ class: "observation", subject: artifact.uri, detail: "artifact is empty" });
    }
    if (actual !== artifact.sha256) {
      defects.push({
        class: "hash",
        subject: artifact.uri,
        detail: `artifact declared ${artifact.sha256} != observed ${actual}`,
      });
    }
    if (artifact.status !== "final") {
      defects.push({ class: "observation", subject: artifact.uri, detail: "artifact is not in a final state" });
    }
  } catch (err) {
    defects.push({ class: "observation", subject: artifact.uri, detail: `observation failed: ${err.code ?? err.message}` });
  }
}

for (const d of defects) console.log(`DEFECT[${d.class}] ${d.subject} :: ${d.detail}`);
console.log(`files_hash_checked=${hashChecked}`);
console.log(`provenance_timestamps_checked=${timestampsChecked}`);
console.log(`artifacts_observed=${artifactsChecked}`);
console.log(`excluded_from_selfcheck=${JSON.stringify(manifest.excludedFromSelfcheck)}`);
console.log(`binding_defects=${defects.length}`);

if (defects.length > 0) process.exit(1);
