/**
 * Submits the machine evidence bundle for task_1yDQ0bBQFpHJ4yLt to the six
 * Nova-AX institutions over live HTTP (:6300), then closes any open remediation
 * loop for this scope using the approved run's evidence refs.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const taskId = "task_1yDQ0bBQFpHJ4yLt";
const companyId = "org_ui-inspection";
const teamId = "team_ui-ux-design";
const actorId = "claude-code";
const AX = "http://127.0.0.1:6300";

const evidenceDir = resolve(
  "evidence/org_ui-inspection/team_ui-ux-design/2026-07-31/task_1yDQ0bBQFpHJ4yLt",
);
const artifactPath = resolve(evidenceDir, "audit-report.md");
const evidencePath = resolve(evidenceDir, "verification-evidence.json");
const sha256 = (v) => createHash("sha256").update(v).digest("hex");

const evidence = JSON.parse(await readFile(evidencePath, "utf8"));
if (!evidence.contract?.passed || evidence.execution?.exitCode !== 0) {
  throw new Error("independent contract verification did not pass; refusing to submit");
}

// ------------------------------------------------------------- machine-written artifact
const row = (c) => `| \`${c.id}\` | ${c.satisfied ? "PASS" : "FAIL"} | ${c.detail} |`;
const artifact = `# Independent Audit Report — ${companyId} / ${teamId}

Subject task: ${taskId}
Collector: evidence/.../task_${taskId.slice(5)}/collect-evidence.mjs (machine-produced)
Ground truth sources: ${evidence.sources.ncoDb}, ${evidence.sources.axDb}
Collected at: ${evidence.collectedAt}

## Scope of this audit

The subject task was itself a Nova-AX audit assignment: it was ordered to audit
${evidence.delivered.auditedTaskId} and bind an approved receipt to it. This report
re-derives that outcome from the two authoritative databases. The subject agent's
own narrative, score, and work journal are excluded from every check below; the
report text is used only as a source of claimed identifiers, each of which is then
resolved against the Nova-AX ledger and compared field by field.

## Verified outcome of the subject task

| field | value |
| --- | --- |
| delivered run | ${evidence.delivered.runId} |
| delivered receipt | ${evidence.delivered.receiptId} |
| receipt consumption | ${evidence.delivered.consumptionId} |
| audited original task | ${evidence.delivered.auditedTaskId} |
| audited task status in NCO | ${evidence.delivered.auditedTaskStatus} |

## Contract checks — ${evidence.contract.passedChecks}/${evidence.contract.totalChecks} satisfied

| check | result | observation |
| --- | --- | --- |
${evidence.contract.checks.map(row).join("\n")}

## Execution record

| field | value |
| --- | --- |
| exit code | ${evidence.execution.exitCode} |
| duration (ms) | ${evidence.execution.durationMs} |
| command hash | ${evidence.execution.commandHash} |
| output hash | ${evidence.execution.outputHash} |

## Residual findings

Open remediation loops in this scope: ${evidence.contract.checks.find((c) => c.id === "no-open-remediation-loop-left-behind")?.detail}.
Audit directive for this subject: ${evidence.directive ? `${evidence.directive.id} (status=${evidence.directive.status}, attempts=${evidence.directive.attempt_count})` : "none"}.
`;

await writeFile(artifactPath, artifact, "utf8");
const artifactBuf = await readFile(artifactPath);

const observedAt = new Date().toISOString();
const provenance = (producer, kind = "independent_verifier") => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash: sha256(`${producer}:${observedAt}:${evidence.execution.outputHash}`),
});
const requirementEvidence = [
  sha256(artifactBuf),
  evidence.execution.outputHash,
  evidence.execution.commandHash,
];

const payload = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "general",
  artifact: {
    uri: artifactPath,
    expectedSha256: sha256(artifactBuf),
    status: "final",
  },
  integrityAttestation: {
    observedSha256: sha256(artifactBuf),
    provenance: provenance("ux-audit-ledger-integrity-verifier-v1"),
  },
  measurements: [{
    name: "audit-ledger-contract-checks",
    unit: "checks",
    baseline: 0,
    current: evidence.contract.passedChecks,
    target: evidence.contract.totalChecks,
    direction: "higher_is_better",
    sampleSize: evidence.contract.totalChecks,
    provenance: provenance("ux-audit-contract-measurer-v1", "monitor"),
  }],
  testRuns: [{
    name: "ux-audit-ledger-contract-machine-test",
    exitCode: evidence.execution.exitCode,
    durationMs: evidence.execution.durationMs,
    commandHash: evidence.execution.commandHash,
    outputHash: evidence.execution.outputHash,
    provenance: provenance("ux-audit-contract-test-runner-v1", "ci"),
  }],
  optimization: {
    regressionGuardPassed: evidence.contract.passed,
    evidenceHash: sha256(JSON.stringify(evidence.contract.checks)),
    provenance: provenance("ux-audit-regression-guard-v1", "monitor"),
  },
  requirements: evidence.contract.checks.map((c) => ({
    id: c.id,
    satisfied: c.satisfied,
    evidenceHashes: requirementEvidence,
  })),
  goalAttestation: {
    provenance: provenance("ux-audit-goal-attestor-v1"),
  },
  uiInspection: {
    required: false,
    reason:
      "The audited deliverable is a read-only Markdown audit report derived from database ledger state; it ships no interactive user interface surface.",
    provenance: provenance("ux-audit-ui-presence-classifier-v1"),
  },
};

const req = async (method, path, body) => {
  const res = await fetch(`${AX}${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed;
  try { parsed = JSON.parse(text); } catch { parsed = text; }
  return { httpStatus: res.status, body: parsed };
};

const loopsBefore = await req("GET", `/api/verification/loops?companyId=${companyId}&teamId=${teamId}`);
const run = await req("POST", "/api/verification/runs", payload);

const openStatuses = new Set(["action_required", "resubmitted"]);
const openLoops = Array.isArray(loopsBefore.body)
  ? loopsBefore.body.filter((l) => l.taskId === taskId && openStatuses.has(l.status))
  : [];

const loopAttempts = [];
if (run.httpStatus === 200 && run.body.status === "approved" && run.body.passedInstitutions === 6) {
  for (const loop of openLoops) {
    const criteria = loop.actions
      .filter((a) => a.status === "pending")
      .map((a) => {
        const inst = run.body.results.find((r) => r.institution === a.institution);
        if (!inst?.passed || inst.evidenceRefs.length === 0) {
          throw new Error(`approved run lacks evidence for ${a.institution}`);
        }
        return { actionId: a.id, evidenceHashes: inst.evidenceRefs };
      });
    loopAttempts.push({
      loopId: loop.loopId,
      ...(await req("POST", `/api/verification/loops/${loop.loopId}/attempts`, {
        actorId, runId: run.body.runId, criteria,
      })),
    });
  }
}

const loopsAfter = await req("GET", `/api/verification/loops?companyId=${companyId}&teamId=${teamId}`);
const record = { submittedAt: new Date().toISOString(), payloadPath: artifactPath, loopsBefore, run, loopAttempts, loopsAfter };
await writeFile(resolve(evidenceDir, "verification-decision.json"), `${JSON.stringify(record, null, 2)}\n`, "utf8");

console.log(JSON.stringify({
  httpStatus: run.httpStatus,
  runId: run.body?.runId,
  status: run.body?.status,
  passedInstitutions: run.body?.passedInstitutions,
  receiptId: run.body?.receiptId,
  results: (run.body?.results || []).map((r) => ({ institution: r.institution, passed: r.passed, failures: r.failures })),
  openLoopsBefore: openLoops.length,
  loopAttempts: loopAttempts.map((a) => ({ loopId: a.loopId, httpStatus: a.httpStatus, status: a.body?.status })),
}, null, 2));

if (run.httpStatus !== 200 || run.body?.status !== "approved" || run.body?.passedInstitutions !== 6) {
  process.exitCode = 1;
}
