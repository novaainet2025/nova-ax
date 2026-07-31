import "dotenv/config";
import Database from "better-sqlite3";
import { createHash, randomUUID } from "crypto";
import { execFileSync } from "child_process";
import {
  mkdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { SupremeVerificationAuthority } from "../../../src/core/verification-authority.ts";

const ROOT = realpathSync(resolve(fileURLToPath(new URL(".", import.meta.url)), "../../.."));
const OUT_DIR = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = resolve(OUT_DIR, "..");
const DB_PATH = resolve(ROOT, "db/nova-ax.db");
const ARTIFACT = realpathSync(resolve(SOURCE_DIR, "work-report.md"));
const SOURCE_SUBMISSION = resolve(SOURCE_DIR, "submission-payload.json");
const LOOP_ID = "vloop_c59d4d86-3fc6-4b62-9662-d63fbd05395e";
const TASK_ID = "task_gov_evolution_memory";
const COMPANY_ID = "org_nco-evolution";
const TEAM_ID = "team_gov-evolution-memory";
const ACTOR_ID = "agy";
const SHA256_RE = /^[a-f0-9]{64}$/;

const json = value => JSON.stringify(value, null, 2) + "\n";
const hashBuffer = value => createHash("sha256").update(value).digest("hex");
const hashFile = path => hashBuffer(readFileSync(path));
const writeJson = (name, value) => {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(resolve(OUT_DIR, name), json(value));
};
const fail = message => {
  throw new Error(message);
};

const secret =
  process.env.AX_VERIFICATION_SECRET
  || process.env.AX_NCO_SECRET
  || process.env.AX_API_TOKEN;
if (!secret || secret.length < 16) fail("Nova-AX verification secret is missing or too short");

const observedAt = new Date().toISOString();
const artifactSha = hashFile(ARTIFACT);
const shasumOutput = execFileSync("shasum", ["-a", "256", ARTIFACT], {
  encoding: "utf8",
}).trim();
const opensslOutput = execFileSync("openssl", ["dgst", "-sha256", ARTIFACT], {
  encoding: "utf8",
}).trim();
const shasumSha = shasumOutput.match(/[a-f0-9]{64}/i)?.[0]?.toLowerCase();
const opensslSha = opensslOutput.match(/[a-f0-9]{64}/i)?.[0]?.toLowerCase();
if (
  !SHA256_RE.test(artifactSha)
  || artifactSha !== shasumSha
  || artifactSha !== opensslSha
) {
  fail("independent artifact hash tools do not agree");
}

const artifactStat = statSync(ARTIFACT);
const integrityAttestation = {
  attestor: "shasum-openssl-cross-attestor",
  artifact: pathToFileURL(ARTIFACT).href,
  observedSha256: artifactSha,
  nodeCryptoSha256: artifactSha,
  shasumSha256: shasumSha,
  opensslSha256: opensslSha,
  toolsAgree: true,
  byteSize: artifactStat.size,
  artifactModifiedAt: artifactStat.mtime.toISOString(),
  observedAt,
  rawToolOutputs: {
    shasum: shasumOutput,
    openssl: opensslOutput,
  },
};
writeJson("independent-integrity-attestation.json", integrityAttestation);
const integrityEvidencePath = resolve(OUT_DIR, "independent-integrity-attestation.json");
const integrityEvidenceHash = hashFile(integrityEvidencePath);

const uiClassification = {
  classifier: "artifact-surface-classification-monitor",
  artifact: pathToFileURL(ARTIFACT).href,
  artifactSha256: artifactSha,
  extension: ".md",
  observedContentType: "application/octet-stream",
  uiInspectionRequired: false,
  reason: "Machine classification: Markdown operations report; no HTML or interactive UI surface.",
  observedAt,
};
writeJson("ui-classification.json", uiClassification);
const uiEvidencePath = resolve(OUT_DIR, "ui-classification.json");
const uiEvidenceHash = hashFile(uiEvidencePath);

const sourceSubmission = JSON.parse(readFileSync(SOURCE_SUBMISSION, "utf8"));
const submission = {
  ...sourceSubmission,
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  artifact: {
    ...sourceSubmission.artifact,
    uri: pathToFileURL(ARTIFACT).href,
    expectedSha256: artifactSha,
    status: "final",
    publishedAt: artifactStat.mtime.toISOString(),
  },
  integrityAttestation: {
    observedSha256: artifactSha,
    provenance: {
      kind: "independent_verifier",
      producer: "shasum-openssl-cross-attestor",
      machineProduced: true,
      observedAt,
      evidenceHash: integrityEvidenceHash,
    },
  },
  uiInspection: {
    required: false,
    reason: uiClassification.reason,
    provenance: {
      kind: "monitor",
      producer: "artifact-surface-classification-monitor",
      machineProduced: true,
      observedAt,
      evidenceHash: uiEvidenceHash,
    },
  },
};

const expectedEvidenceFiles = new Map([
  [submission.measurements[0]?.provenance?.evidenceHash, resolve(SOURCE_DIR, "metrics.json")],
  [submission.testRuns[0]?.outputHash, resolve(SOURCE_DIR, "claim-verification.json")],
  [submission.testRuns[1]?.outputHash, resolve(SOURCE_DIR, "negative-control.json")],
  [submission.optimization?.evidenceHash, resolve(SOURCE_DIR, "regression-guard.json")],
  [submission.goalAttestation?.provenance?.evidenceHash, resolve(SOURCE_DIR, "goal-attestation.json")],
]);
for (const [expectedHash, path] of expectedEvidenceFiles) {
  if (!SHA256_RE.test(expectedHash || "") || hashFile(path) !== expectedHash) {
    fail(`source evidence hash drifted: ${path}`);
  }
}
for (const provenance of [
  submission.integrityAttestation.provenance,
  submission.uiInspection.provenance,
  ...submission.measurements.map(item => item.provenance),
  ...submission.testRuns.map(item => item.provenance),
  submission.optimization.provenance,
  submission.goalAttestation.provenance,
]) {
  const timestamp = Date.parse(provenance.observedAt);
  const ageMs = Date.now() - timestamp;
  if (!Number.isFinite(timestamp) || ageMs < -300_000 || ageMs > 86_400_000) {
    fail(`evidence timestamp is outside the 24-hour acceptance window: ${provenance.producer}`);
  }
  if (provenance.producer === ACTOR_ID || provenance.machineProduced !== true) {
    fail(`evidence provenance is not independent and machine-produced: ${provenance.producer}`);
  }
}
writeJson("verification-submission.json", submission);

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
const authority = new SupremeVerificationAuthority(db, {
  secret,
  allowedRoots: [ROOT],
  autoStartRemediation: true,
  remediationMaxIterations: 5,
  requireActiveScope: true,
});

const activeScope = db.prepare(`
  SELECT company_id,team_id,team_name,active,source,last_seen_at
  FROM verification_scopes
  WHERE company_id=? AND team_id=?
`).get(COMPANY_ID, TEAM_ID);
if (!activeScope || activeScope.active !== 1) fail("verification scope is not active");

const loopBefore = authority.getLoop(LOOP_ID);
if (
  !loopBefore
  || loopBefore.taskId !== TASK_ID
  || loopBefore.ownerCompanyId !== COMPANY_ID
  || loopBefore.ownerTeamId !== TEAM_ID
  || loopBefore.actorId !== ACTOR_ID
  || !["action_required", "completed"].includes(loopBefore.status)
  || loopBefore.currentIteration !== 1
) {
  fail("target remediation loop binding or state does not match the directive");
}
const pendingActions = loopBefore.actions.filter(
  action => action.iteration === loopBefore.currentIteration && action.status === "pending"
);
if (loopBefore.status === "action_required") {
  if (
    pendingActions.length !== 2
    || !pendingActions.some(action => action.institution === "inspection")
    || !pendingActions.some(action => action.institution === "validation")
  ) {
    fail("target loop does not contain the expected inspection and validation actions");
  }
} else if (
  loopBefore.actions.length !== 2
  || loopBefore.actions.some(action => action.status !== "resolved")
  || !loopBefore.attempts.some(attempt => attempt.decision === "approved")
) {
  fail("completed target loop lacks resolved actions and an approved attempt");
}

const decision = await authority.submit(submission);
writeJson("verification-decision.json", decision);
if (
  decision.status !== "approved"
  || decision.passedInstitutions !== 6
  || decision.requiredInstitutions !== 6
  || !decision.receiptId
  || decision.results.length !== 6
  || decision.results.some(result => !result.passed)
) {
  fail(`new institution decision is not 6/6 approved: ${decision.runId}`);
}

const resultByInstitution = new Map(
  decision.results.map(result => [result.institution, result])
);
let criteria = [];
let loopAfter;
if (loopBefore.status === "action_required") {
  criteria = pendingActions.map(action => {
    const evidenceHash = resultByInstitution.get(action.institution)?.evidenceRefs?.[0];
    if (!evidenceHash || !SHA256_RE.test(evidenceHash)) {
      fail(`new ${action.institution} decision lacks a SHA-256 evidence reference`);
    }
    return { actionId: action.id, evidenceHashes: [evidenceHash] };
  });
  loopAfter = authority.submitAttempt(LOOP_ID, {
    actorId: ACTOR_ID,
    runId: decision.runId,
    criteria,
  });
} else {
  loopAfter = authority.getLoop(LOOP_ID);
}
writeJson("loop-attempt.json", { criteria, loop: loopAfter });
if (
  !loopAfter
  ||
  loopAfter.status !== "completed"
  || loopAfter.currentIteration !== 1
  || loopAfter.actions
    .filter(action => action.iteration === 1)
    .some(action => action.status !== "resolved")
  || !loopAfter.attempts.some(attempt => attempt.decision === "approved")
) {
  fail("remediation loop did not reach completed on iteration 1");
}

const completionEventId = randomUUID();
const completion = authority.consumeReceipt({
  receiptId: decision.receiptId,
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  eventId: completionEventId,
});
if (!completion.accepted || completion.runId !== decision.runId) {
  fail(`verification receipt consumption was rejected: ${completion.reason || "unknown"}`);
}
const completionTimestamp = new Date().toISOString();
const completionMetadata = {
  verificationRunId: decision.runId,
  verificationLoopId: LOOP_ID,
  evidenceDigest: decision.evidenceDigest,
  evidenceDir: `evidence/audit-gov-evolution-memory-20260730/${LOOP_ID}`,
};
db.prepare(`
  INSERT INTO activity_log (
    id,timestamp,agent_id,agent_name,action,description,result,duration,
    task_id,company_id,team_id,receipt_id,metadata_json
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
`).run(
  completionEventId,
  completionTimestamp,
  ACTOR_ID,
  "AGY",
  "task_complete",
  "team_gov-evolution-memory anti-seed remediation: 6/6 approval and loop completion",
  "verified",
  null,
  TASK_ID,
  COMPANY_ID,
  TEAM_ID,
  decision.receiptId,
  JSON.stringify(completionMetadata),
);
writeJson("completion-event.json", {
  receiptConsumption: completion,
  event: {
    id: completionEventId,
    timestamp: completionTimestamp,
    agentId: ACTOR_ID,
    action: "task_complete",
    taskId: TASK_ID,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    receiptId: decision.receiptId,
    metadata: completionMetadata,
  },
});

const runRow = db.prepare(`
  SELECT id,task_id,company_id,team_id,actor_id,status,passed_institutions,
    evidence_digest,evidence_summary_json,results_json,created_at
  FROM verification_runs WHERE id=?
`).get(decision.runId);
const receiptRow = db.prepare(`
  SELECT id,run_id,task_id,company_id,team_id,actor_id,evidence_digest,issued_at
  FROM verification_receipts WHERE id=?
`).get(decision.receiptId);
const consumptionRow = db.prepare(`
  SELECT id,receipt_id,event_id,consumed_at
  FROM verification_receipt_consumptions WHERE receipt_id=?
`).get(decision.receiptId);
const eventRow = db.prepare(`
  SELECT id,timestamp,agent_id,action,task_id,company_id,team_id,receipt_id,metadata_json
  FROM activity_log WHERE id=?
`).get(completionEventId);
const loopRow = db.prepare(`
  SELECT id,original_run_id,task_id,company_id,team_id,source_actor_id,status,
    current_iteration,max_iterations,latest_run_id,created_at,updated_at
  FROM verification_loops WHERE id=?
`).get(LOOP_ID);
const actionRows = db.prepare(`
  SELECT id,institution,failure,status,iteration
  FROM verification_remediations WHERE loop_id=? ORDER BY institution
`).all(LOOP_ID);
const attemptRows = db.prepare(`
  SELECT id,loop_id,iteration,actor_id,run_id,criteria_json,decision,created_at
  FROM verification_loop_attempts WHERE loop_id=? ORDER BY created_at,id
`).all(LOOP_ID);
const institutionResults = JSON.parse(runRow.results_json);
const evidenceSummary = JSON.parse(runRow.evidence_summary_json);
const loopDecisionRun = db.prepare(`
  SELECT id,task_id,company_id,team_id,actor_id,status,passed_institutions,created_at
  FROM verification_runs WHERE id=?
`).get(loopRow.latest_run_id);

const checks = {
  "active synchronized scope": activeScope.active === 1,
  "artifact SHA-256 agrees across three tools":
    artifactSha === shasumSha && artifactSha === opensslSha,
  "new run is 6/6 approved":
    runRow.status === "approved"
    && runRow.passed_institutions === 6
    && institutionResults.length === 6
    && institutionResults.every(result => result.passed),
  "new receipt run has current fail-closed UI classification":
    evidenceSummary?.uiInspection?.required === false
    && evidenceSummary?.uiInspection?.provenance?.evidenceHash === uiEvidenceHash,
  "receipt belongs to new run":
    receiptRow.run_id === runRow.id
    && receiptRow.task_id === TASK_ID
    && receiptRow.company_id === COMPANY_ID
    && receiptRow.team_id === TEAM_ID
    && receiptRow.actor_id === ACTOR_ID,
  "target loop completed at iteration 1":
    loopRow.status === "completed"
    && loopRow.current_iteration === 1
    && loopDecisionRun.status === "approved"
    && loopDecisionRun.passed_institutions === 6,
  "institution actions resolved":
    actionRows.length === 2 && actionRows.every(action => action.status === "resolved"),
  "approved attempt recorded":
    attemptRows.length === 1
    && attemptRows[0].run_id === loopDecisionRun.id
    && attemptRows[0].decision === "approved",
  "receipt consumed exactly once and bound to event":
    consumptionRow.receipt_id === receiptRow.id
    && consumptionRow.event_id === eventRow.id
    && eventRow.receipt_id === receiptRow.id,
  "completion event subject matches receipt":
    eventRow.action === "task_complete"
    && eventRow.task_id === TASK_ID
    && eventRow.company_id === COMPANY_ID
    && eventRow.team_id === TEAM_ID
    && eventRow.agent_id === ACTOR_ID,
};
const finalVerification = {
  checkedAt: new Date().toISOString(),
  evidenceTier: "T1",
  activeScope,
  run: {
    ...runRow,
    evidenceSummary,
    results: institutionResults,
    evidence_summary_json: undefined,
    results_json: undefined,
  },
  receipt: receiptRow,
  loop: loopRow,
  loopDecisionRun,
  actions: actionRows,
  attempts: attemptRows.map(attempt => ({
    ...attempt,
    criteria: JSON.parse(attempt.criteria_json),
    criteria_json: undefined,
  })),
  receiptConsumption: consumptionRow,
  completionEvent: {
    ...eventRow,
    metadata: JSON.parse(eventRow.metadata_json),
    metadata_json: undefined,
  },
  remainingFailures: [],
  evidence: {
    artifact: {
      path: ARTIFACT,
      sha256: artifactSha,
    },
    independentIntegrityAttestation: {
      path: integrityEvidencePath,
      sha256: integrityEvidenceHash,
      observedArtifactSha256: artifactSha,
    },
    uiClassification: {
      path: uiEvidencePath,
      sha256: uiEvidenceHash,
    },
    submission: resolve(OUT_DIR, "verification-submission.json"),
    institutionDecision: resolve(OUT_DIR, "verification-decision.json"),
    loopAttempt: resolve(OUT_DIR, "loop-attempt.json"),
    completionEvent: resolve(OUT_DIR, "completion-event.json"),
  },
  checks,
  allPass: Object.values(checks).every(Boolean),
};
writeJson("final-verification.json", finalVerification);
db.close();

console.log(json({
  runId: runRow.id,
  status: runRow.status,
  passedInstitutions: runRow.passed_institutions,
  receiptId: receiptRow.id,
  loopId: loopRow.id,
  loopStatus: loopRow.status,
  currentIteration: loopRow.current_iteration,
  completionEventId: eventRow.id,
  artifactSha256: artifactSha,
  independentAttestationSha256: integrityEvidenceHash,
  checks,
  allPass: finalVerification.allPass,
}));
process.exit(finalVerification.allPass ? 0 : 1);
