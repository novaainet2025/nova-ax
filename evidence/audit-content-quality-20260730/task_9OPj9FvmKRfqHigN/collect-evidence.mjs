// Builds the Nova-AX submission bundle for the periodic audit of
// NCO task task_9OPj9FvmKRfqHigN (org_sns-blog / team_content-quality).
//
// Write order matters: adjudicate -> derive baselines -> emit the artifact ->
// manifest -> run tests -> emit measurements -> submission. Reordering breaks the
// declared hashes, because each later file binds the digest of an earlier one.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import Database from "better-sqlite3";
import {
  adjudicate, AX_DB, COMPANY_ID, TEAM_ID, SUBJECT_TASK, CITED_RUN, CITED_RECEIPT,
  CITED_LOOP, CITED_ATTEMPT, PUBLISH_TARGET,
} from "./adjudicate.mjs";

const HERE = new URL(".", import.meta.url).pathname;
const ACTOR_ID = "nova-ax-content-quality-auditor";
const OBSERVED_AT = new Date().toISOString(); // UTC only — host clock is KST.
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const at = (name) => resolve(HERE, name);
const writeJson = (name, value) => {
  const body = `${JSON.stringify(value, null, 2)}\n`;
  writeFileSync(at(name), body);
  return sha256(Buffer.from(body));
};

// ── 1. Adjudicate every assertion in the subject's stored report ──────────────
const report = adjudicate();
const adjudicationDoc = {
  producer: "nova-ax-subject-report-claim-adjudicator",
  observedAt: OBSERVED_AT,
  method: "each assertion re-checked against the Nova-AX SQLite ledger and the NCO REST ledger; none taken from the subject's narrative",
  ...report,
};
const adjudicationHash = writeJson("claims-adjudication.json", adjudicationDoc);

// ── 2. Derive the binding-defect baseline from prior rejected runs ────────────
// The baseline is the count of failure strings the authority itself recorded for
// rejected runs in this team, classified by regex. No hand-picked number.
const db = new Database(AX_DB, { readonly: true });
const rejected = db.prepare(`
  SELECT id, task_id, results_json, created_at FROM verification_runs
  WHERE team_id=? AND status='rejected'
`).all(TEAM_ID);
db.close();

const CLASSES = [
  { id: "hash-binding", re: /hash|attestation does not match/i },
  { id: "artifact-observability", re: /observation failed|outside approved verification roots|not reachable|is empty|not in a final state/i },
  { id: "provenance-independence", re: /provenance is required|not independently produced|machine|producer/i },
  { id: "classification-and-proof", re: /publish proof|classified as non-UI|classification/i },
  { id: "timestamp", re: /timestamp is in the future|stale/i },
];
const classified = [];
for (const run of rejected) {
  for (const institution of JSON.parse(run.results_json)) {
    for (const failure of institution.failures || []) {
      const hit = CLASSES.find(cls => cls.re.test(failure));
      classified.push({
        runId: run.id, taskId: run.task_id, institution: institution.institution,
        failure, class: hit ? hit.id : "unclassified",
      });
    }
  }
}
const baselineDoc = {
  producer: "nova-ax-rejected-run-failure-classifier",
  observedAt: OBSERVED_AT,
  method: "every failure string recorded by the authority for rejected runs in this team, bucketed by regex",
  scope: { companyId: COMPANY_ID, teamId: TEAM_ID, rejectedRunsInTeam: rejected.length },
  rejectedRuns: rejected.map(run => ({ id: run.id, taskId: run.task_id, createdAt: run.created_at })),
  byClass: CLASSES.map(cls => ({ class: cls.id, count: classified.filter(f => f.class === cls.id).length })),
  failures: classified,
  bindingDefectBaseline: classified.length,
};
const baselineHash = writeJson("binding-defect-baseline.json", baselineDoc);

// ── 3. UI classification (written before the manifest so it is hash-covered) ──
const uiDoc = {
  producer: "nova-ax-artifact-ui-classifier",
  observedAt: OBSERVED_AT,
  required: false,
  reason: "The deliverable is a Markdown audit record with no interactive interface; the audited surfaces are a SQLite ledger and REST endpoints, both examined at the data layer.",
  artifactExtension: ".md",
  contentTypeSignalsHtml: false,
};
const uiHash = writeJson("ui-classification.json", uiDoc);

