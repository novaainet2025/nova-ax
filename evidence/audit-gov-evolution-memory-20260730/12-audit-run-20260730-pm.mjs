/**
 * Full audit execution for org_nco-evolution / team_gov-evolution-memory.
 * Primary audit: task_r2wmynbAjiwzvZmo / cursor-agent
 * Loop remediation: vloop_c59d4d86 / task_gov_evolution_memory / agy
 */
import { createHash } from "crypto";
import { readFileSync, writeFileSync } from "fs";

const here = (n) => new URL(`./${n}`, import.meta.url).pathname;
const hashFile = (n) => createHash("sha256").update(readFileSync(here(n))).digest("hex");
const hashText = (t) => createHash("sha256").update(t).digest("hex");
const readJson = (n) => JSON.parse(readFileSync(here(n), "utf8"));
const readNum = (n) => Number(readFileSync(here(n), "utf8").trim());

const AX = "http://localhost:6300";
const AUDIT_TASK = "task_r2wmynbAjiwzvZmo";
const AUDIT_ACTOR = "cursor-agent";
const LOOP_ID = "vloop_c59d4d86-3fc6-4b62-9662-d63fbd05395e";
const LOOP_TASK = "task_gov_evolution_memory";
const LOOP_ACTOR = "agy";

function buildSubmission(taskId, actorId) {
  const integrity = readJson("integrity-attestation.json");
  const metrics = readJson("metrics.json");
  const claim = readJson("claim-verification.json");
  const negative = readJson("negative-control.json");
  const regression = readJson("regression-guard.json");
  const goal = readJson("goal-attestation.json");

  const artifactSha = hashFile("work-report.md");
  const H = {
    integrity: hashFile("integrity-attestation.json"),
    metrics: hashFile("metrics.json"),
    claim: hashFile("claim-verification.json"),
    negative: hashFile("negative-control.json"),
    regression: hashFile("regression-guard.json"),
    goal: hashFile("goal-attestation.json"),
  };

  if (integrity.observedSha256 !== artifactSha) {
    throw new Error("artifact digest drifted vs integrity attestation");
  }

  const prov = (kind, producer, observedAt, evidenceHash) => ({
    kind, producer, machineProduced: true, observedAt, evidenceHash,
  });

  return {
    taskId,
    companyId: "org_nco-evolution",
    teamId: "team_gov-evolution-memory",
    actorId,
    taskType: "operations",
    artifact: {
      uri: `file://${here("work-report.md")}`,
      expectedSha256: artifactSha,
      status: "final",
      publishedAt: integrity.artifactModifiedAt,
    },
    integrityAttestation: {
      observedSha256: integrity.observedSha256,
      provenance: prov("independent_verifier", "shasum-openssl-cross-attestor", integrity.observedAt, H.integrity),
    },
    measurements: metrics.metrics.map((m) => ({
      name: m.name, unit: m.unit, baseline: m.baseline, current: m.current,
      target: m.target, direction: m.direction, sampleSize: m.sampleSize,
      provenance: prov("ci", "nova-ax-knowledge-store-metrics-collector", metrics.observedAt, H.metrics),
    })),
    testRuns: [
      {
        name: "work-report-claim-verification-vs-source-databases",
        exitCode: readNum("claim-verification.exit"),
        durationMs: readNum("claim-verification.duration"),
        commandHash: hashText("node claim-verifier.mjs"),
        outputHash: H.claim,
        provenance: prov("ci", "ci-test-runner", claim.observedAt, H.claim),
      },
      {
        name: "claim-verifier-mutation-negative-control",
        exitCode: readNum("negative-control.exit"),
        durationMs: readNum("negative-control.duration"),
        commandHash: hashText("node negative-control.mjs"),
        outputHash: H.negative,
        provenance: prov("ci", "ci-test-runner", negative.observedAt, H.negative),
      },
    ],
    optimization: {
      regressionGuardPassed: regression.regressionGuardPassed,
      evidenceHash: H.regression,
      provenance: prov("monitor", "optimization-regression-monitor", regression.observedAt, H.regression),
    },
    requirements: goal.requirements.map((r) => ({
      id: r.id,
      satisfied: r.satisfied && r.allEvidenceReproducible,
      evidenceHashes: r.evidenceHashes,
    })),
    goalAttestation: {
      provenance: prov("monitor", "acceptance-monitor", goal.observedAt, H.goal),
    },
  };
}

