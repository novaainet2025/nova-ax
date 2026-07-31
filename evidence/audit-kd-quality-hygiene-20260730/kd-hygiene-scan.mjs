#!/usr/bin/env node
// Knowledge-diet corpus hygiene scanner.
// Scope: org_knowledge-diet / team_kd-quality-hygiene
// Emits a deterministic machine report of context-hygiene defects across the
// AI knowledge stores: byte-level redundancy, index reachability, frontmatter
// integrity. Exit 0 when the scan completes, 2 when the scan itself fails.
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, basename } from "node:path";

const rootsGlob = process.argv[2] || "/Users/nova-ai/.claude/projects";
const stores = [];
for (const entry of readdirSync(rootsGlob).sort()) {
  const dir = join(rootsGlob, entry, "memory");
  if (existsSync(dir) && statSync(dir).isDirectory()) stores.push(dir);
}

const sha = (s) => createHash("sha256").update(s).digest("hex");
const byHash = new Map();
const storeReports = [];
let files = 0;

for (const dir of stores) {
  const mds = readdirSync(dir).filter((f) => f.endsWith(".md") && f !== "MEMORY.md").sort();
  files += mds.length;
  const indexPath = join(dir, "MEMORY.md");
  const linked = new Set();
  if (existsSync(indexPath)) {
    const idx = readFileSync(indexPath, "utf8");
    for (const m of idx.matchAll(/\]\(([^)]+\.md)\)/g)) linked.add(m[1]);
  }
  const names = new Set(mds);
  const danglingIndexLinks = [...linked].filter((n) => !names.has(n)).sort();
  const unindexedOrphans = mds.filter((n) => !linked.has(n));
  const invalidFrontmatter = [];
  for (const name of mds) {
    const text = readFileSync(join(dir, name), "utf8");
    const h = sha(text);
    if (!byHash.has(h)) byHash.set(h, []);
    byHash.get(h).push(join(basename(dir === indexPath ? dir : dir), name));
    const ok =
      text.startsWith("---") &&
      /^name:\s*\S/m.test(text) &&
      /^description:\s*\S/m.test(text);
    if (!ok) invalidFrontmatter.push(name);
  }
  storeReports.push({
    store: dir,
    memoryFiles: mds.length,
    danglingIndexLinks,
    unindexedOrphans,
    invalidFrontmatter,
  });
}

const duplicateGroups = [...byHash.entries()]
  .filter(([, v]) => v.length > 1)
  .map(([hash, paths]) => ({ contentSha256: hash, copies: paths.sort() }))
  .sort((a, b) => a.contentSha256.localeCompare(b.contentSha256));

const totals = {
  storesScanned: stores.length,
  memoryFilesScanned: files,
  danglingIndexLinks: storeReports.reduce((n, s) => n + s.danglingIndexLinks.length, 0),
  unindexedOrphans: storeReports.reduce((n, s) => n + s.unindexedOrphans.length, 0),
  invalidFrontmatter: storeReports.reduce((n, s) => n + s.invalidFrontmatter.length, 0),
  redundantDuplicateFiles: duplicateGroups.reduce((n, g) => n + g.copies.length - 1, 0),
};
totals.hygieneDefectsDetected =
  totals.danglingIndexLinks +
  totals.unindexedOrphans +
  totals.invalidFrontmatter +
  totals.redundantDuplicateFiles;

const report = {
  reportKind: "knowledge-diet-corpus-hygiene-index",
  state: "final",
  companyId: "org_knowledge-diet",
  teamId: "team_kd-quality-hygiene",
  scannerSha256: sha(readFileSync(new URL(import.meta.url), "utf8")),
  corpusRoot: rootsGlob,
  totals,
  duplicateGroups,
  stores: storeReports.filter(
    (s) =>
      s.danglingIndexLinks.length || s.unindexedOrphans.length || s.invalidFrontmatter.length
  ),
};

process.stdout.write(JSON.stringify(report, null, 2) + "\n");
