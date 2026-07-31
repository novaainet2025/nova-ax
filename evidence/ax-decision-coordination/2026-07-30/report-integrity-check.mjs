#!/usr/bin/env node
/**
 * Independent deterministic integrity check for Decision & Coordination Office
 * deliverables. Producer: ax-decision-report-integrity-checker.
 *
 * Reads the real report files from disk and asserts structural facts. No LLM
 * judgement, no self-reported input. Exit code 0 only when every assertion holds.
 */
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";

const REPORTS = "/Users/nova-ai/project/nco/REPORTS";
const TARGETS = [
  { slot: "2026-07-29-am", file: `${REPORTS}/2026-07-29-Decision-and-Coordination-Office-오전.md` },
  { slot: "2026-07-29-pm", file: `${REPORTS}/2026-07-29-Decision-and-Coordination-Office-오후.md` },
  { slot: "2026-07-30-am", file: `${REPORTS}/2026-07-30-Decision-and-Coordination-Office-오전.md` },
];
const REQUIRED_HEADINGS = ["핵심", "이슈"];
const MIN_BYTES = 4000;

const failures = [];
const observations = [];

for (const target of TARGETS) {
  const record = { slot: target.slot, path: target.file, checks: {} };
  let body;
  try {
    const stat = statSync(target.file);
    body = readFileSync(target.file);
    record.byteSize = stat.size;
    record.sha256 = createHash("sha256").update(body).digest("hex");
    record.mtime = stat.mtime.toISOString();
    record.checks.exists = true;
  } catch (error) {
    record.checks.exists = false;
    failures.push(`${target.slot}: unreadable (${error.message})`);
    observations.push(record);
    continue;
  }

  const text = body.toString("utf8");

  record.checks.minBytes = record.byteSize >= MIN_BYTES;
  if (!record.checks.minBytes) failures.push(`${target.slot}: ${record.byteSize}B below ${MIN_BYTES}B floor`);

  record.checks.markdownHeading = /^#\s+\S/m.test(text);
  if (!record.checks.markdownHeading) failures.push(`${target.slot}: no markdown H1 heading`);

  const missingHeadings = REQUIRED_HEADINGS.filter(word => !text.includes(word));
  record.checks.requiredSections = missingHeadings.length === 0;
  record.missingSections = missingHeadings;
  if (missingHeadings.length > 0) failures.push(`${target.slot}: missing sections ${missingHeadings.join(",")}`);

  const koreanChars = (text.match(/[가-힣]/g) || []).length;
  record.koreanCharacters = koreanChars;
  record.checks.koreanBody = koreanChars >= 500;
  if (!record.checks.koreanBody) failures.push(`${target.slot}: only ${koreanChars} Korean characters`);

  const draft = /\b(?:draft|placeholder|lorem ipsum|TODO|TBD)\b/i.test(text)
    || /(?:임시\s*저장|작성\s*중)/.test(text);
  record.checks.noDraftMarker = !draft;
  if (draft) failures.push(`${target.slot}: draft marker present`);

  // Re-hash independently to prove the read is stable within this observation.
  const rehash = createHash("sha256").update(readFileSync(target.file)).digest("hex");
  record.checks.hashStable = rehash === record.sha256;
  if (!record.checks.hashStable) failures.push(`${target.slot}: content changed mid-read`);

  observations.push(record);
}

// Chronological growth assertion across the three real snapshots.
const sizes = observations.map(item => item.byteSize ?? 0);
const monotonic = sizes.every((size, index) => index === 0 || size >= sizes[index - 1]);
if (!monotonic) failures.push(`report byte sizes are not non-decreasing: ${sizes.join(" -> ")}`);

const result = {
  producer: "ax-decision-report-integrity-checker",
  observedAt: new Date().toISOString(),
  targets: TARGETS.length,
  assertions: observations.reduce((sum, item) => sum + Object.keys(item.checks).length, 0) + 1,
  failures,
  monotonicByteGrowth: monotonic,
  byteSizes: sizes,
  observations,
  verdict: failures.length === 0 ? "PASS" : "FAIL",
};

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
process.exit(failures.length === 0 ? 0 : 1);
