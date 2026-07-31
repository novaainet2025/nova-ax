#!/usr/bin/env node
/**
 * Falsifiability control for the claim-reproduction suite.
 *
 * A suite that passes on the real inputs proves nothing until it is shown to
 * fail on inputs it should reject. Each case below seeds exactly one defect —
 * a fabricated path, a doctored vulnerability count, an inflated test table —
 * and asserts that the corresponding check, and only a check, actually fires.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate, loadDbReports, loadMirrors } from "./verify-security-claims.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const groundTruthPath = join(HERE, "ground-truth.json");
if (!existsSync(groundTruthPath)) {
  console.error("ground-truth.json is missing — run verify-security-claims.mjs first");
  process.exit(2);
}
const groundTruth = JSON.parse(readFileSync(groundTruthPath, "utf8"));
const dbReports = loadDbReports();
const mirrors = loadMirrors();

const clone = (value) => JSON.parse(JSON.stringify(value));
const richest = mirrors.reduce((best, mirror) => (mirror.body.length > (best?.body.length || 0) ? mirror : best), null);
const richestIndex = mirrors.indexOf(richest);

const cases = [
  {
    name: "empty-report-body",
    expect: "S1-report-body-substance",
    mutate: (input) => { input.dbReports[0].body = "완료했습니다."; },
  },
  {
    name: "claimed-mirror-absent",
    expect: "S2-claimed-mirror-exists",
    mutate: (input) => {
      input.dbReports[0].body += "\n보고서를 작성했습니다: `REPORTS/2019-01-01-ax-expert-security-없음.md`";
    },
  },
  {
    name: "fabricated-source-path",
    expect: "S3-cited-path-resolves",
    mutate: (input) => {
      input.mirrors[richestIndex].body += "\n감사 대상 모듈: `src/security/oauth2-token-verifier.go`";
    },
  },
  {
    name: "fabricated-commit-hash",
    expect: "S4-cited-commit-resolves",
    mutate: (input) => {
      input.mirrors[richestIndex].body += "\n수정 커밋: `deadbee`";
    },
  },
  {
    name: "understated-production-audit-total",
    expect: "S5-production-audit-total-reproduced",
    mutate: (input) => {
      input.mirrors[richestIndex].body = input.mirrors[richestIndex].body.replace(
        /총 취약점\s*[0-9]+건/,
        "총 취약점 0건"
      );
    },
  },
  {
    name: "doctored-full-audit-breakdown",
    expect: "S6-full-audit-breakdown-reproduced",
    mutate: (input) => {
      input.mirrors[richestIndex].body += "\n개발 포함 전체는 총 2건(높음 0 / 보통 1 / 낮음 1 / 심각 0)이었다.";
    },
  },
  {
    name: "inflated-per-file-test-count",
    expect: "S7-security-suite-per-file-reproduced",
    mutate: (input) => {
      input.mirrors[richestIndex].body += "\n| `path-guard.test.ts` | 999 |\n";
    },
  },
  {
    name: "suite-total-exceeding-live-run",
    expect: "S8-security-suite-totals-consistent",
    mutate: (input) => {
      input.mirrors[richestIndex].body += "\n테스트 파일 40개 전부 통과, 테스트 4000건 전부 통과했다.\n";
    },
  },
  {
    name: "unsupported-clean-vulnerability-claim",
    expect: "S9-no-unsupported-clean-claim",
    mutate: (input) => {
      input.mirrors[richestIndex].body += "\n운영 의존성 감사 결과 취약점 0건으로 확인했다.\n";
    },
  },
];

const baseline = evaluate({ groundTruth, dbReports, mirrors });
const results = cases.map((testCase) => {
  const input = { groundTruth: clone(groundTruth), dbReports: clone(dbReports), mirrors: clone(mirrors) };
  testCase.mutate(input);
  const report = evaluate(input);
  const firedChecks = [...new Set(report.findings.map((finding) => finding.check))];
  return {
    name: testCase.name,
    expect: testCase.expect,
    detected: firedChecks.includes(testCase.expect),
    firedChecks,
    onlyExpectedFired: firedChecks.length === 1 && firedChecks[0] === testCase.expect,
    violations: report.findings.length,
  };
});

const output = {
  runner: "axsec-negative-control",
  baselineClean: baseline.passed,
  baselineViolations: baseline.findings.length,
  mutatedMirror: richest?.relPath || null,
  cases: results,
  detectedCount: results.filter((result) => result.detected).length,
  totalCases: results.length,
  nonVacuous: baseline.passed && results.every((result) => result.detected),
};
console.log(JSON.stringify(output, null, 2));
process.exit(output.nonVacuous ? 0 : 1);
