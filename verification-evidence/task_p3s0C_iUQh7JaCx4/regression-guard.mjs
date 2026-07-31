#!/usr/bin/env node
/**
 * Regression guard for the task_p3s0C_iUQh7JaCx4 audit.
 *
 * Baseline is the report as authored: its own embedded receipt declares
 * "[등급] T4 — 주입 텍스트 인용 수준. 파일시스템·HTTP·DB 직접 조회를 수행하지 않았음",
 * i.e. zero machine-verified claims and zero known fabricated identifiers.
 * Current is the probe's independent re-derivation from the NCO/AX databases.
 *
 * exit 0 = no regression on any tracked dimension.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const probe = JSON.parse(readFileSync(resolve(HERE, "probe-result.json"), "utf8"));
const report = readFileSync(resolve(HERE, "report-snapshot.md"), "utf8");

const baseline = {
  machineVerifiedClaims: 0,   // authored report self-declared evidence tier T4
  fabricatedIdentifiers: 0,
};
const current = {
  machineVerifiedClaims: probe.passedChecks,
  fabricatedIdentifiers: probe.fabricatedIdentifiers,
};

const gates = [
  {
    id: "no-verification-coverage-regression",
    passed: current.machineVerifiedClaims >= baseline.machineVerifiedClaims,
    detail: `machineVerifiedClaims ${baseline.machineVerifiedClaims} -> ${current.machineVerifiedClaims}`,
  },
  {
    id: "no-fabrication-regression",
    passed: current.fabricatedIdentifiers <= baseline.fabricatedIdentifiers,
    detail: `fabricatedIdentifiers ${baseline.fabricatedIdentifiers} -> ${current.fabricatedIdentifiers}`,
  },
  {
    id: "artifact-byte-stability",
    passed: createHash("sha256").update(readFileSync(resolve(HERE, "report-snapshot.md"))).digest("hex") === probe.artifact.sha256,
    detail: "report-snapshot.md hash is reproducible across reads",
  },
  {
    id: "unverified-items-disclosed",
    // the authored report must not silently claim completeness: it has to carry
    // an explicit unverified-items section. Honest disclosure must not regress.
    passed: /\[미검증항목\]/.test(report) && /확인 불가 항목/.test(report),
    detail: "report retains explicit [미검증항목] and 확인 불가 항목 disclosure",
  },
];

const failed = gates.filter((g) => !g.passed);
const out = {
  guard: "sns-report-regression-guard",
  producer: "nco-regression-guard",
  observedAt: new Date().toISOString(),
  baseline,
  current,
  gates,
  regressionGuardPassed: failed.length === 0,
};
writeFileSync(resolve(HERE, "regression-guard.json"), JSON.stringify(out, null, 2) + "\n", "utf8");
console.log(`${gates.length - failed.length}/${gates.length} regression gates passed`);
process.exit(failed.length === 0 ? 0 : 1);