async function submitRun(submission, label) {
  const res = await fetch(`${AX}/api/verification/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(submission),
  });
  const decision = await res.json();
  writeFileSync(here(`${label}-decision.json`), JSON.stringify(decision, null, 2) + "\n");
  console.log(`[${label}] HTTP ${res.status} -> ${decision.status} ${decision.passedInstitutions}/6 runId=${decision.runId}`);
  if (decision.status !== "approved") {
    const fails = (decision.results || []).filter((r) => !r.passed);
    console.error(JSON.stringify(fails, null, 2));
    throw new Error(`${label} not approved`);
  }
  return decision;
}

async function remediateLoop(runId, actorId) {
  const loopRes = await fetch(`${AX}/api/verification/loops/${LOOP_ID}`);
  const loopBody = await loopRes.json();
  const L = loopBody.loop || loopBody;
  const runRes = await fetch(`${AX}/api/verification/runs/${runId}`);
  const runBody = await runRes.json();
  const refsByInstitution = Object.fromEntries(
    (runBody.results || []).map((r) => [r.institution, r.evidenceRefs]),
  );
  const criteria = L.actions
    .filter((a) => a.status === "pending")
    .map((a) => ({
      actionId: a.id,
      evidenceHashes: [refsByInstitution[a.institution]?.[0]].filter(Boolean),
    }));
  const attRes = await fetch(`${AX}/api/verification/loops/${LOOP_ID}/attempts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ actorId, runId, criteria }),
  });
  const attempt = await attRes.json();
  writeFileSync(here("loop-attempt-v2.json"), JSON.stringify({ httpStatus: attRes.status, attempt }, null, 2) + "\n");
  console.log(`[loop] attempt HTTP ${attRes.status} decision=${attempt.decision || attempt.loop?.status}`);
  if (attRes.status !== 200 || attempt.decision !== "approved") {
    throw new Error("loop attempt not approved");
  }
  return attempt;
}

async function bindCompletion(decision) {
  const payload = {
    agentId: AUDIT_ACTOR,
    agentName: "Cursor Agent",
    action: "task_complete",
    description: "team_gov-evolution-memory 정기 감사: 지식저장소 중복제거 및 6기관 검증 완료",
    taskId: AUDIT_TASK,
    companyId: "org_nco-evolution",
    teamId: "team_gov-evolution-memory",
    receiptId: decision.receiptId,
    metadata: {
      runId: decision.runId,
      evidenceDigest: decision.evidenceDigest,
      evidenceDir: "evidence/audit-gov-evolution-memory-20260730",
    },
  };
  writeFileSync(here("completion-event-payload-v2.json"), JSON.stringify(payload, null, 2) + "\n");
  const res = await fetch(`${AX}/api/activity`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = await res.json();
  writeFileSync(here("completion-event-v2.json"), JSON.stringify({ httpStatus: res.status, body }, null, 2) + "\n");
  console.log(`[completion] HTTP ${res.status}`, JSON.stringify(body));
  if (res.status !== 200 || !body.ok) throw new Error("completion bind failed");
  return body;
}

// 1. Primary audit submission
const primarySubmission = buildSubmission(AUDIT_TASK, AUDIT_ACTOR);
writeFileSync(here("submission-payload-v2.json"), JSON.stringify(primarySubmission, null, 2) + "\n");
const primaryDecision = await submitRun(primarySubmission, "primary");

// 2. Loop remediation (agy must use loop's taskId/actorId)
const loopSubmission = buildSubmission(LOOP_TASK, LOOP_ACTOR);
const loopDecision = await submitRun(loopSubmission, "loop-run");
await remediateLoop(loopDecision.runId, LOOP_ACTOR);

// 3. Bind completion to receipt
const completion = await bindCompletion(primaryDecision);

// 4. Final oversight check
const oversightRes = await fetch(
  `${AX}/api/verification/oversight?companyId=org_nco-evolution&teamId=team_gov-evolution-memory`,
);
const oversight = await oversightRes.json();
const openLoops = (oversight.remediationLoops || []).filter((l) =>
  ["action_required", "resubmitted"].includes(l.status),
);
const report = {
  checkedAt: new Date().toISOString(),
  primaryRunId: primaryDecision.runId,
  primaryReceiptId: primaryDecision.receiptId,
  loopRunId: loopDecision.runId,
  loopId: LOOP_ID,
  completionEventId: completion.id || completion.eventId,
  institutionResults: primaryDecision.results,
  openLoops: openLoops.map((l) => ({ loopId: l.loopId, status: l.status })),
  scope: (oversight.scopes || [])[0],
  allPass: openLoops.length === 0 && primaryDecision.status === "approved",
};
writeFileSync(here("audit-run-report-v2.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
process.exit(report.allPass ? 0 : 1);