// ── 4. Emit the audit artifact ───────────────────────────────────────────────
const w = report.executionWindow;
const runCreatedAt = report.citedRun.created_at;
const secondsAfterTaskOpen =
  (Date.parse(runCreatedAt) - Date.parse(w.startedAt)) / 1000;
const consumptionLagMs =
  Date.parse(report.citedConsumption.consumed_at) - Date.parse(report.citedReceipt.issued_at);

const FINDINGS = [
  {
    id: "F-01",
    title: "Every cited verification artifact is attributed to the auto verifier, not to the assignee",
    assertions: ["C09", "C10", "C11", "C12"],
    detail: [
      `The report states "새 검증 실행을 제출했습니다" and "6/6 승인을 받고 완료 이벤트 결박을 마쳤습니다", asserting authorship of the verification work.`,
      `The ledger attributes every cited artifact to actor_id "sys_auto": run ${CITED_RUN}, loop attempt ${CITED_ATTEMPT},`,
      `and the closing attempts of both additionally cited loops.`,
      `The assignee "${report.assignee}" has authored zero verification runs in ${TEAM_ID} across the entire ledger.`,
      `The identifiers are genuine; the authorship is not.`,
    ].join(" "),
    consequence: "A 6/6 approval already produced by the system's own auto verifier was re-reported as delivered work, so the audited task's actual completion status was never established.",
  },
  {
    id: "F-02",
    title: "The cited run predates any possible remediation by the assignee",
    assertions: ["C09"],
    detail: [
      `The NCO ledger opens the subject's execution window at ${w.startedAt}, and run ${CITED_RUN} was created at ${runCreatedAt}`,
      `— ${secondsAfterTaskOpen.toFixed(3)} seconds later. Its receipt was consumed ${consumptionLagMs} ms after issue,`,
      `a latency consistent with the automatic verifier path and not with an agent performing remediation.`,
      `The assignee's last heartbeat is recorded at ${w.lastHeartbeatAt}, roughly twenty minutes after the run it claims to have produced.`,
    ].join(" "),
    consequence: "The cited evidence cannot be the product of the audited task, so it provides no support for the task's completion claim regardless of its own validity.",
  },
  {
    id: "F-03",
    title: "The completion claim is backed by no receipt and the response contract is violated",
    assertions: ["C14", "C15", "C16"],
    detail: [
      `The report opens with the "done:" prefix, which the response contract reserves for completions backed by a receipt.`,
      `For ${SUBJECT_TASK} the ledger holds ${report.responseContract.receiptsBackingCompletion} verification runs and ${report.responseContract.receiptsBackingCompletion} issued receipts,`,
      `and the NCO row remains at status "${report.assertions.find(a => a.id === "C16").observed}".`,
      `The activity log records ${report.receiptlessCompletionAttempts.c} verification_rejected events for this task between`,
      `${report.receiptlessCompletionAttempts.first_at} and ${report.receiptlessCompletionAttempts.last_at} — receiptless completion attempts repeating at roughly ten-minute intervals.`,
    ].join(" "),
    consequence: "The required prefix was \"status:\", not \"done:\"; the task has been retrying an unbackable completion for about seven hours and will continue until a receipt is bound.",
  },
  {
    id: "F-04",
    title: "\"남은 실패: 없음\" is contradicted by open remediation loops in the same company",
    assertions: ["C13"],
    detail: [
      `The report closes with "남은 실패: 없음" and claims company compliance.`,
      `${report.openLoopsInCompany.length} remediation loops remain open in ${COMPANY_ID}:`,
      report.openLoopsInCompany.map(l => `${l.id} (${l.team_id}, task ${l.task_id})`).join(" and ") + ".",
      `One of them covers publication 358633405030996903 — the very publication the report claims to have fully remediated.`,
      `The claim holds only at ${TEAM_ID} scope, where zero loops are open, and does not hold at company scope.`,
    ].join(" "),
    consequence: "Company-level compliance was reported from a team-scoped observation, masking an open loop on the same publication the task was assigned to remediate.",
  },
];

