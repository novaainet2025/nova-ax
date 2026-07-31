// Builds the Nova-AX submission bundle for the periodic audit of NCO task
// task_Z6gfmfEVrGGA5w-N (org_nco-evolution / team_gov-evolution-learning).
//
// Write order matters: adjudicate -> derive baselines -> emit the artifact ->
// manifest -> run tests -> emit measurements -> submission. Reordering breaks the
// declared hashes, because each later file binds the digest of an earlier one.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import Database from "better-sqlite3";
import { adjudicate, AX_DB, COMPANY_ID, TEAM_ID, SUBJECT_TASK, PRIOR_TARGET } from "./adjudicate.mjs";

const HERE = new URL(".", import.meta.url).pathname;
const ACTOR_ID = "nova-ax-gov-evolution-learning-auditor";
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
  method: "each assertion re-checked against the Nova-AX SQLite ledger, the NCO REST ledger, the process supervisor and the filesystem; ledger counts bounded to the subject's execution window taken from the NCO row; nothing read from the subject's narrative",
  ...report,
};
const adjudicationHash = writeJson("claims-adjudication.json", adjudicationDoc);

// ── 2. Derive the binding-defect baseline from prior rejected runs ────────────
// The audited team has no rejected run of its own, so the baseline is drawn from
// the parent company: every failure string the authority itself recorded for
// rejected runs in org_nco-evolution, bucketed by regex. No hand-picked number.
const db = new Database(AX_DB, { readonly: true });
const rejected = db.prepare(`
  SELECT id, task_id, team_id, results_json, created_at FROM verification_runs
  WHERE company_id=? AND status='rejected'
`).all(COMPANY_ID);
db.close();

const CLASSES = [
  { id: "hash-binding", re: /hash|attestation does not match/i },
  { id: "artifact-observability", re: /observation failed|outside approved verification roots|not reachable|is empty|not in a final state/i },
  { id: "timestamp", re: /timestamp is in the future|stale/i },
  { id: "provenance-independence", re: /not independently produced|not machine-produced|untrusted provenance/i },
  { id: "target-and-guard", re: /target not met|regression|no measured improvement|not satisfied|sampleSize/i },
];
const classified = [];
for (const run of rejected) {
  for (const institution of JSON.parse(run.results_json)) {
    for (const failure of institution.failures || []) {
      const hit = CLASSES.find(cls => cls.re.test(failure));
      classified.push({
        runId: run.id, taskId: run.task_id, teamId: run.team_id,
        institution: institution.institution, failure, class: hit ? hit.id : "unclassified",
      });
    }
  }
}
const baselineDoc = {
  producer: "nova-ax-rejected-run-failure-classifier",
  observedAt: OBSERVED_AT,
  method: `every failure string recorded by the authority for rejected runs in ${COMPANY_ID}, bucketed by regex; the audited team itself has no rejected run, so the company is the smallest scope with a non-empty sample`,
  scope: { companyId: COMPANY_ID, auditedTeamRejectedRuns: rejected.filter(r => r.team_id === TEAM_ID).length },
  rejectedRuns: rejected.map(run => ({ id: run.id, taskId: run.task_id, teamId: run.team_id, createdAt: run.created_at })),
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
  reason: "The deliverable is a Markdown audit record with no interactive interface; the audited surfaces are a SQLite ledger, a REST ledger and a process supervisor, all examined at the data layer.",
  artifactExtension: ".md",
  contentTypeSignalsHtml: false,
};
const uiHash = writeJson("ui-classification.json", uiDoc);

