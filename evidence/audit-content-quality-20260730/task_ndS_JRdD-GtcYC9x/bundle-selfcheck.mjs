// T2 — binding self-check. Re-derives every declared hash from file contents,
// re-checks every provenance timestamp against the authority's own bounds, and
// re-observes the artifact the way the inspection institution will.
//
// Circularity note: bundle-manifest.json, measurements.json, bundle-selfcheck.json
// and submission.json are excluded from the hash sweep because they are written
// after (or from) this check and cannot contain their own digest.
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { resolve, relative, isAbsolute } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const APPROVED_ROOT = "/Users/nova-ai/project/nova-ax";
const MAX_EVIDENCE_AGE_MS = 24 * 60 * 60 * 1000;
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;
const EXCLUDED = new Set([
  "bundle-manifest.json", "measurements.json", "bundle-selfcheck.json", "submission.json",
]);

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const manifest = JSON.parse(readFileSync(resolve(HERE, "bundle-manifest.json"), "utf8"));

const defects = [];
const checked = [];
const now = Date.now();

// 1. Declared evidence hashes must equal the recomputed digest of their source file.
for (const entry of manifest.evidenceFiles) {
  if (EXCLUDED.has(entry.file)) continue;
  const path = resolve(HERE, entry.file);
  let actual;
  try {
    actual = sha256(readFileSync(path));
  } catch (error) {
    defects.push(`hash: ${entry.file} unreadable (${error.message})`);
    continue;
  }
  const ok = actual === entry.sha256;
  checked.push({ kind: "hash", file: entry.file, ok });
  if (!ok) defects.push(`hash: ${entry.file} declared ${entry.sha256} but content hashes to ${actual}`);
}

// 2. Provenance timestamps must be UTC-anchored, neither in the future nor stale.
for (const entry of manifest.provenanceTimestamps) {
  const parsed = Date.parse(entry.observedAt);
  if (!Number.isFinite(parsed)) {
    defects.push(`timestamp: ${entry.producer} has an unparseable observedAt`);
    continue;
  }
  const age = now - parsed;
  const future = age < -FUTURE_TOLERANCE_MS;
  const stale = age > MAX_EVIDENCE_AGE_MS;
  checked.push({ kind: "timestamp", producer: entry.producer, ok: !future && !stale });
  if (future) defects.push(`timestamp: ${entry.producer} observedAt is in the future (${entry.observedAt})`);
  if (stale) defects.push(`timestamp: ${entry.producer} observedAt is stale (${entry.observedAt})`);
}

// 3. The artifact must resolve inside the approved root, be readable and non-empty,
//    and hash to exactly what the submission declares.
const artifactPath = realpathSync(manifest.artifact.uri);
const rootReal = realpathSync(APPROVED_ROOT);
const rel = relative(rootReal, artifactPath);
const inside = rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
checked.push({ kind: "artifact-root", ok: inside });
if (!inside) defects.push(`artifact: ${artifactPath} is outside the approved verification root`);

const artifactBytes = readFileSync(artifactPath);
checked.push({ kind: "artifact-nonempty", ok: artifactBytes.byteLength > 0 });
if (artifactBytes.byteLength === 0) defects.push("artifact: file is empty");

const artifactHash = sha256(artifactBytes);
checked.push({ kind: "artifact-hash", ok: artifactHash === manifest.artifact.sha256 });
if (artifactHash !== manifest.artifact.sha256) {
  defects.push(`artifact: declared ${manifest.artifact.sha256} but content hashes to ${artifactHash}`);
}

// 4. The artifact must carry no marker that the inspection institution treats as
//    an unfinished document.
const surface = artifactBytes.toString("utf8").replace(/\s+/g, " ").trim().slice(0, 240);
const markers = [
  /\b(?:draft|placeholder|lorem ipsum|coming soon)\b/i.test(surface) ? "draft-marker" : "",
  /(?:임시\s*저장|작성\s*중|준비\s*중)/i.test(surface) ? "korean-draft-marker" : "",
].filter(Boolean);
checked.push({ kind: "artifact-final-surface", ok: markers.length === 0 });
if (markers.length) defects.push(`artifact: unfinished-document markers present (${markers.join(",")})`);

const result = {
  producer: "nova-ax-bundle-selfcheck",
  checkedAt: new Date().toISOString(),
  excludedFromHashSweep: [...EXCLUDED],
  checksRun: checked.length,
  defects,
  defectCount: defects.length,
  artifact: { path: artifactPath, sha256: artifactHash, byteSize: artifactBytes.byteLength },
};
console.log(JSON.stringify(result, null, 2));
if (defects.length) process.exit(1);
