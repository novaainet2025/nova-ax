// 라이브 제출 전 in-memory 권위 인스턴스로 동일 로직을 그대로 돌린다.
// 라이브 반려는 새 remediation loop를 만들어 영수증 소비 경로 전체를 잠그므로
// 6/6이 아니면 절대 라이브로 보내지 않는다.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import Database from "better-sqlite3";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectDir = resolve(evidenceDir, "../../../../..");

const { SupremeVerificationAuthority } = await import(
  pathToFileURL(join(projectDir, "dist/core/verification-authority.js")).href
);

const submission = JSON.parse(readFileSync(join(evidenceDir, "submission.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(evidenceDir, "manifest.json"), "utf8"));
if (manifest.readyForSubmission !== true) {
  throw new Error("evidence manifest is not ready for submission");
}

const run = async (label, payload) => {
  const authority = new SupremeVerificationAuthority(new Database(":memory:"), {
    secret: "dry-run-only-secret",
    allowedRoots: [projectDir],
    autoStartRemediation: false,
    requireActiveScope: false,
  });
  const decision = await authority.submit(payload);
  return {
    label,
    status: decision.status,
    passedInstitutions: decision.passedInstitutions,
    results: decision.results.map(result => ({
      institution: result.institution,
      passed: result.passed,
      failures: result.failures,
    })),
  };
};

// 정직한 번들.
const honest = await run("honest", submission);

// 반사실: requirement boolean만 true로 조작해도 KPI가 대신 떨어지는지 확인한다.
// (goal 기관은 satisfied를 그대로 믿으므로, measurement 결박이 유일한 기계적 방벽이다.)
const counterfactual = JSON.parse(JSON.stringify(submission));
counterfactual.measurements = counterfactual.measurements.map(metric => ({
  ...metric,
  current: metric.baseline,
}));
const tampered = await run("counterfactual-unremediated-kpis", counterfactual);

const result = {
  observedAt: new Date().toISOString(),
  honest,
  counterfactual: tampered,
  gateHolds: honest.passedInstitutions === 6 && tampered.passedInstitutions < 6,
};
writeFileSync(join(evidenceDir, "dry-run-result.json"), `${JSON.stringify(result, null, 2)}\n`);

process.stdout.write(`${JSON.stringify({
  honest: `${honest.status} ${honest.passedInstitutions}/6`,
  honestFailures: honest.results.filter(r => !r.passed),
  counterfactual: `${tampered.status} ${tampered.passedInstitutions}/6`,
  gateHolds: result.gateHolds,
}, null, 2)}\n`);

if (honest.passedInstitutions !== 6) {
  throw new Error("dry-run is not 6/6 — live submission is blocked");
}