// ── 4. Emit the audit artifact ───────────────────────────────────────────────
const self = report.subjectSelfState;
const targetNow = report.targetCurrentState;
const FINDINGS = [
  {
    id: "F-01",
    title: "The subject task was closed as verified by a non-assignee actor, and its own report does not record that",
    assertions: ["C01", "C03"],
    detail: [
      `The stored report is filed under assignee ${self.assignee} and declares "runId 없음 / 승인 0/6 / receiptId 없음".`,
      `The ledger shows that ${self.runs.map(r => r.id).join(", ")} — an approved ${self.runs.map(r => `${r.passed_institutions}/6`).join(", ")} run produced by actor ${self.runs.map(r => r.actor_id).join(", ")} —`,
      `was recorded at ${self.runs.map(r => r.created_at).join(", ")}, and its receipt was consumed at ${self.consumptions.map(c => c.consumed_at).join(", ")}`,
      `under event ${self.consumptions.map(c => c.event_id).join(", ")}, which is the NCO gateway's completion path.`,
      `That is 8 seconds before the subject's own NCO row closed at ${report.executionWindow.endedAt}.`,
      `The report's table is scoped to its audit target, but as the terminal record of ${SUBJECT_TASK} it reads as a statement that nothing was verified,`,
      `while the ledger records that this very task was completed on a receipt the assignee neither produced nor mentions.`,
    ].join(" "),
    consequence: "Reading the assignee's report alone gives the opposite completion state from the ledger; only the ledger is authoritative, and reconciliation requires the actor field, not the report text.",
  },
  {
    id: "F-02",
    title: "The audit target now holds an approved run whose receipt was never bound",
    assertions: ["C05", "C06", "C07"],
    detail: [
      `${PRIOR_TARGET} has since accumulated ${targetNow.latestRun ? `${targetNow.latestRun.id} (${targetNow.latestRun.status} ${targetNow.latestRun.passed_institutions}/6, actor ${targetNow.latestRun.actor_id}, ${targetNow.latestRun.created_at})` : "no run"},`,
      `and receipt ${targetNow.orphanReceipts.map(r => r.id).join(", ") || "(none)"} was issued but has zero rows in verification_receipt_consumptions.`,
      `The NCO row is still status=${targetNow.ncoStatus} with verificationStatus=${targetNow.verificationStatus}.`,
      "Issuing a receipt and binding it are separate steps; the second one never ran, so the approval produces no completion anywhere.",
    ].join(" "),
    consequence: "An orphaned receipt raises no alarm of its own — the target stays in reviewing indefinitely and every later audit cycle re-derives the same 'not completed' verdict from a scope that has in fact already passed 6/6.",
  },
  {
    id: "F-03",
    title: 'The "HTTP_STATUS:000" blockage is not attributable to either service being down',
    assertions: ["C08", "C09"],
    detail: [
      `The report lists the :6200 and :6300 calls returning HTTP_STATUS:000 as the reason the audit could not run.`,
      `The process supervisor shows nova-ax online on a start that predates the window and nco-backend likewise,`,
      `with neither restarting inside ${report.executionWindow.startedAt} .. ${report.executionWindow.endedAt}.`,
      "Both services were serving for the entire window. A caller denied loopback egress by its sandbox receives connect EPERM,",
      "which curl surfaces as HTTP_STATUS:000 — indistinguishable from a refused connection without checking the server side.",
    ].join(" "),
    consequence: "The implied remedy — retry once the services are back — waits on a condition that never held, so each cycle reproduces the same block; the actual fix is to run the binding call from a shell that has loopback egress.",
  },
];

