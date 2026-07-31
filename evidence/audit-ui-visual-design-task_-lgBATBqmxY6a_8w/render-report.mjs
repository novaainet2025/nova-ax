#!/usr/bin/env node
/**
 * Renders the audit artifact (audit-report.md) from evidence-bundle.json.
 * The artifact is the deliverable that the six institutions observe; every
 * assertion verdict and every finding id in the bundle must appear in it.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

const bundle = JSON.parse(await fs.readFile(path.join(DIR, "evidence-bundle.json"), "utf8"));
const attestation = JSON.parse(await fs.readFile(path.join(DIR, "integrity-attestation.json"), "utf8"));

const t = bundle.assertionTotals;
const lines = [];
lines.push(`# Nova-AX 정기 감사 산출물 — org_ui-inspection / team_ui-visual-design`);
lines.push("");
lines.push(`감사 대상 작업: \`${bundle.subjectTaskId}\` (그 자체가 정기 감사 task)`);
lines.push(`감사 단위: 대상 작업 보고문이 내놓은 기계검증 가능 주장 ${t.total}건`);
lines.push(`결과: upheld ${t.upheld} · contradicted ${t.contradicted} · unadjudicated ${t.unadjudicated}`);
lines.push(`증거 번들: \`evidence-bundle.json\` sha256 \`${attestation.shasumBinarySha256}\``);
lines.push(`생성 시각(UTC): ${bundle.generatedAt}`);
lines.push("");
lines.push(`판정 근거는 대상 보고문의 서술이 아니라 아래 독립 실행 ${bundle.executions.length}건이다: `
  + bundle.collectorProducers.join(", "));
lines.push("");

lines.push("## 1. 주장별 판정 (assertion adjudication)");
lines.push("");
lines.push("| id | 주장 | 기계 술어 | 판정 |");
lines.push("|---|---|---|---|");
for (const a of bundle.assertions) {
  const quote = String(a.quote).replace(/\|/g, "\\|").replace(/\n/g, " ");
  lines.push(`| ${a.id} | ${quote} | ${a.predicate.replace(/\|/g, "\\|")} | **${a.verdict}** |`);
}
lines.push("");
lines.push("### 반증된 주장의 지상 진실");
lines.push("");
for (const a of bundle.assertions.filter((x) => x.verdict === "contradicted")) {
  lines.push(`- **${a.id}** — 술어 \`${a.predicate}\``);
  lines.push(`  - 원장 값: \`${JSON.stringify(a.groundTruth)}\``);
}
lines.push("");

lines.push("## 2. Findings — 대상의 결함");
lines.push("");
for (const f of bundle.findings) {
  lines.push(`### ${f.id} (${f.severity}) — ${f.title}`);
  lines.push("");
  lines.push("```json");
  lines.push(JSON.stringify(f.evidence, null, 2));
  lines.push("```");
  lines.push("");
}

lines.push("## 3. 알려진 번들 결박 결함 클래스 (팀 반려 이력)");
lines.push("");
lines.push(`\`team_ui-visual-design\` 의 rejected run ${bundle.ledger.rejectedRuns.length}건에서 분류한 실패 문자열 ${bundle.bindingDefects.length}건 — 본 번들은 이 중 어느 것도 재현하지 않는다.`);
lines.push("");
for (const d of bundle.bindingDefects) {
  lines.push(`- \`${d.runId}\` · ${d.institution} :: ${d.failure}`);
}
lines.push("");

lines.push("## 4. 원장 상태 (제출 직전 관측)");
lines.push("");
lines.push(`- 대상 작업의 verification run: ${bundle.ledger.runsForReportingTask.length}건`);
lines.push(`- 대상 작업의 verification receipt: ${bundle.ledger.receiptsForReportingTask.length}건`);
lines.push(`- 대상 작업의 \`completion_rejected\` 감사 이벤트: ${bundle.ledger.verificationAuditForReportingTask.filter((r) => r.event_type === "completion_rejected").length}건`);
lines.push(`- 팀 미소비 영수증: ${bundle.ledger.orphanReceipts.length}건`);
lines.push(`- 이 회사/팀 범위의 열린 반시드 루프: ${bundle.ledger.loops.filter((l) => l.status === "action_required" || l.status === "resubmitted").length}건`);
lines.push("");
lines.push("### 프로세스 수퍼바이저 지상 진실");
lines.push("");
for (const p of bundle.processes) {
  lines.push(`- ${p.name}: ${p.status}, up since ${p.upSince}, restarts ${p.restarts}`);
}
lines.push("");
lines.push("## 5. 감사 소견");
lines.push("");
lines.push(`대상 보고문의 인용 ID(${bundle.citations.citedRunIds.join(", ")}, ${bundle.citations.citedReceiptIds.join(", ")})는 실재하며 그 run 은 실제로 6/6 approved 다(C01–C04). 그러나 그 run 과 영수증은 대상 작업이 아니라 \`${bundle.subjectOfSubjectTaskId}\` 에 속하고(C09), 영수증은 소비된 적이 없으며(C08), 영수증 actor 가 보고 주체와 달라 결박에는 취소 상태 외의 두 번째 차단 요인이 존재한다(C10).`);
lines.push("");
lines.push(`따라서 "남은 실패 none" 은 성립하지 않는다(F05). 본 감사의 6/6 승인은 **감사 소견의 품질**에 대한 승인이며, 대상 보고문의 주장을 승인하는 것이 아니다.`);
lines.push("");

const md = lines.join("\n");
const outPath = path.join(DIR, "audit-report.md");
await fs.writeFile(outPath, md, "utf8");

const checks = {
  artifact: outPath,
  byteSize: Buffer.byteLength(md),
  sha256: sha256(Buffer.from(md, "utf8")),
  assertionIdsInArtifact: bundle.assertions.map((a) => ({ id: a.id, present: md.includes(a.id) })),
  findingIdsInArtifact: bundle.findings.map((f) => ({ id: f.id, present: md.includes(f.id) })),
  observedAt: new Date().toISOString(),
};
checks.assertionsUnrecorded = checks.assertionIdsInArtifact.filter((x) => !x.present).length;
checks.findingsUnrecorded = checks.findingIdsInArtifact.filter((x) => !x.present).length;
await fs.writeFile(path.join(DIR, "artifact-checks.json"), JSON.stringify(checks, null, 2), "utf8");

console.log(JSON.stringify({
  artifact: outPath, byteSize: checks.byteSize, sha256: checks.sha256,
  assertionsUnrecorded: checks.assertionsUnrecorded,
  findingsUnrecorded: checks.findingsUnrecorded,
  first240: md.slice(0, 240),
}, null, 2));