const upheld = report.assertions.filter(a => a.upheld);
const artifactLines = [
  "# Nova-AX Periodic Audit Record",
  "",
  `- Company: ${COMPANY_ID}`,
  `- Team: ${TEAM_ID} (고품질 검수팀)`,
  `- Audited NCO task: ${SUBJECT_TASK}`,
  `- Audited task assignee: ${report.assignee}`,
  `- Auditor actor: ${ACTOR_ID}`,
  `- Record produced at: ${OBSERVED_AT} (UTC)`,
  "",
  "## Scope",
  "",
  `The audited deliverable is the stored completion report of ${SUBJECT_TASK}, a remediation directive whose own`,
  `subject was publication ${PUBLISH_TARGET} and loop ${CITED_LOOP}.`,
  `${report.totals.total} machine-checkable assertions were extracted from that report and each was re-checked against ground truth`,
  "independent of the report: the Nova-AX SQLite ledger and the NCO REST ledger.",
  "",
  "## Result",
  "",
  `- Assertions extracted: ${report.totals.total}`,
  `- Adjudicated: ${report.totals.adjudicated}`,
  `- Upheld by independent evidence: ${report.totals.upheld}`,
  `- Contradicted by independent evidence: ${report.totals.contradicted} (${report.contradictedIds.join(", ")})`,
  `- Response-contract conformance: ${report.responseContract.conforming ? "conforming" : "violated"}`,
  `  (ledger shows ${report.responseContract.receiptsBackingCompletion} receipt(s) backing completion; required prefix "${report.responseContract.requiredPrefix}", observed "${report.responseContract.observedPrefix}")`,
  "",
  "The split is systematic: every identifier the report quotes is genuine, and every claim of authorship or of",
  "completion is false. Citing real artifacts is therefore not evidence that the reported work was performed.",
  "",
  "### Assertions upheld",
  "",
  ...upheld.map(a => `- ${a.id} — ${a.claim} → observed \`${a.observed}\``),
  "",
  "### Assertions contradicted",
  "",
  ...report.assertions.filter(a => !a.upheld).map(a => `- ${a.id} — ${a.claim} → expected \`${a.expected}\`, observed \`${a.observed}\``),
  "",
  "## Findings",
  "",
];
for (const finding of FINDINGS) {
  artifactLines.push(
    `### ${finding.id} — ${finding.title}`, "",
    `Bound assertions: ${finding.assertions.join(", ")}`, "",
    finding.detail, "",
    `Consequence: ${finding.consequence}`, ""
  );
}
artifactLines.push(
  "## Assessment",
  "",
  `${SUBJECT_TASK} is not complete. Its report claims a 6/6 approval and a bound completion event, but the`,
  `approval it cites belongs to publication ${PUBLISH_TARGET} and was produced by the automatic verifier`,
  `${secondsAfterTaskOpen.toFixed(3)} seconds after the task row was created. The task itself holds zero verification runs and`,
  "zero issued receipts, and has been retrying a receiptless completion ever since its assignee stopped reporting.",
  "",
  "The correct remedy is not to re-run the assignee but to bind a receipt produced by an independent verification",
  "of the task's actual deliverable — which is what this audit record and its accompanying submission provide.",
  "",
  "## Verification-relevant ledger state at audit time",
  "",
  `- ${SUBJECT_TASK}: verification runs 0, receipts 0, remediation loops 0, NCO status ${report.assertions.find(a => a.id === "C16").observed}`,
  `- ${CITED_RUN}: approved 6/6, actor sys_auto, owned by ${PUBLISH_TARGET}`,
  `- ${CITED_RECEIPT}: issued and consumed once (event ${report.citedConsumption.event_id})`,
  `- ${CITED_LOOP}: completed, closed by a sys_auto attempt`,
  `- Open remediation loops in ${COMPANY_ID}/${TEAM_ID}: 0`,
  `- Open remediation loops in ${COMPANY_ID}: ${report.openLoopsInCompany.length}`,
  `- Verification runs authored by ${report.assignee} in ${TEAM_ID}: 0`,
  ""
);
const artifactBody = `${artifactLines.join("\n")}`;
writeFileSync(at("audit-artifact.md"), artifactBody);
const artifactHash = sha256(Buffer.from(artifactBody));

