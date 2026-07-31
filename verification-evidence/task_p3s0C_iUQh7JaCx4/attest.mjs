#!/usr/bin/env node
/**
 * Independent attestation bundle for the task_p3s0C_iUQh7JaCx4 audit.
 * Re-hashes every evidence file produced by probe.mjs / regression-guard.mjs and
 * emits a byte-stable manifest. This manifest is the artifact submitted to the
 * six Nova-AX institutions (local + byte-stable by design: a live URL would
 * rehash on every request and cannot serve as an integrity artifact).
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { resolve, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const sha256File = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

const files = ["report-snapshot.md", "probe-result.json", "regression-guard.json", "probe.mjs", "regression-guard.mjs"];
const entries = files.map((name) => {
  const p = resolve(HERE, name);
  return { file: basename(p), sha256: sha256File(p), bytes: statSync(p).size };
});

const probe = JSON.parse(readFileSync(resolve(HERE, "probe-result.json"), "utf8"));
const guard = JSON.parse(readFileSync(resolve(HERE, "regression-guard.json"), "utf8"));

const manifest = {
  attestation: "sns-report-evidence-bundle",
  producer: "ax-independent-integrity-verifier",
  observedAt: new Date().toISOString(),
  subject: {
    ncoTaskId: "task_p3s0C_iUQh7JaCx4",
    companyId: "org_sns-blog",
    teamId: "team_sns",
    workReportId: "wr_4YI-JAnDN_euCbNq",
    deliverable: "2026-07-31 오전 업무보고 (SNS 블로그 홍보팀)",
  },
  files: entries,
  probeSummary: {
    totalChecks: probe.totalChecks,
    passedChecks: probe.passedChecks,
    identifiersChecked: probe.identifiersChecked,
    fabricatedIdentifiers: probe.fabricatedIdentifiers,
    reportSha256: probe.artifact.sha256,
    reportBytes: probe.artifact.bytes,
  },
  regressionSummary: {
    regressionGuardPassed: guard.regressionGuardPassed,
    baseline: guard.baseline,
    current: guard.current,
  },
  openFindings: probe.diagnostics,
  status: "final",
};

const outPath = resolve(HERE, "attestation.json");
writeFileSync(outPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ artifact: outPath, sha256: sha256File(outPath), bytes: statSync(outPath).size }));
