import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import Database from "better-sqlite3";
import {
  SupremeVerificationAuthority,
  VerificationLoopError,
  type RemediationCriterion,
  type VerificationDecision,
  type VerificationLoopState,
  type VerificationSubmission,
} from "./core/verification-authority.js";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const now = () => new Date().toISOString();
const artifactHash = hash("remediation-loop-artifact");

function submission(overrides: Partial<Pick<
  VerificationSubmission,
  "taskId" | "companyId" | "teamId" | "actorId"
>> = {}): VerificationSubmission {
  return {
    taskId: overrides.taskId || "task-loop-1",
    companyId: overrides.companyId || "company-1",
    teamId: overrides.teamId || "team-1",
    actorId: overrides.actorId || "actor-1",
    taskType: "software",
    artifact: { uri: "artifact", expectedSha256: artifactHash, status: "final" },
    integrityAttestation: {
      observedSha256: artifactHash,
      provenance: {
        kind: "independent_verifier",
        producer: "integrity-system",
        machineProduced: true,
        observedAt: now(),
        evidenceHash: hash("integrity-evidence"),
      },
    },
    measurements: [{
      name: "quality",
      unit: "points",
      baseline: 0,
      current: 2,
      target: 1,
      direction: "higher_is_better",
      sampleSize: 2,
      provenance: {
        kind: "monitor",
        producer: "measurement-system",
        machineProduced: true,
        observedAt: now(),
        evidenceHash: hash("measurement-evidence"),
      },
    }],
    testRuns: [{
      name: "verification-suite",
      exitCode: 0,
      durationMs: 10,
      commandHash: hash("test-command"),
      outputHash: hash("test-output"),
      provenance: {
        kind: "ci",
        producer: "test-system",
        machineProduced: true,
        observedAt: now(),
        evidenceHash: hash("test-provenance"),
      },
    }],
    optimization: {
      regressionGuardPassed: true,
      evidenceHash: hash("optimization-evidence"),
      provenance: {
        kind: "ci",
        producer: "optimization-system",
        machineProduced: true,
        observedAt: now(),
        evidenceHash: hash("optimization-provenance"),
      },
    },
    requirements: [{
      id: "requirement-1",
      satisfied: true,
      evidenceHashes: [artifactHash, hash("test-output")],
    }],
    goalAttestation: {
      provenance: {
        kind: "independent_verifier",
        producer: "goal-system",
        machineProduced: true,
        observedAt: now(),
        evidenceHash: hash("goal-evidence"),
      },
    },
    uiInspection: {
      required: false,
      reason: "This verification-loop fixture has no user interface.",
      provenance: {
        kind: "independent_verifier",
        producer: "ui-presence-classifier",
        machineProduced: true,
        observedAt: now(),
        evidenceHash: hash("ui-presence-evidence"),
      },
    },
  };
}

function rejectedSubmission(overrides: Parameters<typeof submission>[0] = {}): VerificationSubmission {
  const rejected = submission(overrides);
  rejected.measurements[0].current = -1;
  rejected.testRuns[0].exitCode = 1;
  rejected.requirements[0].satisfied = false;
  return rejected;
}

function criteriaFor(
  loop: VerificationLoopState,
  decision: VerificationDecision
): RemediationCriterion[] {
  return loop.actions
    .filter(action => action.iteration === loop.currentIteration && action.status === "pending")
    .map(action => {
      const result = decision.results.find(item => item.institution === action.institution);
      assert.ok(result?.evidenceRefs[0], `${action.institution} must expose attempt evidence`);
      return { actionId: action.id, evidenceHashes: [result.evidenceRefs[0]] };
    });
}

function expectLoopError(
  operation: () => unknown,
  statusCode: number,
  code: string
): VerificationLoopError {
  assert.throws(operation, error => {
    assert.ok(error instanceof VerificationLoopError);
    assert.equal(error.statusCode, statusCode);
    assert.equal(error.code, code);
    return true;
  });
  try {
    operation();
  } catch (error) {
    return error as VerificationLoopError;
  }
  throw new Error("expected VerificationLoopError");
}

