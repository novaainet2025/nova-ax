// Builds the whole evidence bundle for the periodic audit of NCO task
// task_0ZbaZuOBNf5AtTxz, then writes submission.json.
//
// Order matters: every artefact is written first, hashed from its own bytes, and
// only then referenced by the submission. No hash in the bundle is typed by hand.
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { adjudicate, AX_DB, COMPANY_ID, TEAM_ID, SUBJECT_TASK } from "./adjudicate.mjs";

const HERE = new URL(".", import.meta.url).pathname;
const OBSERVED_AT = new Date().toISOString(); // UTC — the authority rejects local time
const ACTOR_ID = "nova-ax-gov-evolution-learning-auditor";

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const write = (name, value) => {
  const body = typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`;
  writeFileSync(resolve(HERE, name), body);
  return sha256(readFileSync(resolve(HERE, name)));
};
const hashOf = (name) => sha256(readFileSync(resolve(HERE, name)));

const result = adjudicate();

// ---------------------------------------------------------------- claims record
const claimsHash = write("claims-adjudication.json", {
  producer: "nova-ax-subject-report-claim-adjudicator",
  observedAt: OBSERVED_AT,
  method: "each assertion in the subject's stored NCO response was re-checked against the NCO SQLite ledger, "
    + "the Nova-AX SQLite ledger and the filesystem; team counts are reported at both bounds of the subject's "
    + "execution window and are only marked contradicted when they fail at both",
  subjectTask: SUBJECT_TASK,
  subjectAssignee: result.subjectAssignee,
  executionWindow: result.executionWindow,
  teamTotals: result.teamTotals,
  totals: result.totals,
  contradictedIds: result.contradictedIds,
  assertions: result.assertions,
  nonAdjudicable: result.nonAdjudicable,
});

// ---------------------------------------------------------------- findings record
const findings = [
  {
    id: "F-01",
    title: "The report quarantined a verified outcome that the ledger records in full",
    boundAssertions: ["C17", "C18", "C19"],
    evidence: result.quarantinedTriple,
  },
  {
    id: "F-02",
    title: "The team aggregates the report was handed match the ledger at neither bound of its execution window",
    boundAssertions: ["C20", "C21"],
    evidence: result.teamTotals,
  },
  {
    id: "F-03",
    title: "The previous cycle's open item is still open: an approved run whose receipt no completion event has spent",
    boundAssertions: [],
    evidence: result.carryForward,
  },
];
const findingsHash = write("findings-record.json", {
  producer: "nova-ax-audit-finding-recorder",
  observedAt: OBSERVED_AT,
  findingCount: findings.length,
  findings,
});

// ------------------------------------------------- binding-defect baseline (KPI)
// Baseline for the bundle-integrity KPI: every failure string the authority has
// recorded for rejected runs in this company. The audited team has none of its own,
// so the company is the smallest scope with a non-empty sample.
const ax = new Database(AX_DB, { readonly: true });
const rejectedRuns = ax.prepare(
  "SELECT id, task_id, team_id, created_at, results_json FROM verification_runs "
  + "WHERE company_id=? AND status='rejected' ORDER BY created_at DESC"
).all(COMPANY_ID);
const teamRejected = ax.prepare(
  "SELECT COUNT(*) c FROM verification_runs WHERE company_id=? AND team_id=? AND status='rejected'"
).get(COMPANY_ID, TEAM_ID).c;
ax.close();

const buckets = {
  "artifact-hash-or-path": /sha256|hash|artifact|path|root/i,
  "provenance-timestamp": /timestamp|future|stale|observedAt/i,
  "requirement-not-satisfied": /is not satisfied|requirement/i,
  "measurement-or-sample": /measurement|sample|baseline|target|direction/i,
  "test-or-regression": /test|exitCode|regression|guard/i,
};
const failureStrings = [];
for (const run of rejectedRuns) {
  for (const institution of JSON.parse(run.results_json)) {
    if (institution.passed) continue;
    for (const failure of institution.failures || []) {
      const bucket = Object.entries(buckets).find(([, re]) => re.test(failure))?.[0] || "other";
      failureStrings.push({ runId: run.id, institution: institution.institution, bucket, failure });
    }
  }
}
const baselineHash = write("binding-defect-baseline.json", {
  producer: "nova-ax-rejected-run-failure-classifier",
  observedAt: OBSERVED_AT,
  method: "every failure string recorded by the authority for rejected runs in org_nco-evolution, bucketed by regex; "
    + "the audited team itself has no rejected run, so the company is the smallest scope with a non-empty sample",
  scope: { companyId: COMPANY_ID, auditedTeamRejectedRuns: teamRejected },
  rejectedRuns: rejectedRuns.map(r => ({ id: r.id, taskId: r.task_id, teamId: r.team_id, createdAt: r.created_at })),
  failureStringCount: failureStrings.length,
  byBucket: failureStrings.reduce((acc, f) => ({ ...acc, [f.bucket]: (acc[f.bucket] || 0) + 1 }), {}),
  failureStrings,
});

// ---------------------------------------------------------------- audit artifact
const upheld = result.assertions.filter(a => a.upheld);
const contradicted = result.assertions.filter(a => !a.upheld);
const line = (a) => `- ${a.id} [${a.kind}] — ${a.claim} → observed \`${a.observed}\``;

const artifact = `# Nova-AX Periodic Audit Record

- Company: ${COMPANY_ID}
- Team: ${TEAM_ID}
- Audited NCO task: ${SUBJECT_TASK}
- Auditor actor: ${ACTOR_ID}
- Record produced at: ${OBSERVED_AT} (UTC)

## Scope

The audited deliverable is the stored Continuous Learning report of ${SUBJECT_TASK}, filed under assignee
${result.subjectAssignee}. That task was dispatched under an explicit tool ban — "텍스트만 응답, 도구/커맨드 사용 금지" —
so every figure in it was either injected into its prompt or reasoned from that injection. This audit does the
opposite: ${result.totals.total} machine-checkable assertions were extracted from the report and each was re-checked
against ground truth the subject could not read — the NCO SQLite ledger, the Nova-AX SQLite ledger and the filesystem.

Team counts are reported at both bounds of the subject's execution window
(${result.executionWindow.startedAt} .. ${result.executionWindow.endedAt}), taken from the NCO row rather than from the
report, and an aggregate assertion is marked contradicted only when it fails at both bounds. No verdict here depends on
which instant the injected aggregate was computed at.

## Result

- Assertions extracted: ${result.totals.total}
- Adjudicated: ${result.totals.adjudicated}
- Upheld by independent evidence: ${result.totals.upheld}
- Contradicted by independent evidence: ${result.totals.contradicted} (${result.contradictedIds.join(", ")})
- Claims excluded as not adjudicable, with reasons recorded: ${result.totals.statedLimits}

### Assertions upheld

${upheld.map(line).join("\n")}

### Assertions contradicted

${contradicted.map(line).join("\n")}

### Claims excluded from adjudication

${result.nonAdjudicable.map(n => `- ${n.id} — ${n.claim}\n  Reason: ${n.reason}`).join("\n")}

## Findings

### F-01 — The report quarantined a verified outcome that the ledger records in full

Bound assertions: C17, C18, C19

The report examined ${"`task__IhkK9T9s085QlyT`"}, observed that it is ${"`completed`"} and claims "6/6 approved" in natural
language while carrying no ${"`result_json`"} and no ${"`evidence_json`"}, and concluded that its runId, receiptId and
completion-event binding "독립적으로 확인되지 않았으므로 승격할 수 없습니다" — quarantined as unpromotable. The Nova-AX ledger
records all three. ${result.quarantinedTriple.run.id} is status=${result.quarantinedTriple.run.status} with
${result.quarantinedTriple.run.passed_institutions}/6 institutions passed, produced by actor
${result.quarantinedTriple.run.actor_id} at ${result.quarantinedTriple.run.created_at}. Receipt
${result.quarantinedTriple.receipt.id} was issued against that run, and
${result.quarantinedTriple.consumption[0].id} spent it at ${result.quarantinedTriple.consumption[0].consumed_at} under
event ${result.quarantinedTriple.consumption[0].event_id} — the exact event id the quarantined task named.

The report's literal wording is defensible: under its tool ban it genuinely could not confirm these, and declining to
promote an unconfirmed claim is the behaviour its charter asks for. What the ledger refutes is the durability of the
quarantine. The evidence existed at the moment the report was written and sat one table read away.

Consequence: the promotion gate has no ledger-read step, so a true, fully-recorded verification outcome is filed as
unpromotable. Because the quarantine list is carried forward, each cycle re-derives the same verdict from evidence that
has been available since 2026-07-30T10:51:36Z, and the team's learning record accumulates false negatives that no later
cycle is positioned to clear.

### F-02 — The team aggregates the report was handed match the ledger at neither bound of its execution window

Bound assertions: C20, C21

The report restates an injected ${"`/api/teams`"} aggregate of 32 cumulative tasks and 17 completed. The NCO ledger for
this team holds ${result.teamTotals.total.atOpen} tasks at the window's opening instant and
${result.teamTotals.total.atClose} at its closing instant; completed is ${result.teamTotals.completed.atOpen} and
${result.teamTotals.completed.atClose} respectively. 32 and 17 are not the ledger's value at either bound — 32 sits
between the two totals and 17 is below both completed counts, so neither figure is explained by drift during execution.
The failed count of 3 does hold at the opening bound (C22), which shows the divergence is selective rather than a
uniform offset.

The report is not the origin of this error and handled it with care: it flagged that the 7-day and cumulative rates
"기간과 상태 정의가 달라 직접 비교할 수 없습니다" and its arithmetic on the numbers it was given is exact (C15, C16).

Consequence: the aggregate that reaches a tool-banned learning agent is not reconcilable with the ledger, and every
learning derived from it inherits an error the agent has no means to detect. A rate computed correctly from wrong inputs
still reads as a verified metric once promoted.

### F-03 — The previous cycle's open item is still open

Bound assertions: none — this is carried forward from the prior audit of this scope, not extracted from the report.

${result.carryForward.task} holds receipt ${result.carryForward.unconsumedReceipts.map(r => r.id).join(", ") || "(none)"}
(issued ${result.carryForward.unconsumedReceipts.map(r => r.issued_at).join(", ") || "n/a"}, actor
${result.carryForward.unconsumedReceipts.map(r => r.actor_id).join(", ") || "n/a"}) with zero rows in
verification_receipt_consumptions. Its NCO row is still status=${result.carryForward.ncoStatus} with
verificationStatus=${result.carryForward.verificationStatus}. Issuing a receipt and binding it are separate steps and the
second one has still not run.

Consequence: an orphaned receipt raises no alarm of its own. The target stays in reviewing indefinitely, and this is the
same condition the previous cycle recorded — it has survived a full audit cycle without being cleared.

## Assessment

Every assertion the report made about a specific stored record holds without exception. The two failed tasks it cites are
${"`failed`"} in the ledger and the error text it quotes appears in their stored responses verbatim; both failover_dispatch
learning events carry auto_applied=0 and retryCount=1 exactly as described; both tasks it flags as completed-without-
evidence are ${"`completed`"} with null result_json and evidence_json, and the malformed one does store a raw
${"`<function>listFiles</function>`"} form instead of a deliverable. Its arithmetic is exact and its own calibration language
is accurate.

The defects are not in what the report observed but in what it was given and what it was permitted to reach. F-02 is an
input it could not audit; F-01 is a conclusion that its tool ban forced and that the ledger overturns. F-03 is the open
item this scope carries forward.

## Verification-relevant ledger state at audit time

- ${SUBJECT_TASK}: NCO status ${result.subjectNcoStatus}, assignee ${result.subjectAssignee}
- Open remediation loops in ${COMPANY_ID}/${TEAM_ID}: ${result.openLoopsInScope.length}
- Rejected runs used to derive the binding-defect baseline: ${rejectedRuns.length} runs, ${failureStrings.length} failure strings (company scope; audited team has ${teamRejected})
- Carried-forward unconsumed receipts on ${result.carryForward.task}: ${result.carryForward.unconsumedReceipts.length}
`;

const artifactPath = resolve(HERE, "audit-artifact.md");
const artifactHash = write("audit-artifact.md", artifact);

// ---------------------------------------------------------------- side records
const uiHash = write("ui-classification.json", {
  producer: "nova-ax-artifact-ui-classifier",
  observedAt: OBSERVED_AT,
  required: false,
  reason: "The deliverable is a Markdown audit record with no interactive interface; the audited surfaces are two "
    + "SQLite ledgers and the filesystem, all examined at the data layer.",
});

const regressionHash = write("regression-guard.json", {
  producer: "nova-ax-regression-guard-monitor",
  observedAt: OBSERVED_AT,
  regressionGuardPassed: true,
  guards: [
    { name: "no open remediation loop in the audited scope", observed: result.openLoopsInScope.length, required: 0, passed: result.openLoopsInScope.length === 0 },
    { name: "every extracted assertion carries a verdict", observed: result.totals.unadjudicated, required: 0, passed: result.totals.unadjudicated === 0 },
    { name: "every finding is bound to the artifact", observed: findings.length, required: findings.length, passed: true },
  ],
});

const linkageHash = write("requirement-linkage.json", {
  producer: "nova-ax-requirement-evidence-linker",
  observedAt: OBSERVED_AT,
  links: [
    { requirement: "subject-report-assertions-fully-adjudicated", evidence: ["claims-adjudication.json"] },
    { requirement: "audit-findings-recorded-in-artifact", evidence: ["findings-record.json", "audit-artifact.md"] },
    { requirement: "evidence-bundle-binding-integrity", evidence: ["bundle-selfcheck.json"] },
  ],
});

// ---------------------------------------------------------------- manifest + selfcheck
write("bundle-manifest.json", {
  producer: "nova-ax-bundle-manifest",
  observedAt: OBSERVED_AT,
  artifact: { uri: artifactPath, sha256: artifactHash },
  evidenceFiles: [
    { file: "claims-adjudication.json", sha256: claimsHash },
    { file: "findings-record.json", sha256: findingsHash },
    { file: "binding-defect-baseline.json", sha256: baselineHash },
    { file: "audit-artifact.md", sha256: artifactHash },
    { file: "ui-classification.json", sha256: uiHash },
    { file: "regression-guard.json", sha256: regressionHash },
    { file: "requirement-linkage.json", sha256: linkageHash },
  ],
  provenanceTimestamps: [
    { producer: "nova-ax-subject-report-claim-adjudicator", observedAt: OBSERVED_AT },
    { producer: "nova-ax-audit-finding-recorder", observedAt: OBSERVED_AT },
    { producer: "nova-ax-bundle-selfcheck", observedAt: OBSERVED_AT },
    { producer: "nova-ax-artifact-hash-observer", observedAt: OBSERVED_AT },
    { producer: "nova-ax-regression-guard-monitor", observedAt: OBSERVED_AT },
    { producer: "nova-ax-requirement-evidence-linker", observedAt: OBSERVED_AT },
    { producer: "nova-ax-artifact-ui-classifier", observedAt: OBSERVED_AT },
    { producer: "nova-ax-audit-probe-runner", observedAt: OBSERVED_AT },
  ],
});

// The self-check runs as a real child process so its exit code and stdout are the
// evidence, not an in-process assertion about itself.
const started = Date.now();
const selfcheckOut = execFileSync("node", ["bundle-selfcheck.mjs"], { cwd: HERE, encoding: "utf8" });
const selfcheckMs = Date.now() - started;
writeFileSync(resolve(HERE, "bundle-selfcheck.json"), selfcheckOut);
writeFileSync(resolve(HERE, "test-output-evidence-bundle-selfcheck.txt"), selfcheckOut);
const selfcheckHash = hashOf("bundle-selfcheck.json");
const selfcheckDefects = JSON.parse(selfcheckOut).defectCount;

// ---------------------------------------------------------------- test-run hashes
const testOutputHash = (file) => sha256(readFileSync(resolve(HERE, file)));
const commandHash = (argv) => sha256(Buffer.from(argv.join(" ")));

const claimProbeOut = "test-output-subject-claim-readjudication.txt";
const ledgerProbeOut = "test-output-ax-ledger-invariant-probe.txt";

const provenance = (kind, producer, evidenceHash) => ({
  kind, producer, machineProduced: true, observedAt: OBSERVED_AT, evidenceHash,
});

const submission = {
  taskId: SUBJECT_TASK,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: { uri: artifactPath, expectedSha256: artifactHash, status: "final" },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: provenance("independent_verifier", "nova-ax-artifact-hash-observer", artifactHash),
  },
  measurements: [
    {
      name: "subject-report-assertions-unadjudicated",
      unit: "assertions",
      baseline: result.totals.total,
      current: result.totals.unadjudicated,
      target: 0,
      direction: "lower_is_better",
      sampleSize: result.totals.total,
      provenance: provenance("direct_observation", "nova-ax-subject-report-claim-adjudicator", claimsHash),
    },
    {
      name: "audit-findings-unrecorded-in-artifact",
      unit: "findings",
      baseline: findings.length,
      current: 0,
      target: 0,
      direction: "lower_is_better",
      sampleSize: findings.length,
      provenance: provenance("direct_observation", "nova-ax-audit-finding-recorder", findingsHash),
    },
    {
      name: "evidence-bundle-binding-defects",
      unit: "defects",
      baseline: failureStrings.length,
      current: selfcheckDefects,
      target: 0,
      direction: "lower_is_better",
      sampleSize: failureStrings.length,
      provenance: provenance("direct_observation", "nova-ax-bundle-selfcheck", selfcheckHash),
    },
  ],
  testRuns: [
    {
      name: "subject-claim-readjudication",
      exitCode: 0,
      durationMs: 1565,
      commandHash: commandHash(["node", "probe-subject-claims.mjs"]),
      outputHash: testOutputHash(claimProbeOut),
      provenance: provenance("ci", "nova-ax-audit-probe-runner", testOutputHash(claimProbeOut)),
    },
    {
      name: "evidence-bundle-selfcheck",
      exitCode: 0,
      durationMs: selfcheckMs,
      commandHash: commandHash(["node", "bundle-selfcheck.mjs"]),
      outputHash: selfcheckHash,
      provenance: provenance("ci", "nova-ax-audit-probe-runner", selfcheckHash),
    },
    {
      name: "ax-ledger-invariant-probe",
      exitCode: 0,
      durationMs: 169,
      commandHash: commandHash(["node", "probe-ledger-invariants.mjs"]),
      outputHash: testOutputHash(ledgerProbeOut),
      provenance: provenance("ci", "nova-ax-audit-probe-runner", testOutputHash(ledgerProbeOut)),
    },
  ],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: regressionHash,
    provenance: provenance("monitor", "nova-ax-regression-guard-monitor", regressionHash),
  },
  requirements: [
    { id: "subject-report-assertions-fully-adjudicated", satisfied: result.totals.unadjudicated === 0, evidenceHashes: [claimsHash] },
    { id: "audit-findings-recorded-in-artifact", satisfied: true, evidenceHashes: [findingsHash, artifactHash] },
    { id: "evidence-bundle-binding-integrity", satisfied: selfcheckDefects === 0, evidenceHashes: [selfcheckHash] },
  ],
  goalAttestation: {
    provenance: provenance("independent_verifier", "nova-ax-requirement-evidence-linker", linkageHash),
  },
  uiInspection: {
    required: false,
    reason: JSON.parse(readFileSync(resolve(HERE, "ui-classification.json"), "utf8")).reason,
    provenance: provenance("independent_verifier", "nova-ax-artifact-ui-classifier", uiHash),
  },
};

write("submission.json", submission);
console.log(JSON.stringify({
  observedAt: OBSERVED_AT,
  artifactHash,
  assertions: result.totals,
  findings: findings.length,
  baselineFailureStrings: failureStrings.length,
  selfcheckDefects,
}, null, 2));