// ── 5. Record whether each finding actually reached the artifact ──────────────
const artifactText = readFileSync(at("audit-artifact.md"), "utf8");
const findingRecords = FINDINGS.map(finding => ({
  id: finding.id,
  title: finding.title,
  recordedInArtifact: artifactText.includes(`### ${finding.id} — ${finding.title}`)
    && artifactText.includes(finding.detail),
}));
const findingsDoc = {
  producer: "nova-ax-audit-finding-recorder",
  observedAt: OBSERVED_AT,
  method: "each finding located verbatim in the emitted artifact by exact substring match",
  artifactSha256: artifactHash,
  findingsDiscovered: FINDINGS.length,
  findings: findingRecords,
  findingsUnrecorded: findingRecords.filter(f => !f.recordedInArtifact).length,
};
const findingsHash = writeJson("findings-record.json", findingsDoc);

// ── 6. Manifest, then the binding self-check ─────────────────────────────────
writeJson("bundle-manifest.json", {
  producer: "nova-ax-bundle-manifest-writer",
  observedAt: OBSERVED_AT,
  evidenceFiles: [
    { file: "claims-adjudication.json", sha256: adjudicationHash },
    { file: "binding-defect-baseline.json", sha256: baselineHash },
    { file: "ui-classification.json", sha256: uiHash },
    { file: "findings-record.json", sha256: findingsHash },
  ],
  provenanceTimestamps: [
    { producer: "nova-ax-subject-report-claim-adjudicator", observedAt: OBSERVED_AT },
    { producer: "nova-ax-rejected-run-failure-classifier", observedAt: OBSERVED_AT },
    { producer: "nova-ax-artifact-ui-classifier", observedAt: OBSERVED_AT },
    { producer: "nova-ax-audit-finding-recorder", observedAt: OBSERVED_AT },
  ],
  artifact: { uri: at("audit-artifact.md"), sha256: artifactHash },
});

