#!/usr/bin/env node
/**
 * Submit the independently collected evidence to the production Nova-AX
 * verification authority and bind the approved receipt to one completion event.
 *
 * The HTTP services are not required: this invokes the same authority class,
 * receipt signer, institution decision code, active-scope gate, and receipt
 * consumption transaction used by src/index.ts against the same operating DB.
 */
import "dotenv/config";
import Database from "better-sqlite3";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SupremeVerificationAuthority } from "../../src/core/verification-authority.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX_ROOT = "/Users/nova-ai/project/nova-ax";
const DB_PATH = join(AX_ROOT, "db/nova-ax.db");
const TASK_ID = "task_tech_port_audit_2026";
const COMPANY_ID = "org_technology-porting";
const TEAM_ID = "company-scope";
const ACTOR_ID = "codex";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const hashFile = (path) => sha256(readFileSync(path));
const writeJson = (path, value) =>
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

const secret =
  process.env.AX_VERIFICATION_SECRET
  || process.env.AX_NCO_SECRET
  || process.env.AX_API_TOKEN;
if (!secret || secret.length < 16) {
  throw new Error("Nova-AX verification secret is unavailable");
}

const indexPath = join(HERE, "evidence-index.json");
const index = JSON.parse(readFileSync(indexPath, "utf8"));
for (const [label, evidence] of Object.entries(index.files)) {
  const observedHash = hashFile(evidence.path);
  if (observedHash !== evidence.sha256) {
    throw new Error(
      `${label} evidence changed: ${observedHash} != ${evidence.sha256}`
    );
  }
}

const measurement = JSON.parse(
  readFileSync(index.files.measurement.path, "utf8")
);
const goal = JSON.parse(
  readFileSync(index.files.goalAttestation.path, "utf8")
);
const observedAt = index.observedAt;
const provenance = (kind, producer, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

const submission = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: {
    uri: index.files.artifact.path,
    expectedSha256: index.files.artifact.sha256,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: index.files.artifact.sha256,
    provenance: provenance(
      "independent_verifier",
      "technology-porting-independent-integrity-verifier",
      index.files.integrityAttestation.sha256
    ),
  },
  uiInspection: {
    required: false,
    reason:
      "The audited final artifact is machine-generated JSON and has no rendered or interactive UI surface.",
    provenance: provenance(
      "direct_observation",
      "technology-porting-artifact-classifier",
      index.files.uiClassification.sha256
    ),
  },
  measurements: [
    {
      name: "company_work_report_submission_rate_4d_pct",
      unit: "percent",
      baseline:
        index.metrics.workReportSubmissionRatePct.baseline,
      current:
        index.metrics.workReportSubmissionRatePct.current,
      target:
        index.metrics.workReportSubmissionRatePct.target,
      direction: "higher_is_better",
      sampleSize:
        index.metrics.workReportSubmissionRatePct.sampleSize,
      provenance: provenance(
        "monitor",
        "technology-porting-readonly-sql-collector",
        index.files.measurement.sha256
      ),
    },
    {
      name: "company_terminal_task_completion_rate_72h_pct",
      unit: "percent",
      baseline:
        index.metrics.terminalTaskCompletionRatePct.baseline,
      current:
        index.metrics.terminalTaskCompletionRatePct.current,
      target:
        index.metrics.terminalTaskCompletionRatePct.target,
      direction: "higher_is_better",
      sampleSize:
        index.metrics.terminalTaskCompletionRatePct.sampleSize,
      provenance: provenance(
        "monitor",
        "technology-porting-readonly-sql-collector",
        index.files.measurement.sha256
      ),
    },
  ],
  testRuns: [
    {
      name: "nova-ax-verification-suite",
      exitCode: index.testRun.exitCode,
      durationMs: index.testRun.durationMs,
      commandHash: index.testRun.commandHash,
      outputHash: index.testRun.outputHash,
      provenance: provenance(
        "ci",
        "nova-ax-local-verification-runner",
        index.files.testOutput.sha256
      ),
    },
  ],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: index.files.regressionGuard.sha256,
    provenance: provenance(
      "independent_verifier",
      "technology-porting-regression-guard",
      index.files.regressionGuard.sha256
    ),
  },
  requirements: goal.requirements,
  goalAttestation: {
    provenance: provenance(
      "independent_verifier",
      "technology-porting-independent-goal-verifier",
      index.files.goalAttestation.sha256
    ),
  },
};
writeJson(join(HERE, "submission-payload.json"), submission);

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("synchronous = NORMAL");
const authority = new SupremeVerificationAuthority(db, {
  secret,
  allowedRoots: [AX_ROOT],
  autoStartRemediation: true,
  remediationMaxIterations: 5,
  requireActiveScope: true,
});

let decision;
let receiptId;
const existing = db.prepare(`
  SELECT r.id AS runId, p.id AS receiptId
  FROM verification_runs r
  JOIN verification_receipts p ON p.run_id=r.id
  WHERE r.task_id=? AND r.company_id=? AND r.team_id=? AND r.actor_id=?
    AND r.status='approved'
    AND json_extract(r.evidence_summary_json, '$.claimedArtifactHash')=?
  ORDER BY r.created_at DESC, r.rowid DESC
  LIMIT 1
`).get(
  TASK_ID,
  COMPANY_ID,
  TEAM_ID,
  ACTOR_ID,
  index.files.artifact.sha256
);