async function main() {
  const db = new Database(":memory:");
  const authority = new SupremeVerificationAuthority(db, {
    secret: "test-secret-loop-engine-32-bytes",
    autoStartRemediation: false,
    observer: {
      observe: async () => ({
        sha256: artifactHash,
        byteSize: 100,
        visibleCharacters: 100,
        contentType: "text/plain",
        statusCode: 200,
        observedAt: now(),
        draftSignals: [],
      }),
    },
  });

  const sourceDecision = await authority.submit(rejectedSubmission());
  assert.equal(sourceDecision.status, "rejected");
  assert.equal(sourceDecision.passedInstitutions, 2);

  const loop = authority.createLoop(sourceDecision.runId);
  assert.equal(loop.status, "action_required");
  assert.equal(loop.currentIteration, 1);
  assert.equal(loop.maxIterations, 5);
  assert.ok(loop.actions.length >= 4);
  for (const action of loop.actions) {
    assert.equal(action.loopId, loop.loopId);
    assert.equal(action.iteration, 1);
    assert.equal(action.ownerCompanyId, "company-1");
    assert.equal(action.ownerTeamId, "team-1");
    assert.ok(action.failure.length > 0);
    assert.match(action.action, /Reported failure:/);
    assert.match(action.passCriteria, /later verification run/);
    assert.ok(Array.isArray(action.evidenceRequired));
    assert.ok(action.evidenceRequired.length >= 2);
  }

  const sameFailureDecision = await authority.submit(rejectedSubmission({
    taskId: "task-loop-deterministic",
  }));
  const sameFailureLoop = authority.createLoop(sameFailureDecision.runId);
  const remediationShape = (state: VerificationLoopState) => state.actions.map(action => ({
    institution: action.institution,
    failure: action.failure,
    action: action.action,
    passCriteria: action.passCriteria,
    evidenceRequired: action.evidenceRequired,
    priority: action.priority,
  }));
  assert.deepEqual(remediationShape(sameFailureLoop), remediationShape(loop));

  const approvedSource = await authority.submit(submission());
  expectLoopError(
    () => authority.createLoop(approvedSource.runId),
    409,
    "SOURCE_RUN_APPROVED"
  );
  expectLoopError(() => authority.createLoop(sourceDecision.runId, 0), 400, "INVALID_MAX_ITERATIONS");
  expectLoopError(() => authority.createLoop(sourceDecision.runId, 21), 400, "INVALID_MAX_ITERATIONS");

  const wrongScope = await authority.submit(rejectedSubmission({ teamId: "team-2" }));
  expectLoopError(
    () => authority.submitAttempt(loop.loopId, {
      actorId: "actor-1",
      runId: wrongScope.runId,
      criteria: criteriaFor(loop, wrongScope),
    }),
    409,
    "RUN_SCOPE_MISMATCH"
  );
  const wrongTask = await authority.submit(rejectedSubmission({ taskId: "task-loop-2" }));
  expectLoopError(
    () => authority.submitAttempt(loop.loopId, {
      actorId: "actor-1",
      runId: wrongTask.runId,
      criteria: criteriaFor(loop, wrongTask),
    }),
    409,
    "RUN_SCOPE_MISMATCH"
  );
  const wrongActor = await authority.submit(rejectedSubmission({ actorId: "actor-2" }));
  expectLoopError(
    () => authority.submitAttempt(loop.loopId, {
      actorId: "actor-2",
      runId: wrongActor.runId,
      criteria: criteriaFor(loop, wrongActor),
    }),
    409,
    "ACTOR_MISMATCH"
  );
  expectLoopError(
    () => authority.submitAttempt(loop.loopId, {
      actorId: "actor-1",
      runId: sourceDecision.runId,
      criteria: criteriaFor(loop, sourceDecision),
    }),
    409,
    "RUN_NOT_NEWER"
  );

  const approvedAttempt = await authority.submit(submission());
  const validApprovedCriteria = criteriaFor(loop, approvedAttempt);
  const invalidHashCriteria = validApprovedCriteria.map((criterion, index) => ({
    ...criterion,
    evidenceHashes: index === 0 ? ["not-a-sha256"] : criterion.evidenceHashes,
  }));
  expectLoopError(
    () => authority.submitAttempt(loop.loopId, {
      actorId: "actor-1",
      runId: approvedAttempt.runId,
      criteria: invalidHashCriteria,
    }),
    400,
    "INVALID_CRITERIA_EVIDENCE"
  );
  const unlinkedCriteria = validApprovedCriteria.map((criterion, index) => ({
    ...criterion,
    evidenceHashes: index === 0 ? ["f".repeat(64)] : criterion.evidenceHashes,
  }));
  expectLoopError(
    () => authority.submitAttempt(loop.loopId, {
      actorId: "actor-1",
      runId: approvedAttempt.runId,
      criteria: unlinkedCriteria,
    }),
    409,
    "EVIDENCE_NOT_LINKED"
  );

  const rejectedAttempt = await authority.submit(rejectedSubmission());
  const continued = authority.submitAttempt(loop.loopId, {
    actorId: "actor-1",
    runId: rejectedAttempt.runId,
    criteria: criteriaFor(loop, rejectedAttempt),
  });
  assert.equal(continued.status, "action_required");
  assert.equal(continued.currentIteration, 2);
  assert.equal(continued.attempts.length, 1);
  assert.ok(continued.actions.some(action => action.iteration === 2 && action.status === "pending"));
  expectLoopError(
    () => authority.submitAttempt(loop.loopId, {
      actorId: "actor-1",
      runId: rejectedAttempt.runId,
      criteria: criteriaFor(continued, rejectedAttempt),
    }),
    409,
    "DUPLICATE_ATTEMPT"
  );

  const exhaustedSource = await authority.submit(rejectedSubmission({
    taskId: "task-loop-exhausted",
  }));
  const exhaustedLoop = authority.createLoop(exhaustedSource.runId, 1);
  const exhaustedAttempt = await authority.submit(rejectedSubmission({
    taskId: "task-loop-exhausted",
  }));
  const exhausted = authority.submitAttempt(exhaustedLoop.loopId, {
    actorId: "actor-1",
    runId: exhaustedAttempt.runId,
    criteria: criteriaFor(exhaustedLoop, exhaustedAttempt),
  });
  assert.equal(exhausted.status, "exhausted");
  assert.equal(exhausted.currentIteration, 1);
  expectLoopError(
    () => authority.submitAttempt(exhausted.loopId, {
      actorId: "actor-1",
      runId: rejectedAttempt.runId,
      criteria: [],
    }),
    409,
    "LOOP_TERMINAL"
  );

  const completedSource = await authority.submit(rejectedSubmission({
    taskId: "task-loop-completed",
  }));
  const completedLoop = authority.createLoop(completedSource.runId, 3);
  const completionDecision = await authority.submit(submission({
    taskId: "task-loop-completed",
  }));
  assert.ok(completionDecision.receiptId);
  const receiptCountBefore = (db.prepare("SELECT COUNT(*) count FROM verification_receipts").get() as any).count;
  const completed = authority.submitAttempt(completedLoop.loopId, {
    actorId: "actor-1",
    runId: completionDecision.runId,
    criteria: criteriaFor(completedLoop, completionDecision),
  });
  assert.equal(completed.status, "completed");
  assert.equal(completed.currentIteration, 1);
  assert.equal(
    (db.prepare("SELECT COUNT(*) count FROM verification_receipts").get() as any).count,
    receiptCountBefore,
    "the loop must not issue or replace a receipt"
  );
  const laterRun = await authority.submit(rejectedSubmission({
    taskId: "task-loop-completed",
  }));
  expectLoopError(
    () => authority.submitAttempt(completed.loopId, {
      actorId: "actor-1",
      runId: laterRun.runId,
      criteria: [],
    }),
    409,
    "LOOP_TERMINAL"
  );

  const reuseSourceOne = await authority.submit(rejectedSubmission({
    taskId: "task-run-reuse",
  }));
  const reuseSourceTwo = await authority.submit(rejectedSubmission({
    taskId: "task-run-reuse",
  }));
  const reuseLoopOne = authority.createLoop(reuseSourceOne.runId);
  const sharedApprovedRun = await authority.submit(submission({
    taskId: "task-run-reuse",
  }));
  const reuseCompleted = authority.submitAttempt(reuseLoopOne.loopId, {
    actorId: "actor-1",
    runId: sharedApprovedRun.runId,
    criteria: criteriaFor(reuseLoopOne, sharedApprovedRun),
  });
  assert.equal(reuseCompleted.status, "completed");
  const reuseLoopTwo = authority.createLoop(reuseSourceTwo.runId);
  expectLoopError(
    () => authority.submitAttempt(reuseLoopTwo.loopId, {
      actorId: "actor-1",
      runId: sharedApprovedRun.runId,
      criteria: criteriaFor(reuseLoopTwo, sharedApprovedRun),
    }),
    409,
    "RUN_ALREADY_USED"
  );
  assert.throws(() => db.prepare(`
    INSERT INTO verification_loops (
      id,original_run_id,task_id,company_id,team_id,source_actor_id,status,
      current_iteration,max_iterations,latest_run_id,created_at,updated_at
    ) VALUES (?,?,?,?,?,?,'action_required',1,5,NULL,?,?)
  `).run(
    "parallel-loop-blocked",
    "parallel-source-run",
    "task-run-reuse",
    "company-1",
    "team-1",
    "actor-1",
    now(),
    now()
  ), /UNIQUE constraint failed/);

  const oversight = authority.getOversight({ companyId: "company-1", teamId: "team-1" }) as any;
  assert.ok(oversight.remediationLoops.length >= 4);
  assert.ok(oversight.nextActions.length > 0);
  assert.ok(oversight.totals.activeRemediationLoops >= 1);
  assert.ok(oversight.totals.completedRemediationLoops >= 1);
  assert.ok(oversight.totals.exhaustedRemediationLoops >= 1);

  const auditEvents = new Set(
    (db.prepare("SELECT event_type FROM verification_audit").all() as Array<{ event_type: string }>)
      .map(row => row.event_type)
  );
  for (const event of [
    "remediation_start",
    "remediation_attempt",
    "remediation_continue",
    "remediation_complete",
    "remediation_exhausted",
    "remediation_reject",
  ]) {
    assert.ok(auditEvents.has(event), `audit must include ${event}`);
  }
  db.close();

  const legacyDb = new Database(":memory:");
  legacyDb.exec(`
    CREATE TABLE verification_loops (
      id TEXT PRIMARY KEY,
      original_run_id TEXT NOT NULL UNIQUE,
      task_id TEXT NOT NULL,
      company_id TEXT NOT NULL,
      team_id TEXT NOT NULL,
      status TEXT NOT NULL,
      iteration INTEGER NOT NULL,
      max_iterations INTEGER NOT NULL,
      latest_run_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE verification_remediations (
      id TEXT PRIMARY KEY,
      loop_id TEXT NOT NULL,
      company_id TEXT NOT NULL,
      team_id TEXT NOT NULL,
      institution TEXT NOT NULL,
      failure TEXT NOT NULL,
      action TEXT NOT NULL,
      pass_criteria TEXT NOT NULL,
      evidence_required TEXT NOT NULL,
      priority TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE verification_loop_attempts (
      id TEXT PRIMARY KEY,
      loop_id TEXT NOT NULL,
      iteration INTEGER NOT NULL,
      actor_id TEXT NOT NULL,
      run_id TEXT NOT NULL,
      criteria_json TEXT NOT NULL,
      decision TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(loop_id, run_id),
      UNIQUE(loop_id, iteration)
    );
    INSERT INTO verification_loops VALUES (
      'legacy-loop','legacy-run','legacy-task','legacy-company','legacy-team',
      'approved',2,5,NULL,'2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z'
    );
    INSERT INTO verification_remediations VALUES (
      'legacy-action','legacy-loop','legacy-company','legacy-team','goal','legacy failure',
      'legacy action','legacy criteria','legacy evidence','high','resolved',
      '2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z'
    );
    INSERT INTO verification_loop_attempts VALUES (
      'legacy-attempt','legacy-loop',1,'legacy-actor','legacy-attempt-run',
      '[]','rejected','2026-01-01T00:00:00.000Z'
    );
  `);
  const migratedAuthority = new SupremeVerificationAuthority(legacyDb, {
    secret: "test-secret-loop-migration-32-bytes",
    observer: { observe: async () => { throw new Error("unused"); } },
  });
  const migrated = migratedAuthority.getLoop("legacy-loop");
  assert.equal(migrated?.status, "completed");
  assert.equal(migrated?.currentIteration, 2);
  assert.deepEqual(migrated?.actions[0].evidenceRequired, ["legacy evidence"]);
  assert.throws(() => legacyDb.prepare(`
    INSERT INTO verification_loop_attempts (
      id,loop_id,iteration,actor_id,run_id,criteria_json,decision,created_at
    ) VALUES (?,?,?,?,?,?,?,?)
  `).run(
    "legacy-attempt-reuse",
    "another-loop",
    1,
    "legacy-actor",
    "legacy-attempt-run",
    "[]",
    "rejected",
    "2026-01-01T00:00:01.000Z"
  ), /UNIQUE constraint failed: verification_loop_attempts\.run_id/);
  legacyDb.close();

  const autoDb = new Database(":memory:");
  const autoAuthority = new SupremeVerificationAuthority(autoDb, {
    secret: "test-secret-auto-loop-engine-32-bytes",
    observer: {
      observe: async () => ({
        sha256: artifactHash,
        byteSize: 100,
        visibleCharacters: 100,
        contentType: "text/plain",
        statusCode: 200,
        observedAt: now(),
        draftSignals: [],
      }),
    },
  });
  const autoRejected = await autoAuthority.submit(rejectedSubmission({
    taskId: "task-auto-loop",
    companyId: "company-auto",
    teamId: "team-auto",
    actorId: "actor-auto",
  }));
  assert.equal(autoRejected.remediationLoop?.status, "action_required");
  assert.equal(autoRejected.remediationLoop?.currentIteration, 1);
  assert.equal(autoRejected.remediationLoop?.maxIterations, 5);
  assert.ok((autoRejected.remediationLoop?.actions.length || 0) >= 4);
  const secondAutoRejected = await autoAuthority.submit(rejectedSubmission({
    taskId: "task-auto-loop",
    companyId: "company-auto",
    teamId: "team-auto",
    actorId: "actor-auto",
  }));
  assert.equal(
    secondAutoRejected.remediationLoop?.loopId,
    autoRejected.remediationLoop?.loopId,
    "a later rejected audit must join the active loop instead of creating a parallel loop"
  );
  assert.equal(autoAuthority.listLoops("company-auto", "team-auto").length, 1);
  autoDb.close();

  const reconciliationDb = new Database(":memory:");
  const reconciliationObserver = {
    observe: async () => ({
      sha256: artifactHash,
      byteSize: 100,
      visibleCharacters: 100,
      contentType: "text/plain",
      statusCode: 200,
      observedAt: now(),
      draftSignals: [],
    }),
  };
  const manualAuthority = new SupremeVerificationAuthority(reconciliationDb, {
    secret: "test-secret-reconciliation-32-bytes",
    autoStartRemediation: false,
    observer: reconciliationObserver,
  });
  const missedRejected = await manualAuthority.submit(rejectedSubmission({
    taskId: "task-reconciliation",
    companyId: "company-reconciliation",
    teamId: "team-reconciliation",
    actorId: "actor-reconciliation",
  }));
  assert.equal(missedRejected.remediationLoop, undefined);
  assert.equal(manualAuthority.listLoops("company-reconciliation", "team-reconciliation").length, 0);
  const restartedAuthority = new SupremeVerificationAuthority(reconciliationDb, {
    secret: "test-secret-reconciliation-32-bytes",
    observer: reconciliationObserver,
  });
  const reconciledLoops = restartedAuthority.listLoops(
    "company-reconciliation",
    "team-reconciliation"
  );
  assert.equal(reconciledLoops.length, 1);
  assert.equal(reconciledLoops[0].originalRunId, missedRejected.runId);
  assert.equal(reconciledLoops[0].status, "action_required");
  reconciliationDb.close();

  console.log("verification-loop: remediation start/attempt/continue/complete/exhausted/reject assertions passed");
  console.log("verified scenarios: automatic reject-to-loop/restart reconciliation, 2/6 deterministic actions, bindings, chronology, SHA-256 evidence links, global run uniqueness, receipt boundary, oversight, legacy migration");
}

await main();
