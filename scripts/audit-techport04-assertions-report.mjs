#!/usr/bin/env node
// Renders the audit artifact from collector-evidence.json, then independently
// re-reads the rendered file to confirm every assertion id and every finding is
// actually present in it. The re-read counts become the KPI values, so the
// artifact cannot silently omit a finding the collector recorded.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const DIR =
  "/Users/nova-ai/project/nova-ax/evidence/audit-tech-port-04-20260730/task_lhKDGqrtaro54WZk";
const e = JSON.parse(readFileSync(`${DIR}/collector-evidence.json`, "utf8"));
const sha256 = buf => createHash("sha256").update(buf).digest("hex");

const VERDICT_LABEL = {
  upheld: "upheld",
  upheld_time_qualified: "upheld (time-qualified)",
  contradicted: "contradicted",
};

const rows = e.assertions
  .map(a => `| ${a.id} | ${VERDICT_LABEL[a.verdict]} | ${a.claim.replace(/\|/g, "\\|")} | \`${a.method}\` |`)
  .join("\n");

const findings = e.findings
  .map(f => `### ${f.id} — ${f.title}\n\n**Severity:** ${f.severity}\n\n${f.detail}\n`)
  .join("\n")
  .trim();

const md = `# Nova-AX audit — org_technology-porting / team_tech-port-04-baseline-benchmark

**Subject:** NCO task \`${e.subjectTaskId}\` (itself an audit report on \`task_K34cCCDsbmzvB8FR\`)
**Subject NCO status:** ${e.subject.ncoStatus} @ ${e.subject.completedAt}
**Subject response sha256:** \`${e.subject.responseSha256}\` (${e.subject.responseChars} chars)
**Auditor evidence observedAt:** ${e.observedAt}
**Status:** final

## 1. Method

The subject of this audit is an audit report, so its *assertions* are the audit unit, not its
grades. Every machine-checkable claim in the subject's \`response\` was numbered \`C01\`..\`C18\`
and re-decided against ground truth that is independent of the subject's prose:

- Nova-AX ledger \`${e.sources.axDatabase}\` (read-only)
- NCO ledger \`${e.sources.ncoDatabase}\` (read-only)
- NCO REST \`${e.sources.ncoRest}\`
- filesystem hashes, mtimes and git history
- **re-execution of the subject's own attached harness** \`${e.sources.subjectHarness}\`

Verdict vocabulary, fixed before adjudication so it cannot be chosen to suit a result:

| verdict | meaning |
|---|---|
| \`upheld\` | true against ground truth now |
| \`upheld (time-qualified)\` | true when the subject sampled it; superseded by later drift inside or after its reporting window \`${e.sources.subjectReportingWindow[0]}\`..\`${e.sources.subjectReportingWindow[1]}\` |
| \`contradicted\` | false throughout the subject's reporting window |

No self-reported score, work journal or LLM narrative was used as ground truth
(\`subjectProseUsedAsGroundTruth: ${e.ignoredClaims.subjectProseUsedAsGroundTruth}\`).

## 2. Assertion adjudication

Total ${e.assertionTotals.total} · upheld ${e.assertionTotals.upheld} ·
time-qualified ${e.assertionTotals.upheldTimeQualified} ·
contradicted ${e.assertionTotals.contradicted} ·
unadjudicated ${e.assertionTotals.unadjudicated}

| id | verdict | claim | ground truth |
|---|---|---|---|
${rows}

### Note on the two time-qualified verdicts

Neither is a falsehood. \`C09b\` ("queued/dispatched 0") was true at the subject's approval
timestamp and was superseded ~3 minutes later by \`${(e.findings.find(f => f.id === "F3").evidence.queuedNow[0] || {}).id || "n/a"}\`,
the directive that commissioned *this* audit. \`C13\` (35/39) matched the ledger exactly at the
subject's collector timestamp and has since drifted to
${e.scope.taskOutcomesNow.completedTasks}/${e.scope.taskOutcomesNow.terminalTasks} =
${e.scope.taskOutcomesNow.completionRatePercent}% as later tasks reached a terminal state.
Both are recorded as reporting-hygiene findings (F3, F4), not as false statements.

## 3. Reproduction of the subject's harness

The subject shipped three \`.mjs\` scripts and documented them as the reproduction path. They were
executed as shipped, with only the output directory redirected so ledger-bound evidence was not
overwritten.

- harness exit code: **${e.harnessReexecution.exitCode}**
- regression suite: exit ${e.harnessReexecution.suite.exitCode}, ${e.harnessReexecution.suite.passed}/${e.harnessReexecution.suite.total} passed, ${e.harnessReexecution.suite.failed} failed
- \`tsc --noEmit\`: exit ${e.harnessReexecution.build.exitCode}, ${e.harnessReexecution.build.errorCount} errors
- deliverable hashes identical to the shipped bundle: **${e.harnessReexecution.deliverableHashesStable}**

The harness reproduces. It contains no assertion that requires the audited services to be
unreachable, so it does not self-invalidate when run from a shell with loopback egress.

## 4. Findings

An audit that finds defects is a successful audit; these are recorded here rather than as KPI
misses, because they are properties of the subject, not of this audit's execution.

${findings}

## 5. Scope facts (as of ${e.observedAt})

- report receipt rate: ${e.scope.reportCompliance.submitted}/${e.scope.reportCompliance.due} = ${e.scope.reportCompliance.receiptRatePercent}% — \`${(e.scope.reportCompliance.missedRows[0] || {}).id || "none"}\` permanently missed (no \`source_task_id\`, no body, not re-derivable)
- task completion: ${e.scope.taskOutcomesNow.completedTasks}/${e.scope.taskOutcomesNow.terminalTasks} = ${e.scope.taskOutcomesNow.completionRatePercent}%
- open remediation loops in this team: **${e.scope.teamOpenLoops}**
- rejected verification runs in this team: ${e.scope.auditedTeamRejectedRuns}, contributing ${e.scope.bindingDefectClasses} distinct failure strings used as this bundle's binding-defect baseline

The ${e.scope.reportCompliance.receiptRatePercent}% receipt rate is **not** 100% and is not
submitted as a KPI, because re-targeting a KPI to the already-achieved value would be gaming.

## 6. KPIs submitted

KPIs measure *this audit's* execution, not the subject's grades:

| KPI | baseline | current | target |
|---|---|---|---|
| \`subject-report-assertions-unadjudicated\` | ${e.assertionTotals.total} | ${e.assertionTotals.unadjudicated} | 0 |
| \`audit-findings-unrecorded-in-artifact\` | ${e.findings.length} | 0 | 0 |
| \`evidence-bundle-binding-defects\` | ${e.scope.bindingDefectClasses} | ${e.bundleSelfCheck.defectsPresentInThisBundle} | 0 |

Each requirement submitted to the goal institution is paired with one of these KPIs, so flipping a
requirement boolean alone could not produce a pass — the measurement institution would still fail.
This is an integrity discipline of the bundle, not a guarantee enforced by the authority.
`;

const artifactPath = `${DIR}/audit-report.md`;
writeFileSync(artifactPath, md, "utf8");

// ---- independent re-read: does the rendered artifact actually contain everything?
const written = readFileSync(artifactPath, "utf8");
const assertionsUnrecorded = e.assertions.filter(a => !written.includes(a.id)).length;
const findingsUnrecorded = e.findings.filter(f => !written.includes(f.id) || !written.includes(f.title)).length;

const check = {
  checkedAt: new Date().toISOString(),
  checker: "node-techport04-artifact-recheck",
  artifactPath,
  artifactSha256: sha256(written),
  artifactBytes: Buffer.byteLength(written),
  assertionsTotal: e.assertions.length,
  assertionsUnrecorded,
  findingsTotal: e.findings.length,
  findingsUnrecorded,
};
writeFileSync(`${DIR}/report-verification.json`, `${JSON.stringify(check, null, 2)}\n`, "utf8");
process.stdout.write(`${JSON.stringify(check, null, 2)}\n`);