if (existing) {
  decision = authority.getRun(existing.runId);
  receiptId = existing.receiptId;
} else {
  decision = await authority.submit(submission);
  receiptId = decision.receiptId;
}
writeJson(join(HERE, "verification-decision.json"), decision);

if (
  !decision
  || decision.status !== "approved"
  || decision.passedInstitutions !== 6
  || !receiptId
) {
  db.close();
  throw new Error(
    `verification was not approved 6/6: ${JSON.stringify(decision)}`
  );
}

const existingConsumption = db.prepare(`
  SELECT id, receipt_id AS receiptId, event_id AS eventId, consumed_at AS consumedAt
  FROM verification_receipt_consumptions
  WHERE receipt_id=?
`).get(receiptId);
let completionBinding;
if (existingConsumption) {
  completionBinding = {
    accepted: true,
    alreadyBound: true,
    runId: decision.runId,
    receiptId,
    ...existingConsumption,
  };
} else {
  const eventId = `completion_${TASK_ID}_${randomUUID()}`;
  const consumption = authority.consumeCompletionReceipts({
    receiptId,
    taskId: TASK_ID,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    actorId: ACTOR_ID,
    eventId,
  });
  completionBinding = {
    ...consumption,
    alreadyBound: false,
    eventId,
    receiptId,
  };
  if (!consumption.accepted) {
    writeJson(join(HERE, "completion-binding.json"), completionBinding);
    db.close();
    throw new Error(
      `completion receipt was rejected: ${consumption.reason}`
    );
  }
}
writeJson(join(HERE, "completion-binding.json"), completionBinding);

const finalRun = db.prepare(`
  SELECT r.id AS runId, r.task_id AS taskId, r.company_id AS companyId,
         r.team_id AS teamId, r.actor_id AS actorId, r.status,
         r.passed_institutions AS passedInstitutions,
         r.evidence_digest AS evidenceDigest, r.results_json AS resultsJson,
         r.created_at AS createdAt, p.id AS receiptId
  FROM verification_runs r
  JOIN verification_receipts p ON p.run_id=r.id
  WHERE r.id=?
`).get(decision.runId);
const finalLoop = db.prepare(`
  SELECT id AS loopId, original_run_id AS originalRunId, task_id AS taskId,
         status, current_iteration AS currentIteration,
         max_iterations AS maxIterations, latest_run_id AS latestRunId,
         updated_at AS updatedAt
  FROM verification_loops
  WHERE id='vloop_8bc759a6-9da0-4857-af3c-6a4ce5ef7bf8'
`).get();
const loopAttempt = db.prepare(`
  SELECT id AS attemptId, loop_id AS loopId, iteration, actor_id AS actorId,
         run_id AS runId, decision, created_at AS createdAt
  FROM verification_loop_attempts
  WHERE loop_id='vloop_8bc759a6-9da0-4857-af3c-6a4ce5ef7bf8'
    AND iteration=1
`).get();
const remainingActions = db.prepare(`
  SELECT institution, failure, status
  FROM verification_remediations
  WHERE loop_id='vloop_8bc759a6-9da0-4857-af3c-6a4ce5ef7bf8'
    AND status!='resolved'
  ORDER BY institution, failure
`).all();
const receiptConsumption = db.prepare(`
  SELECT id, receipt_id AS receiptId, event_id AS eventId,
         consumed_at AS consumedAt
  FROM verification_receipt_consumptions
  WHERE receipt_id=?
`).get(receiptId);
const completionAudit = db.prepare(`
  SELECT event_type AS eventType, run_id AS runId, receipt_id AS receiptId,
         task_id AS taskId, company_id AS companyId, team_id AS teamId,
         actor_id AS actorId, details_json AS detailsJson,
         created_at AS createdAt
  FROM verification_audit
  WHERE event_type='completion_accepted' AND receipt_id=?
  ORDER BY created_at DESC
  LIMIT 1
`).get(receiptId);

const finalVerification = {
  verifiedAt: new Date().toISOString(),
  databasePath: DB_PATH,
  databaseQuickCheck: db.pragma("quick_check", { simple: true }),
  run: {
    ...finalRun,
    results: JSON.parse(finalRun.resultsJson),
    resultsJson: undefined,
  },
  loop: finalLoop,
  loopAttempt,
  remainingActions,
  receiptConsumption,
  completionAudit: completionAudit
    ? {
        ...completionAudit,
        details: JSON.parse(completionAudit.detailsJson),
        detailsJson: undefined,
      }
    : null,
  evidencePaths: Object.values(index.files),
};
writeJson(join(HERE, "final-verification.json"), finalVerification);
db.close();

console.log(
  JSON.stringify(
    {
      runId: finalRun.runId,
      status: finalRun.status,
      passedInstitutions: finalRun.passedInstitutions,
      receiptId: finalRun.receiptId,
      completionEventId: receiptConsumption.eventId,
      loopStatus: finalLoop.status,
      loopAttemptDecision: loopAttempt.decision,
      remainingActionCount: remainingActions.length,
      finalVerificationPath: join(HERE, "final-verification.json"),
    },
    null,
    2
  )
);