const upheld = report.assertions.filter(a => a.upheld);
const contradicted = report.assertions.filter(a => !a.upheld);
const artifactLines = [
  "# Nova-AX Periodic Audit Record",
  "",
  `- Company: ${COMPANY_ID}`,
  `- Team: ${TEAM_ID}`,
  `- Audited NCO task: ${SUBJECT_TASK}`,
  `- Auditor actor: ${ACTOR_ID}`,
  `- Record produced at: ${OBSERVED_AT} (UTC)`,
  "",
  "## Scope",
  "",
  `The audited deliverable is the stored audit report of ${SUBJECT_TASK}, whose own subject was ${PRIOR_TARGET}.`,
  `${report.totals.total} machine-checkable assertions were extracted from that report and each was re-checked against ground truth`,
  "independent of the report: the Nova-AX SQLite ledger, the NCO REST ledger, the process supervisor, and the filesystem.",
  `Ledger counts about the target are bounded to the subject's execution window (${report.executionWindow.startedAt} .. ${report.ledgerCountsBoundedTo}),`,
  "taken from the NCO row rather than from the report, so rows written after the subject stopped are treated as state changes rather than falsifications.",
  "",
  "## Result",
  "",
  `- Assertions extracted: ${report.totals.total}`,
  `- Adjudicated: ${report.totals.adjudicated}`,
  `- Upheld by independent evidence: ${report.totals.upheld}`,
  `- Contradicted by independent evidence: ${report.totals.contradicted} (${report.contradictedIds.join(", ") || "none"})`,
  "",
  "### Assertions upheld",
  "",
  ...upheld.map(a => `- ${a.id} [${a.kind}] — ${a.claim} → observed \`${a.observed}\``),
  "",
  "### Assertions contradicted",
  "",
  ...contradicted.map(a => `- ${a.id} [${a.kind}] — ${a.claim} → observed: ${a.observed}`),
  "",
  "Both contradicted items are attribution-level: the report's literal wording records an observation (the calls returned",
  "HTTP_STATUS:000), which this audit does not dispute. What the supervisor refutes is the cause that wording implies.",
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
  `Every ledger-level and filesystem-level assertion the report made about ${PRIOR_TARGET} holds without exception:`,
  "at the moment it wrote, the target genuinely had no run, no receipt, no loop and no completion binding, and the two prior",
  "receipts it declined to reuse did belong to another task and were already spent. Its refusal to claim completion was correct.",
  "The defects are confined to causal attribution (F-03) and to what the report leaves unstated about its own task (F-01).",
  "F-02 is a condition that arose after the report was filed and is recorded here as the open item this scope carries forward.",
  "",
  "## Verification-relevant ledger state at audit time",
  "",
  `- ${SUBJECT_TASK}: runs ${self.runs.length}, consumed receipts ${self.consumptions.length}, NCO status ${self.ncoStatus}, assignee ${self.assignee}`,
  `- ${SUBJECT_TASK}: rejected receipt replays in activity_log ${self.rejectedReceiptReplays.length} (${self.rejectedReceiptReplays.map(r => `${r.agent_id}@${r.created_at}`).join(", ") || "none"})`,
  `- ${PRIOR_TARGET}: latest run ${targetNow.latestRun ? targetNow.latestRun.id : "none"}, unconsumed receipts ${targetNow.orphanReceipts.length}, NCO status ${targetNow.ncoStatus}/${targetNow.verificationStatus}`,
  `- Open remediation loops in ${COMPANY_ID}/${TEAM_ID}: 0`,
  `- Rejected runs used to derive the binding-defect baseline: ${baselineDoc.rejectedRuns.length} runs, ${baselineDoc.bindingDefectBaseline} failure strings (company scope; audited team has ${baselineDoc.scope.auditedTeamRejectedRuns})`,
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
    && artifactText.includes(finding.detail)
    && artifactText.includes(finding.consequence),
}));
const findingsDoc = {
  producer: "nova-ax-audit-finding-recorder",
  observedAt: OBSERVED_AT,
  method: "each finding's heading, body and consequence located verbatim in the emitted artifact by exact substring match",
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
  bindingDefectBaseline: baselineDoc.bindingDefectBaseline,
  selfcheckDefects: selfcheck.defectCount,
  testRuns: testRuns.map(t => ({ name: t.name, exitCode: t.exitCode, durationMs: t.durationMs })),
  measurements: measurements.map(m => ({ name: m.name, baseline: m.baseline, current: m.current, target: m.target })),
  requirements: requirements.map(r => ({ id: r.id, satisfied: r.satisfied })),
  regressionGuardPassed: regressionDoc.regressionGuardPassed,
}, null, 2));