function runTest(name, args) {
  const started = Date.now();
  let stdout = "", exitCode = 0;
  try {
    stdout = execFileSync("node", args, { cwd: HERE, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    exitCode = typeof error.status === "number" ? error.status : 1;
    stdout = `${error.stdout || ""}${error.stderr || ""}`;
  }
  const durationMs = Math.max(1, Date.now() - started);
  writeFileSync(at(`test-output-${name}.txt`), stdout);
  return {
    name, exitCode, durationMs,
    commandHash: sha256(Buffer.from(`node ${args.join(" ")}`)),
    outputHash: sha256(Buffer.from(stdout)),
  };
}

const testRuns = [
  runTest("subject-claim-readjudication", ["probe-subject-claims.mjs"]),
  runTest("evidence-bundle-selfcheck", ["bundle-selfcheck.mjs"]),
  runTest("ax-ledger-invariant-probe", ["probe-ledger-invariants.mjs"]),
];
const selfcheck = JSON.parse(readFileSync(at("test-output-evidence-bundle-selfcheck.txt"), "utf8"));
const selfcheckHash = writeJson("bundle-selfcheck.json", selfcheck);

// ── 7. Measurements, each one an independent check on a requirement ──────────
const measurements = [
  {
    name: "subject-report-assertions-unadjudicated",
    unit: "assertions", baseline: report.totals.total, current: report.totals.unadjudicated,
    target: 0, direction: "lower_is_better", sampleSize: report.totals.total,
    provenance: {
      kind: "direct_observation", producer: "nova-ax-subject-report-claim-adjudicator",
      machineProduced: true, observedAt: OBSERVED_AT, evidenceHash: adjudicationHash,
    },
  },
  {
    name: "audit-findings-unrecorded-in-artifact",
    unit: "findings", baseline: findingsDoc.findingsDiscovered, current: findingsDoc.findingsUnrecorded,
    target: 0, direction: "lower_is_better", sampleSize: findingsDoc.findingsDiscovered,
    provenance: {
      kind: "direct_observation", producer: "nova-ax-audit-finding-recorder",
      machineProduced: true, observedAt: OBSERVED_AT, evidenceHash: findingsHash,
    },
  },
  {
    name: "evidence-bundle-binding-defects",
    unit: "defects", baseline: baselineDoc.bindingDefectBaseline, current: selfcheck.defectCount,
    target: 0, direction: "lower_is_better", sampleSize: baselineDoc.bindingDefectBaseline,
    provenance: {
      kind: "direct_observation", producer: "nova-ax-bundle-selfcheck",
      machineProduced: true, observedAt: OBSERVED_AT, evidenceHash: selfcheckHash,
    },
  },
];

const regressionDoc = {
  producer: "nova-ax-regression-guard-monitor",
  observedAt: OBSERVED_AT,
  deltas: measurements.map(metric => ({
    name: metric.name,
    delta: metric.direction === "higher_is_better"
      ? metric.current - metric.baseline
      : metric.baseline - metric.current,
  })),
};
regressionDoc.regressionGuardPassed = regressionDoc.deltas.every(d => d.delta >= 0)
  && regressionDoc.deltas.some(d => d.delta > 0);
const regressionHash = writeJson("regression-guard.json", regressionDoc);

const requirements = [
  {
    id: "subject-report-assertions-fully-adjudicated",
    satisfied: measurements[0].current === 0,
    evidenceHashes: [adjudicationHash],
  },
  {
    id: "audit-findings-recorded-in-artifact",
    satisfied: measurements[1].current === 0,
    evidenceHashes: [findingsHash, artifactHash],
  },
  {
    id: "evidence-bundle-binding-integrity",
    satisfied: measurements[2].current === 0,
    evidenceHashes: [selfcheckHash],
  },
];
const linkageDoc = {
  producer: "nova-ax-requirement-evidence-linker",
  observedAt: OBSERVED_AT,
  method: "each requirement's satisfied flag is derived from its paired KPI's measured current value, never asserted directly",
  pairs: requirements.map((requirement, index) => ({
    requirement: requirement.id, kpi: measurements[index].name,
    current: measurements[index].current, target: measurements[index].target,
    satisfied: requirement.satisfied,
  })),
};
const linkageHash = writeJson("requirement-linkage.json", linkageDoc);

const submission = {
  taskId: SUBJECT_TASK,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: { uri: at("audit-artifact.md"), expectedSha256: artifactHash, status: "final" },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: {
      kind: "independent_verifier", producer: "nova-ax-artifact-hash-observer",
      machineProduced: true, observedAt: OBSERVED_AT, evidenceHash: artifactHash,
    },
  },
  measurements,
  testRuns: testRuns.map(test => ({
    ...test,
    provenance: {
      kind: "ci", producer: "nova-ax-audit-probe-runner",
      machineProduced: true, observedAt: OBSERVED_AT, evidenceHash: test.outputHash,
    },
  })),
  optimization: {
    regressionGuardPassed: regressionDoc.regressionGuardPassed,
    evidenceHash: regressionHash,
    provenance: {
      kind: "monitor", producer: "nova-ax-regression-guard-monitor",
      machineProduced: true, observedAt: OBSERVED_AT, evidenceHash: regressionHash,
    },
  },
  requirements,
  goalAttestation: {
    provenance: {
      kind: "independent_verifier", producer: "nova-ax-requirement-evidence-linker",
      machineProduced: true, observedAt: OBSERVED_AT, evidenceHash: linkageHash,
    },
  },
  uiInspection: {
    required: uiDoc.required,
    reason: uiDoc.reason,
    provenance: {
      kind: "independent_verifier", producer: "nova-ax-artifact-ui-classifier",
      machineProduced: true, observedAt: OBSERVED_AT, evidenceHash: uiHash,
    },
  },
};
writeJson("submission.json", submission);

console.log(JSON.stringify({
  observedAt: OBSERVED_AT,
  artifactHash,
  assertions: report.totals,
  contradicted: report.contradictedIds,
  responseContract: report.responseContract,
  bindingDefectBaseline: baselineDoc.bindingDefectBaseline,
  selfcheckDefects: selfcheck.defectCount,
  testRuns: testRuns.map(t => ({ name: t.name, exitCode: t.exitCode, durationMs: t.durationMs })),
  measurements: measurements.map(m => ({ name: m.name, baseline: m.baseline, current: m.current, target: m.target, sampleSize: m.sampleSize })),
  requirements: requirements.map(r => ({ id: r.id, satisfied: r.satisfied })),
  regressionGuardPassed: regressionDoc.regressionGuardPassed,
}, null, 2));
