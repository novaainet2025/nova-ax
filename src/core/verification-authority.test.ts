import test, { describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import {
  COMPANY_SCOPE_TEAM_ID,
  INFRA_BACKOFF_MAX_MS,
  isInfrastructureFailure,
  NCO_DIRECTIVE_PRIORITY,
  VERIFICATION_DIRECTIVE_MAX_ATTEMPTS,
  VERIFICATION_DIRECTIVE_ABSOLUTE_MAX_ATTEMPTS,
  SupremeVerificationAuthority,
  resolveDirectiveExecutor,
  CAPACITY_DEFER_WINDOW_MS,
  ArtifactObserver,
  ArtifactObservation,
  VerificationSubmission,
} from "./verification-authority.js";
import {
  UI_AUDIT_APPROVAL_TEAM_ID,
  UI_INSPECTION_ORGANIZATION_ID,
} from "./organization-directory.js";

class MockObserver implements ArtifactObserver {
  public mockObservation: ArtifactObservation | null = null;
  public shouldThrow: Error | null = null;

  async observe(uri: string): Promise<ArtifactObservation> {
    if (this.shouldThrow) throw this.shouldThrow;
    if (!this.mockObservation) throw new Error("mock observation not set");
    return this.mockObservation;
  }
}

describe("SupremeVerificationAuthority", () => {
  let db: Database.Database;
  let authority: SupremeVerificationAuthority;
  let observer: MockObserver;

  beforeEach(() => {
    db = new Database(":memory:");
    observer = new MockObserver();
    authority = new SupremeVerificationAuthority(db, {
      secret: "super-secret-key-1234567890",
      observer,
    });
  });

  afterEach(() => {
    db.close();
  });

  const validObservation: ArtifactObservation = {
    sha256: "a".repeat(64),
    byteSize: 1000,
    visibleCharacters: 1000,
    contentType: "text/plain",
    statusCode: 200,
    observedAt: new Date().toISOString(),
    draftSignals: [],
  };

  const createBaseSubmission = (): VerificationSubmission => ({
    taskId: "task-1",
    companyId: "comp-1",
    teamId: "team-1",
    actorId: "actor-1",
    taskType: "software",
    artifact: {
      uri: "file:///test/file.ts",
      expectedSha256: validObservation.sha256,
      status: "final",
    },
    integrityAttestation: {
      observedSha256: validObservation.sha256,
      provenance: {
        kind: "ci",
        producer: "ci-system",
        machineProduced: true,
        observedAt: new Date().toISOString(),
        evidenceHash: "b".repeat(64),
      },
    },
    measurements: [{
      name: "coverage",
      unit: "percent",
      baseline: 80,
      current: 90,
      target: 85,
      direction: "higher_is_better",
      sampleSize: 1,
      provenance: {
        kind: "monitor",
        producer: "metrics-system",
        machineProduced: true,
        observedAt: new Date().toISOString(),
        evidenceHash: "c".repeat(64),
      }
    }],
    testRuns: [{
      name: "unit-tests",
      exitCode: 0,
      durationMs: 100,
      commandHash: "d".repeat(64),
      outputHash: "e".repeat(64),
      provenance: {
        kind: "ci",
        producer: "ci-system",
        machineProduced: true,
        observedAt: new Date().toISOString(),
        evidenceHash: "f".repeat(64),
      }
    }],
    optimization: {
      regressionGuardPassed: true,
      evidenceHash: "6".repeat(64),
      provenance: {
        kind: "ci",
        producer: "ci-system",
        machineProduced: true,
        observedAt: new Date().toISOString(),
        evidenceHash: "6".repeat(64),
      }
    },
    requirements: [{
      id: "req-1",
      satisfied: true,
      evidenceHashes: ["b".repeat(64)],
    }],
    goalAttestation: {
      provenance: {
        kind: "independent_verifier",
        producer: "qa-system",
        machineProduced: true,
        observedAt: new Date().toISOString(),
        evidenceHash: "7".repeat(64),
      }
    },
    uiInspection: {
      required: false,
      reason: "No user interface is present in this software artifact.",
      provenance: {
        kind: "independent_verifier",
        producer: "ui-presence-classifier",
        machineProduced: true,
        observedAt: new Date().toISOString(),
        evidenceHash: "8".repeat(64),
      },
    },
  });

  test("1. 자기보고 95점만 있는 경우 거부", async () => {
    const sub = createBaseSubmission();
    sub.selfReportedScore = 95;
    // 고의로 독립 증명을 누락/망가뜨려 자기보고만 남김
    sub.measurements[0].provenance.kind = "self_report";
    observer.mockObservation = validObservation;

    const res = await authority.submit(sub);
    assert.strictEqual(res.status, "rejected");
    assert.ok(res.passedInstitutions < 6);
  });

  test("2. 며칠 된 draft 거부", async () => {
    const sub = createBaseSubmission();
    observer.mockObservation = {
      ...validObservation,
      draftSignals: ["draft-marker"],
      observedAt: new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(),
    };

    const res = await authority.submit(sub);
    assert.strictEqual(res.status, "rejected");
  });

  test("3. 저품질 content 거부", async () => {
    const sub = createBaseSubmission();
    sub.taskType = "blog";
    sub.uiInspection!.required = true;
    sub.uiInspection!.reason = "Published blog content has a browser user interface.";
    sub.artifact.uri = "https://example.com/blog";
    sub.artifact.publishedAt = new Date().toISOString();

    observer.mockObservation = {
      ...validObservation,
      visibleCharacters: 500, // 1200 미만 (저품질 기준)
    };

    const res = await authority.submit(sub);
    assert.strictEqual(res.status, "rejected");

    const inspectionRes = res.results.find(r => r.institution === "inspection");
    assert.ok(inspectionRes?.failures.some(f => f.includes("below the 1200-character quality floor")));
  });

  test("4. 테스트 미실행/exitCode!=0 거부", async () => {
    const sub = createBaseSubmission();
    sub.testRuns[0].exitCode = 1; // exitCode != 0
    observer.mockObservation = validObservation;

    const res = await authority.submit(sub);
    assert.strictEqual(res.status, "rejected");
    const perfRes = res.results.find(r => r.institution === "performance");
    assert.ok(perfRes?.failures.some(f => f.includes("exitCode 1")));
  });

  test("5. 5/6 통과 거부", async () => {
    const sub = createBaseSubmission();
    // 의도적으로 요구사항 만족을 false로 만들어 5/6 통과 유도
    sub.requirements[0].satisfied = false;
    observer.mockObservation = validObservation;

    const res = await authority.submit(sub);
    assert.strictEqual(res.status, "rejected");
    assert.strictEqual(res.passedInstitutions, 5);
  });

  test("6. 6/6 실제 증거만 승인", async () => {
    const sub = createBaseSubmission();
    observer.mockObservation = validObservation;

    const res = await authority.submit(sub);
    assert.strictEqual(res.status, "approved");
    assert.strictEqual(res.passedInstitutions, 6);
    assert.ok(res.receiptId);
  });

  test("7. receipt task/subject 재사용 거부", async () => {
    const sub = createBaseSubmission();
    observer.mockObservation = validObservation;

    const res = await authority.submit(sub);
    assert.strictEqual(res.status, "approved");
    const receiptId = res.receiptId!;

    // 첫 사용 (성공)
    const consumeRes1 = authority.consumeReceipt({
      receiptId,
      taskId: sub.taskId,
      companyId: sub.companyId,
      teamId: sub.teamId,
      actorId: sub.actorId,
      eventId: "event-1"
    });
    assert.strictEqual(consumeRes1.accepted, true);

    // 재사용 시도 (실패)
    const consumeRes2 = authority.consumeReceipt({
      receiptId,
      taskId: sub.taskId,
      companyId: sub.companyId,
      teamId: sub.teamId,
      actorId: sub.actorId,
      eventId: "event-2" // 다른 이벤트 ID
    });
    assert.strictEqual(consumeRes2.accepted, false);
    assert.strictEqual(consumeRes2.reason, "verification receipt has already been consumed");

    // 다른 subject로 사용 시도 (실패)
    const consumeRes3 = authority.consumeReceipt({
      receiptId,
      taskId: "different-task",
      companyId: sub.companyId,
      teamId: sub.teamId,
      actorId: sub.actorId,
      eventId: "event-3"
    });
    assert.strictEqual(consumeRes3.accepted, false);
    assert.strictEqual(consumeRes3.reason, "verification receipt subject mismatch");
  });

  test("8. 변조 receipt 거부", async () => {
    const consumeRes = authority.consumeReceipt({
      receiptId: "vrcpt_fake123",
      taskId: "task-1",
      companyId: "comp-1",
      teamId: "team-1",
      actorId: "actor-1",
      eventId: "event-99"
    });
    assert.strictEqual(consumeRes.accepted, false);
    assert.strictEqual(consumeRes.reason, "verification receipt not found");
  });

  test("9. (a) & (b) 회사+팀 scope sync 및 누락 audit_required 지시 생성", () => {
    // Sync multiple scopes
    const scopes = [
      { companyId: "c1", teamId: "t1", teamName: "Team 1", active: true },
      {
        companyId: "c2",
        teamId: COMPANY_SCOPE_TEAM_ID,
        teamName: "Company 2 Only",
        active: true,
      }
    ];
    const syncRes = authority.syncScopes(scopes);
    assert.strictEqual(syncRes.synced, 2);
    assert.strictEqual(syncRes.active, 2);

    // Verify directives are created for active scopes (fail-closed since no verified tasks yet)
    const oversight = authority.getOversight();
    const queuedDirectives = (oversight.directives as any[]).filter(d => d.type === "audit_required" && d.status === "queued");
    assert.strictEqual(queuedDirectives.length, 2);
    assert.ok(queuedDirectives.some(d => d.companyId === "c1" && d.teamId === "t1"));
    assert.ok(
      queuedDirectives.some(
        d => d.companyId === "c2" && d.teamId === COMPANY_SCOPE_TEAM_ID
      )
    );

    // A later-created team joins the same mandatory denominator without duplicates.
    const futureSync = authority.syncScopes([
      ...scopes,
      { companyId: "c2", teamId: "t-future", teamName: "Future Team", active: true },
    ]);
    assert.deepStrictEqual(futureSync, { synced: 3, active: 3 });
    const futureOversight = authority.getOversight() as any;
    assert.strictEqual(futureOversight.totals.activeScopes, 3);
    assert.strictEqual(
      futureOversight.directives.filter(
        (directive: any) =>
          directive.type === "audit_required"
          && ["queued", "dispatched"].includes(directive.status)
      ).length,
      3
    );

    // Deactivate c1:t1
    const scopesUpdate = [
      { companyId: "c1", teamId: "t1", teamName: "Team 1", active: false },
      {
        companyId: "c2",
        teamId: COMPANY_SCOPE_TEAM_ID,
        teamName: "Company 2 Only",
        active: true,
      }
    ];
    authority.syncScopes(scopesUpdate);

    // Verify directive is cancelled for c1:t1
    const oversight2 = authority.getOversight();
    const cancelled = (oversight2.directives as any[]).find(d => d.companyId === "c1" && d.teamId === "t1");
    assert.strictEqual(cancelled.status, "cancelled");
  });

  test("10. 감사 지시는 실제 NCO task 응답만 dispatched 처리하고 실패는 백오프한다", async () => {
    authority.syncScopes([{
      companyId: "dispatch-company",
      teamId: COMPANY_SCOPE_TEAM_ID,
      teamName: "Dispatch Company",
      active: true,
    }]);
    const failed = await authority.dispatchDirectives({
      async createTask() {
        throw new Error("NCO unavailable");
      },
    }, { projectDir: "/workspace", limit: 1 });
    assert.deepStrictEqual(
      { selected: failed.selected, dispatched: failed.dispatched, errors: failed.errors },
      { selected: 1, dispatched: 0, errors: 1 }
    );
    let directive = (authority.getOversight() as any).directives[0];
    assert.strictEqual(directive.status, "queued");
    assert.strictEqual(directive.attemptCount, 1);
    assert.ok(directive.nextAttemptAt);
    assert.match(directive.lastError, /NCO unavailable/);

    db.prepare(
      "UPDATE verification_directives SET next_attempt_at=NULL WHERE id=?"
    ).run(directive.id);
    const calls: any[] = [];
    const delivered = await authority.dispatchDirectives({
      async createTask(prompt, agent, priority, metadata) {
        calls.push({ prompt, agent, priority, metadata });
        return { taskId: "nco-audit-task-1" };
      },
    }, { projectDir: "/workspace", limit: 1 });
    assert.deepStrictEqual(
      { selected: delivered.selected, dispatched: delivered.dispatched, errors: delivered.errors },
      { selected: 1, dispatched: 1, errors: 0 }
    );
    directive = (authority.getOversight() as any).directives[0];
    assert.strictEqual(directive.status, "dispatched");
    assert.strictEqual(directive.taskId, "nco-audit-task-1");
    assert.strictEqual(calls[0].metadata.projectDir, "/workspace");
    assert.strictEqual(calls[0].metadata.organizationId, "dispatch-company");
    assert.strictEqual(calls[0].metadata.teamId, undefined);
    assert.strictEqual(calls[0].priority, 10);
    assert.match(calls[0].prompt, /6\/6/);
    // Scope audit (no subjectTaskId): canonical activity binding contract.
    assert.match(calls[0].prompt, /POST \/api\/activity/);
    assert.match(calls[0].prompt, /action을 정확히 task_complete/);
    assert.match(
      calls[0].prompt,
      /taskId\/companyId\/teamId\/receiptId/
    );
    assert.match(calls[0].prompt, /영수증 actorId와 동일한 agentId/);
    assert.match(calls[0].prompt, /고유 id와 description/);
    assert.match(calls[0].prompt, /activity 응답의 id를 보고한다/);
    assert.doesNotMatch(calls[0].prompt, /POST \/api\/tasks\/.+\/verification/);
  });

  test("11. (d) 반려→자동 루프→새 6/6 승인→영수증 소비 완료 흐름", async () => {
    const sub = createBaseSubmission();
    sub.taskId = "remediation-task";
    // 1. 초기 제출 실패 (저품질)
    sub.taskType = "blog";
    sub.uiInspection!.required = true;
    sub.uiInspection!.reason = "Published remediation content has a browser user interface.";
    sub.artifact.uri = "https://example.com/remediation-task";
    sub.artifact.publishedAt = new Date().toISOString();
    observer.mockObservation = { ...validObservation, visibleCharacters: 500 };

    const failRes = await authority.submit(sub);
    assert.strictEqual(failRes.status, "rejected");
    assert.ok(failRes.remediationLoop, "Auto remediation loop should be created");

    const loopId = failRes.remediationLoop.loopId;
    assert.strictEqual(failRes.remediationLoop.status, "action_required");

    // 2. 새 6/6 승인
    observer.mockObservation = { ...validObservation, visibleCharacters: 1500 };
    const successRes = await authority.submit(sub);
    assert.strictEqual(successRes.status, "approved");
    assert.strictEqual(successRes.passedInstitutions, 6);
    const blockedBeforeLoop = authority.consumeReceipt({
      receiptId: successRes.receiptId!,
      taskId: sub.taskId,
      companyId: sub.companyId,
      teamId: sub.teamId,
      actorId: sub.actorId,
      eventId: "loop-not-resolved-event",
    });
    assert.strictEqual(blockedBeforeLoop.accepted, false);
    assert.match(blockedBeforeLoop.reason || "", /active remediation loop/);

    // 3. submit attempt for resolution
    // To resolve, we need to pass the new runId and criteria matching pending actions
    const pendingActions = authority.getLoop(loopId)!.actions.filter(a => a.status === "pending");
    const attemptInput = {
      actorId: sub.actorId,
      runId: successRes.runId,
      criteria: pendingActions.map(action => {
        const result = successRes.results.find(item => item.institution === action.institution);
        assert.ok(result?.evidenceRefs[0]);
        return {
          actionId: action.id,
          evidenceHashes: [result.evidenceRefs[0]],
        };
      })
    };

    const loopState = authority.submitAttempt(loopId, attemptInput);
    assert.strictEqual(loopState.status, "completed");

    // 4. UI 검사 회사의 독립 승인 영수증과 함께 원자적으로 소비 완료
    const uiApproval = createBaseSubmission();
    uiApproval.taskId = sub.taskId;
    uiApproval.companyId = UI_INSPECTION_ORGANIZATION_ID;
    uiApproval.teamId = UI_AUDIT_APPROVAL_TEAM_ID;
    uiApproval.actorId = "independent-remediation-ui-auditor";
    uiApproval.uiInspection!.required = true;
    uiApproval.uiInspection!.reason = "Browser remediation evidence confirms the UI.";
    uiApproval.uiInspection!.workEvidenceDigest = successRes.evidenceDigest;
    uiApproval.testRuns[0].name = "playwright-browser-remediation-e2e";
    uiApproval.requirements[0].id = "ui_remediation_e2e_gate";
    const uiApprovalDecision = await authority.submit(uiApproval);
    assert.strictEqual(uiApprovalDecision.status, "approved");

    const consumeRes = authority.consumeCompletionReceipts({
      receiptId: successRes.receiptId!,
      taskId: sub.taskId,
      companyId: sub.companyId,
      teamId: sub.teamId,
      actorId: sub.actorId,
      eventId: "loop-resolved-event-1",
      uiInspectionReceiptId: uiApprovalDecision.receiptId,
    });
    assert.strictEqual(consumeRes.accepted, true);
  });

  test("12. 기존 directive DB를 재시작하면 retry/backoff schema가 자동 이관된다", async () => {
    db.exec(`
      DROP TABLE verification_directives;
      CREATE TABLE verification_directives (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        team_id TEXT NOT NULL,
        loop_id TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('audit_required','remediation')),
        status TEXT NOT NULL CHECK(status IN ('queued','dispatched','completed','cancelled')),
        work_report_id TEXT NOT NULL UNIQUE,
        task_id TEXT,
        dispatched_at TEXT,
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO verification_directives (
        id,company_id,team_id,loop_id,type,status,work_report_id,created_at,updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?)
    `).run(
      "legacy-directive", "legacy-company", COMPANY_SCOPE_TEAM_ID, "",
      "audit_required", "queued", "verification-audit:legacy-company:company-scope",
      now, now
    );

    authority = new SupremeVerificationAuthority(db, {
      secret: "super-secret-key-1234567890",
      observer,
    });
    const columns = new Set(
      (db.prepare("PRAGMA table_info(verification_directives)").all() as Array<{ name: string }>)
        .map(column => column.name)
    );
    assert.ok(columns.has("attempt_count"));
    assert.ok(columns.has("next_attempt_at"));

    const outcome = await authority.dispatchDirectives({
      async createTask() {
        return {};
      },
    }, { limit: 1 });
    assert.deepStrictEqual(
      { selected: outcome.selected, dispatched: outcome.dispatched, errors: outcome.errors },
      { selected: 1, dispatched: 0, errors: 1 }
    );
    const directive = (authority.getOversight() as any).directives.find(
      (item: any) => item.id === "legacy-directive"
    );
    assert.strictEqual(directive.status, "queued");
    assert.strictEqual(directive.attemptCount, 1);
    assert.ok(directive.nextAttemptAt);
  });

  test("13. 미래 회사·팀은 registry 동기화 전 영수증 소비가 차단된다", async () => {
    authority = new SupremeVerificationAuthority(db, {
      secret: "super-secret-key-1234567890",
      observer,
      requireActiveScope: true,
    });
    const submission = createBaseSubmission();
    submission.companyId = "future-company";
    submission.teamId = "future-team";
    submission.taskId = "future-task";
    observer.mockObservation = validObservation;
    const approved = await authority.submit(submission);
    assert.strictEqual(approved.status, "approved");

    const beforeSync = authority.consumeReceipt({
      receiptId: approved.receiptId!,
      taskId: submission.taskId,
      companyId: submission.companyId,
      teamId: submission.teamId,
      actorId: submission.actorId,
      eventId: "future-before-sync",
    });
    assert.strictEqual(beforeSync.accepted, false);
    assert.match(beforeSync.reason || "", /scope is not active/);

    authority.syncScopes([{
      companyId: submission.companyId,
      teamId: submission.teamId,
      teamName: "Future Team",
      active: true,
    }]);
    const afterSync = authority.consumeReceipt({
      receiptId: approved.receiptId!,
      taskId: submission.taskId,
      companyId: submission.companyId,
      teamId: submission.teamId,
      actorId: submission.actorId,
      eventId: "future-after-sync",
    });
    assert.strictEqual(afterSync.accepted, true);
  });

  test("14. 재시작은 기존 활성 loop의 누락 directive를 역보정하고 발행 상태를 보존한다", async () => {
    const submission = createBaseSubmission();
    submission.taskId = "legacy-active-loop-task";
    submission.taskType = "blog";
    submission.uiInspection!.required = true;
    submission.uiInspection!.reason = "Published content has a browser user interface.";
    submission.artifact.uri = "https://example.com/legacy-active-loop-task";
    submission.artifact.publishedAt = new Date().toISOString();
    observer.mockObservation = { ...validObservation, visibleCharacters: 500 };
    const rejected = await authority.submit(submission);
    assert.strictEqual(rejected.status, "rejected");
    assert.ok(rejected.remediationLoop?.loopId);

    db.prepare("DELETE FROM verification_directives WHERE type='remediation'").run();
    authority = new SupremeVerificationAuthority(db, {
      secret: "super-secret-key-1234567890",
      observer,
    });
    let remediationDirectives = (authority.getOversight() as any).directives.filter(
      (directive: any) => directive.type === "remediation"
    );
    assert.strictEqual(remediationDirectives.length, 1);
    assert.strictEqual(remediationDirectives[0].status, "queued");
    assert.strictEqual(remediationDirectives[0].loopId, rejected.remediationLoop!.loopId);

    db.prepare(`
      UPDATE verification_directives
      SET status='dispatched', task_id='existing-nco-task', dispatched_at=?,
        attempt_count=1, updated_at=?
      WHERE id=?
    `).run(new Date().toISOString(), new Date().toISOString(), remediationDirectives[0].id);
    authority = new SupremeVerificationAuthority(db, {
      secret: "super-secret-key-1234567890",
      observer,
    });
    remediationDirectives = (authority.getOversight() as any).directives.filter(
      (directive: any) => directive.type === "remediation"
    );
    assert.strictEqual(remediationDirectives.length, 1);
    assert.strictEqual(remediationDirectives[0].status, "dispatched");
    assert.strictEqual(remediationDirectives[0].taskId, "existing-nco-task");
    assert.strictEqual(remediationDirectives[0].attemptCount, 1);
  });


  test("15. getPolicies는 최고 권위 정책(topPriority)을 반환한다", () => {
    const policies = authority.getPolicies();
    assert.deepStrictEqual(policies.topPriority, {
      rank: 1,
      absolute: true,
      mission: "전 조직 감사 준수는 절대 최우선 규정이다. 모든 현재·미래 활성 회사와 팀의 모든 작업 보고를 수신하고 의무 감사하여 6/6 통과시킨다.",
      allActiveCompanyAndTeamWorkReportsRequired: true,
      auditMandatory: true,
      sixOfSixPassIsPrimaryGoal: true,
      noCompletionOrScoreBeforePass: true,
      uiWorkRequiresUiInspectionCompanyPass: true,
      uiCompanyName: "UI회사",
      ncoPriority: NCO_DIRECTIVE_PRIORITY,
    });
    const completion = policies.completion as {
      uiCompanyName: string;
      uiCompanyRequiredTeams: Array<{ id: string; name: string }>;
    };
    assert.strictEqual(completion.uiCompanyName, "UI회사");
    assert.strictEqual(completion.uiCompanyRequiredTeams.length, 9);
    const directiveDelivery = policies.directiveDelivery as {
      ncoPriority: number;
      directiveOrder: string[];
    };
    assert.strictEqual(directiveDelivery.ncoPriority, NCO_DIRECTIVE_PRIORITY);
    assert.deepStrictEqual(directiveDelivery.directiveOrder, ["remediation", "audit_required"]);
  });

  test("16. remediation은 audit_required보다 먼저 dispatch되고 둘 모두 priority=10", async () => {
    authority.syncScopes([
      {
        companyId: "order-company",
        teamId: "order-team",
        teamName: "Order Team",
        active: true,
      },
    ]);
    const submission = createBaseSubmission();
    submission.companyId = "order-company";
    submission.teamId = "order-team";
    submission.taskId = "order-remediation-task";
    submission.taskType = "blog";
    submission.uiInspection!.required = true;
    submission.uiInspection!.reason = "Published content has a browser user interface.";
    submission.artifact.uri = "https://example.com/order-remediation-task";
    submission.artifact.publishedAt = new Date().toISOString();
    observer.mockObservation = { ...validObservation, visibleCharacters: 500 };

    const rejected = await authority.submit(submission);
    assert.strictEqual(rejected.status, "rejected");
    assert.ok(rejected.remediationLoop?.loopId);

    const queued = (authority.getOversight() as any).directives.filter(
      (directive: any) => directive.status === "queued"
    );
    assert.ok(queued.some((directive: any) => directive.type === "remediation"));
    assert.ok(queued.some((directive: any) => directive.type === "audit_required"));

    const calls: Array<{ type: string; priority: number; prompt: string }> = [];
    const outcome = await authority.dispatchDirectives({
      async createTask(prompt, agent, priority, metadata) {
        const directive = (authority.getOversight() as any).directives.find(
          (item: any) => item.id === (metadata as any)?.verificationDirectiveId
        );
        calls.push({
          type: directive?.type || "unknown",
          priority: priority ?? -1,
          prompt,
        });
        return { taskId: `nco-task-${calls.length}` };
      },
    }, { projectDir: "/workspace", limit: 2 });
    assert.strictEqual(outcome.selected, 2);
    assert.strictEqual(outcome.dispatched, 2);
    assert.strictEqual(calls.length, 2);
    assert.strictEqual(calls[0].type, "remediation");
    assert.strictEqual(calls[1].type, "audit_required");
    assert.strictEqual(calls[0].priority, NCO_DIRECTIVE_PRIORITY);
    assert.strictEqual(calls[1].priority, NCO_DIRECTIVE_PRIORITY);
    assert.match(calls[0].prompt, /최우선 목표/);
    assert.match(calls[1].prompt, /최우선 목표/);
  });

  test("17. UI 분류 누락과 관측된 UI의 false 분류는 6/6 승인을 차단한다", async () => {
    observer.mockObservation = validObservation;
    const missing = createBaseSubmission();
    delete missing.uiInspection;
    const missingDecision = await authority.submit(missing);
    assert.strictEqual(missingDecision.status, "rejected");
    assert.match(
      missingDecision.results.find(result => result.institution === "validation")
        ?.failures.join(" ") || "",
      /mandatory UI inspection classification/
    );

    const falseUi = createBaseSubmission();
    falseUi.taskId = "false-ui-classification";
    falseUi.taskType = "blog";
    falseUi.artifact.uri = "https://example.com/false-ui";
    falseUi.artifact.publishedAt = new Date().toISOString();
    observer.mockObservation = {
      ...validObservation,
      contentType: "text/html",
      visibleCharacters: 1500,
    };
    const falseUiDecision = await authority.submit(falseUi);
    assert.strictEqual(falseUiDecision.status, "rejected");
    assert.match(
      falseUiDecision.results.find(result => result.institution === "validation")
        ?.failures.join(" ") || "",
      /cannot be classified as non-UI/
    );
  });

  test("18. UI 작업은 일반+UI 독립 승인 영수증을 원자적으로 소비한다", async () => {
    observer.mockObservation = validObservation;
    const work = createBaseSubmission();
    work.taskId = "ui-atomic-task";
    work.actorId = "work-actor";
    work.uiInspection!.required = true;
    work.uiInspection!.reason = "The software exposes an interactive user interface.";
    const workDecision = await authority.submit(work);
    assert.strictEqual(workDecision.status, "approved");

    const missingUi = authority.consumeReceipt({
      receiptId: workDecision.receiptId!,
      taskId: work.taskId,
      companyId: work.companyId,
      teamId: work.teamId,
      actorId: work.actorId,
      eventId: "ui-atomic-missing",
    });
    assert.strictEqual(missingUi.accepted, false);
    assert.match(missingUi.reason || "", /requires an independent UI inspection receipt/);
    assert.strictEqual(
      (db.prepare(`
        SELECT COUNT(*) count FROM verification_receipt_consumptions WHERE receipt_id=?
      `).get(workDecision.receiptId!) as any).count,
      0,
      "primary receipt must remain unused when the UI receipt is missing"
    );

    const wrongScope = createBaseSubmission();
    wrongScope.taskId = work.taskId;
    wrongScope.companyId = "not-ui-company";
    wrongScope.teamId = "not-ui-team";
    wrongScope.actorId = "wrong-scope-auditor";
    wrongScope.uiInspection!.required = true;
    wrongScope.uiInspection!.reason = "A user interface was independently observed.";
    const wrongScopeDecision = await authority.submit(wrongScope);
    assert.strictEqual(wrongScopeDecision.status, "approved");
    const wrongScopeBundle = authority.consumeCompletionReceipts({
      receiptId: workDecision.receiptId!,
      taskId: work.taskId,
      companyId: work.companyId,
      teamId: work.teamId,
      actorId: work.actorId,
      eventId: "ui-atomic-wrong-scope",
      uiInspectionReceiptId: wrongScopeDecision.receiptId!,
    });
    assert.strictEqual(wrongScopeBundle.accepted, false);
    assert.match(wrongScopeBundle.reason || "", /UI independent audit approval team/);
    assert.strictEqual(
      (db.prepare(`
        SELECT COUNT(*) count FROM verification_receipt_consumptions
        WHERE receipt_id IN (?,?)
      `).get(workDecision.receiptId!, wrongScopeDecision.receiptId!) as any).count,
      0,
      "neither receipt may be consumed when UI scope validation fails"
    );

    const wrongDigestApproval = createBaseSubmission();
    wrongDigestApproval.taskId = work.taskId;
    wrongDigestApproval.companyId = UI_INSPECTION_ORGANIZATION_ID;
    wrongDigestApproval.teamId = UI_AUDIT_APPROVAL_TEAM_ID;
    wrongDigestApproval.actorId = "wrong-digest-ui-auditor";
    wrongDigestApproval.uiInspection!.required = true;
    wrongDigestApproval.uiInspection!.reason = "Browser evidence was collected for a different work bundle.";
    wrongDigestApproval.uiInspection!.workEvidenceDigest = "9".repeat(64);
    wrongDigestApproval.testRuns[0].name = "playwright-browser-visual-e2e";
    wrongDigestApproval.requirements[0].id = "ui_browser_e2e_gate";
    const wrongDigestDecision = await authority.submit(wrongDigestApproval);
    assert.strictEqual(wrongDigestDecision.status, "approved");
    const wrongDigestBundle = authority.consumeCompletionReceipts({
      receiptId: workDecision.receiptId!,
      taskId: work.taskId,
      companyId: work.companyId,
      teamId: work.teamId,
      actorId: work.actorId,
      eventId: "ui-atomic-wrong-digest",
      uiInspectionReceiptId: wrongDigestDecision.receiptId!,
    });
    assert.strictEqual(wrongDigestBundle.accepted, false);
    assert.match(wrongDigestBundle.reason || "", /work evidence digest/);
    assert.strictEqual(
      (db.prepare(`
        SELECT COUNT(*) count FROM verification_receipt_consumptions
        WHERE receipt_id IN (?,?)
      `).get(workDecision.receiptId!, wrongDigestDecision.receiptId!) as any).count,
      0,
      "digest mismatch must leave both receipts unused"
    );

    const uiApproval = createBaseSubmission();
    uiApproval.taskId = work.taskId;
    uiApproval.companyId = UI_INSPECTION_ORGANIZATION_ID;
    uiApproval.teamId = UI_AUDIT_APPROVAL_TEAM_ID;
    uiApproval.actorId = "independent-ui-auditor";
    uiApproval.uiInspection!.required = true;
    uiApproval.uiInspection!.reason = "Browser E2E and visual evidence confirm the UI.";
    uiApproval.uiInspection!.workEvidenceDigest = workDecision.evidenceDigest;
    uiApproval.testRuns[0].name = "playwright-browser-visual-e2e";
    uiApproval.requirements[0].id = "ui_browser_e2e_gate";
    const uiDecision = await authority.submit(uiApproval);
    assert.strictEqual(uiDecision.status, "approved");

    const accepted = authority.consumeCompletionReceipts({
      receiptId: workDecision.receiptId!,
      taskId: work.taskId,
      companyId: work.companyId,
      teamId: work.teamId,
      actorId: work.actorId,
      eventId: "ui-atomic-success",
      uiInspectionReceiptId: uiDecision.receiptId!,
    });
    assert.deepStrictEqual(
      {
        accepted: accepted.accepted,
        uiInspectionRequired: accepted.uiInspectionRequired,
        uiInspectionRunId: accepted.uiInspectionRunId,
      },
      {
        accepted: true,
        uiInspectionRequired: true,
        uiInspectionRunId: uiDecision.runId,
      }
    );
    assert.strictEqual(
      (db.prepare(`
        SELECT COUNT(*) count FROM verification_receipt_consumptions
        WHERE receipt_id IN (?,?)
      `).get(workDecision.receiptId!, uiDecision.receiptId!) as any).count,
      2
    );

    const replay = authority.consumeCompletionReceipts({
      receiptId: workDecision.receiptId!,
      taskId: work.taskId,
      companyId: work.companyId,
      teamId: work.teamId,
      actorId: work.actorId,
      eventId: "ui-atomic-replay",
      uiInspectionReceiptId: uiDecision.receiptId!,
    });
    assert.strictEqual(replay.accepted, false);
    assert.match(replay.reason || "", /already been consumed/);
  });

  test("19. UI 승인 영수증은 원 작업자와 다른 독립 actor가 발급해야 한다", async () => {
    observer.mockObservation = validObservation;
    const work = createBaseSubmission();
    work.taskId = "ui-independent-actor-task";
    work.actorId = "shared-actor";
    work.uiInspection!.required = true;
    work.uiInspection!.reason = "The artifact contains a user interface.";
    const workDecision = await authority.submit(work);

    const selfApproval = createBaseSubmission();
    selfApproval.taskId = work.taskId;
    selfApproval.companyId = UI_INSPECTION_ORGANIZATION_ID;
    selfApproval.teamId = UI_AUDIT_APPROVAL_TEAM_ID;
    selfApproval.actorId = work.actorId;
    selfApproval.uiInspection!.required = true;
    selfApproval.uiInspection!.reason = "Browser UI evidence was collected.";
    selfApproval.uiInspection!.workEvidenceDigest = workDecision.evidenceDigest;
    selfApproval.testRuns[0].name = "playwright-browser-e2e";
    selfApproval.requirements[0].id = "ui_e2e_gate";
    const selfDecision = await authority.submit(selfApproval);
    assert.strictEqual(selfDecision.status, "approved");

    const rejected = authority.consumeCompletionReceipts({
      receiptId: workDecision.receiptId!,
      taskId: work.taskId,
      companyId: work.companyId,
      teamId: work.teamId,
      actorId: work.actorId,
      eventId: "ui-self-approval",
      uiInspectionReceiptId: selfDecision.receiptId!,
    });
    assert.strictEqual(rejected.accepted, false);
    assert.match(rejected.reason || "", /independent actor/);
    assert.strictEqual(
      (db.prepare(`
        SELECT COUNT(*) count FROM verification_receipt_consumptions
        WHERE receipt_id IN (?,?)
      `).get(workDecision.receiptId!, selfDecision.receiptId!) as any).count,
      0
    );
  });

  test("20. 반려된 조직 작업은 작업별 priority-10 감사를 중복 없이 큐잉한다", async () => {
    authority.syncScopes([{
      companyId: "audit-company",
      teamId: "audit-team",
      teamName: "Audit Team",
      active: true,
    }]);
    const rejection = {
      taskId: "task-needs-audit",
      companyId: "audit-company",
      teamId: "audit-team",
      actorId: "work-actor",
      eventId: "event-needs-audit",
      reason: "verified completion requires receiptId",
    };
    authority.recordRejectedCompletion(rejection);
    authority.recordRejectedCompletion({
      ...rejection,
      eventId: "event-needs-audit-retry",
    });

    let taskDirectives = (authority.getOversight() as any).directives.filter(
      (directive: any) => directive.subjectTaskId === rejection.taskId
    );
    assert.strictEqual(taskDirectives.length, 1);
    assert.strictEqual(taskDirectives[0].status, "queued");

    db.prepare(`
      UPDATE verification_directives
      SET status='completed'
      WHERE type='audit_required' AND subject_task_id IS NULL
    `).run();
    const calls: any[] = [];
    const dispatched = await authority.dispatchDirectives({
      async createTask(prompt, agent, priority, metadata) {
        calls.push({ prompt, agent, priority, metadata });
        return { taskId: "nco-task-bound-audit" };
      },
    }, { limit: 5, projectDir: "/workspace" });
    assert.strictEqual(dispatched.dispatched, 1);
    assert.strictEqual(calls[0].priority, NCO_DIRECTIVE_PRIORITY);
    assert.strictEqual(calls[0].metadata.subjectTaskId, rejection.taskId);
    assert.strictEqual(calls[0].metadata.auditControlPlane, true);
    assert.strictEqual(calls[0].metadata.scoreEligible, false);
    assert.strictEqual(calls[0].metadata.localNetworkAccess, true);
    assert.match(calls[0].prompt, /감사 대상 원본 작업=task-needs-audit/);
    // Task-specific: retains NCO /verification route; does not use scope activity instruction.
    assert.match(
      calls[0].prompt,
      /POST \/api\/tasks\/task-needs-audit\/verification/
    );
    assert.doesNotMatch(calls[0].prompt, /POST \/api\/activity/);
    assert.doesNotMatch(calls[0].prompt, /action을 정확히 task_complete/);

    taskDirectives = (authority.getOversight() as any).directives.filter(
      (directive: any) => directive.subjectTaskId === rejection.taskId
    );
    assert.strictEqual(taskDirectives[0].status, "dispatched");

    observer.mockObservation = validObservation;
    const submission = createBaseSubmission();
    submission.taskId = rejection.taskId;
    submission.companyId = rejection.companyId;
    submission.teamId = rejection.teamId;
    submission.actorId = rejection.actorId;
    submission.uiInspection!.required = false;
    submission.uiInspection!.reason = "No user interface is present.";
    const approved = await authority.submit(submission);
    assert.strictEqual(approved.status, "approved");
    taskDirectives = (authority.getOversight() as any).directives.filter(
      (directive: any) => directive.subjectTaskId === rejection.taskId
    );
    assert.strictEqual(
      taskDirectives[0].status,
      "dispatched",
      "작업별 감사 지시는 6/6 run만으로 닫히지 않고 영수증 결박까지 유지되어야 한다"
    );
    assert.strictEqual(authority.consumeCompletionReceipts({
      receiptId: approved.receiptId!,
      taskId: rejection.taskId,
      companyId: rejection.companyId,
      teamId: rejection.teamId,
      actorId: rejection.actorId,
      eventId: "event-task-audit-approved",
    }).accepted, true);
    taskDirectives = (authority.getOversight() as any).directives.filter(
      (directive: any) => directive.subjectTaskId === rejection.taskId
    );
    assert.strictEqual(taskDirectives[0].status, "completed");
  });

  test("21. 영수증 없이 반복 종료된 NCO 감사 작업은 재시도 예산 뒤 운영자 주의로 전환한다", async () => {
    authority.syncScopes([{
      companyId: "retry-company",
      teamId: "retry-team",
      teamName: "Retry Team",
      active: true,
    }]);
    await authority.dispatchDirectives({
      async createTask() {
        return { taskId: "nco-ended-without-receipt" };
      },
    }, { limit: 1 });
    db.prepare(`
      UPDATE verification_directives
      SET dispatched_at=datetime('now','-2 minutes'), attempt_count=?
      WHERE task_id='nco-ended-without-receipt'
    `).run(VERIFICATION_DIRECTIVE_MAX_ATTEMPTS);

    const reconciled = await authority.dispatchDirectives({
      async createTask() {
        throw new Error("backoff should prevent immediate redispatch");
      },
      async getTask() {
        return { task: { status: "completed" } };
      },
    }, { limit: 1 });
    assert.strictEqual(reconciled.requeued, 0);
    assert.strictEqual(reconciled.exhausted, 1);
    assert.strictEqual(reconciled.selected, 0);
    const directive = (authority.getOversight() as any).directives.find(
      (item: any) => item.companyId === "retry-company"
    );
    assert.strictEqual(directive.status, "cancelled");
    assert.match(directive.lastError, /retry budget exhausted/);
    assert.match(directive.lastError, /without a consumed 6\/6 receipt/);
    assert.strictEqual(directive.nextAttemptAt, null);

    // 주기적 scope sync가 운영자 주의 지시의 예산을 0으로 되돌려 폭주를 재개하면 안 된다.
    authority.syncScopes([{
      companyId: "retry-company",
      teamId: "retry-team",
      teamName: "Retry Team",
      active: true,
    }]);
    const afterSync = (authority.getOversight() as any).directives.find(
      (item: any) => item.companyId === "retry-company"
    );
    assert.strictEqual(afterSync.status, "cancelled");
    assert.strictEqual(afterSync.attemptCount, VERIFICATION_DIRECTIVE_MAX_ATTEMPTS);
    assert.ok((authority.getOversight() as any).totals.exhaustedDirectives >= 1);
  });

  test("22. NCO 상태 조회 실패는 원 작업 결박을 보존하고 5분 안에 재확인한다", async () => {
    authority.syncScopes([{
      companyId: "infra-retry-company",
      teamId: "infra-retry-team",
      teamName: "Infrastructure Retry Team",
      active: true,
    }]);
    await authority.dispatchDirectives({
      async createTask() {
        return { taskId: "nco-status-fetch-failure" };
      },
    }, { limit: 1 });
    db.prepare(`
      UPDATE verification_directives
      SET dispatched_at=datetime('now','-6 minutes'), attempt_count=20
      WHERE task_id='nco-status-fetch-failure'
    `).run();

    const beforeReconcile = Date.now();
    let createCalls = 0;
    const reconciled = await authority.dispatchDirectives({
      async createTask() {
        createCalls++;
        throw new Error("status lookup failure must not create a duplicate task");
      },
      async getTask() {
        throw new Error("fetch failed");
      },
    }, { limit: 1 });
    assert.strictEqual(reconciled.requeued, 0);
    assert.strictEqual(reconciled.exhausted, 0);
    assert.strictEqual(reconciled.selected, 0);
    assert.strictEqual(createCalls, 0);

    const directive = (authority.getOversight() as any).directives.find(
      (item: any) => item.companyId === "infra-retry-company"
    );
    const retryDelayMs = Date.parse(directive.nextAttemptAt) - beforeReconcile;
    assert.strictEqual(directive.status, "dispatched");
    assert.strictEqual(directive.taskId, "nco-status-fetch-failure");
    assert.match(directive.lastError, /status unavailable: fetch failed/);
    assert.ok(retryDelayMs > 0);
    assert.ok(INFRA_BACKOFF_MAX_MS <= 5 * 60_000);
    assert.ok(
      retryDelayMs <= INFRA_BACKOFF_MAX_MS + 1_000,
      `expected retry within ${INFRA_BACKOFF_MAX_MS}ms, got ${retryDelayMs}ms`
    );
  });

  test("23. scope registry coverage는 누락·초과 범위를 fail-closed로 보고한다", () => {
    authority.syncScopes([
      {
        companyId: "coverage-company",
        teamId: COMPANY_SCOPE_TEAM_ID,
        teamName: "Coverage Company",
        active: true,
      },
      {
        companyId: "coverage-company",
        teamId: "coverage-team",
        teamName: "Coverage Team",
        active: true,
      },
    ]);
    assert.deepStrictEqual(
      authority.getScopeRegistryCoverage([
        { companyId: "coverage-company", teamId: COMPANY_SCOPE_TEAM_ID },
        { companyId: "coverage-company", teamId: "coverage-team" },
      ]),
      {
        complete: true,
        expectedActiveScopes: 2,
        registeredActiveScopes: 2,
        missingScopes: [],
        unexpectedScopes: [],
      }
    );
    const incomplete = authority.getScopeRegistryCoverage([
      { companyId: "coverage-company", teamId: COMPANY_SCOPE_TEAM_ID },
    ]);
    assert.strictEqual(incomplete.complete, false);
    assert.deepStrictEqual(incomplete.unexpectedScopes, [
      "coverage-company:coverage-team",
    ]);
  });

  test("24. cross-task false completion은 subject 전용 audit_required를 재대기한다", async () => {
    // Live bug shape: task A's audit directive was closed when unrelated same-scope
    // task B consumed an approved receipt. Self-heal must reopen A before dispatch.
    const companyId = "heal-company";
    const teamId = "heal-team";
    const victimTaskId = "task_vemA7xUMZZAJPSl8";
    const unrelatedTaskId = "task_1yDQ0bBQFpHJ4yLt";
    authority.syncScopes([{
      companyId,
      teamId,
      teamName: "Heal Team",
      active: true,
    }]);
    authority.recordRejectedCompletion({
      taskId: victimTaskId,
      companyId,
      teamId,
      actorId: "victim-actor",
      eventId: "event-victim-needs-audit",
      reason: "verified completion requires receiptId",
    });
    authority.recordRejectedCompletion({
      taskId: unrelatedTaskId,
      companyId,
      teamId,
      actorId: "unrelated-actor",
      eventId: "event-unrelated-needs-audit",
      reason: "verified completion requires receiptId",
    });

    const victimDirective = (authority.getOversight() as any).directives.find(
      (directive: any) => directive.subjectTaskId === victimTaskId
    );
    assert.ok(victimDirective);
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE verification_directives
      SET status='completed', task_id='stale-nco-task', dispatched_at=?,
        attempt_count=3, next_attempt_at=?, last_error=NULL, updated_at=?
      WHERE id=?
    `).run(now, now, now, victimDirective.id);
    // Keep only the falsely-completed task directive in play for dispatch selection.
    db.prepare(`
      UPDATE verification_directives
      SET status='completed'
      WHERE type='audit_required'
        AND (subject_task_id IS NULL OR subject_task_id=?)
        AND id!=?
    `).run(unrelatedTaskId, victimDirective.id);

    observer.mockObservation = validObservation;
    const unrelated = createBaseSubmission();
    unrelated.taskId = unrelatedTaskId;
    unrelated.companyId = companyId;
    unrelated.teamId = teamId;
    unrelated.actorId = "unrelated-actor";
    unrelated.uiInspection!.required = false;
    unrelated.uiInspection!.reason = "No user interface is present.";
    const unrelatedApproved = await authority.submit(unrelated);
    assert.strictEqual(unrelatedApproved.status, "approved");
    assert.strictEqual(authority.consumeCompletionReceipts({
      receiptId: unrelatedApproved.receiptId!,
      taskId: unrelatedTaskId,
      companyId,
      teamId,
      actorId: unrelated.actorId,
      eventId: "event-unrelated-consumed",
    }).accepted, true);

    const beforeHeal = db.prepare(`
      SELECT status FROM verification_directives WHERE id=?
    `).get(victimDirective.id) as any;
    assert.strictEqual(beforeHeal.status, "completed");

    const calls: any[] = [];
    const outcome = await authority.dispatchDirectives({
      async createTask(prompt, agent, priority, metadata) {
        calls.push({ prompt, agent, priority, metadata });
        return { taskId: `nco-healed-audit-${calls.length}` };
      },
    }, { limit: 5 });
    assert.ok(outcome.requeued >= 1, "false completion must count in requeued");
    assert.ok(
      calls.some(call => call.metadata?.subjectTaskId === victimTaskId),
      "healed directive must be eligible for dispatch"
    );

    const healed = db.prepare(`
      SELECT status, task_id, dispatched_at, attempt_count, next_attempt_at, last_error
      FROM verification_directives WHERE id=?
    `).get(victimDirective.id) as any;
    assert.strictEqual(healed.status, "dispatched");
    assert.ok(healed.task_id);
    assert.ok(healed.dispatched_at);
    assert.strictEqual(healed.next_attempt_at, null);
    // Heal resets attempt_count to 0; successful dispatch then increments to 1.
    assert.strictEqual(healed.attempt_count, 1);
    assert.strictEqual(healed.last_error, null);

    const auditRows = db.prepare(`
      SELECT event_type, details_json FROM verification_audit
      WHERE event_type IN (
        'task_audit_false_completion_requeued',
        'task_audit_false_completion_reconcile'
      )
      ORDER BY created_at, rowid
    `).all() as Array<{ event_type: string; details_json: string }>;
    assert.ok(auditRows.some(row => row.event_type === "task_audit_false_completion_requeued"));
    assert.ok(auditRows.some(row => row.event_type === "task_audit_false_completion_reconcile"));
    const requeuedAudit = auditRows.find(
      row => row.event_type === "task_audit_false_completion_requeued"
    )!;
    assert.match(requeuedAudit.details_json, new RegExp(victimTaskId));
    assert.match(requeuedAudit.details_json, /without a consumed approved receipt/);
  });

  test("25. 정당한 subject 영수증 소비로 완료된 task-specific 지시는 재개하지 않는다", async () => {
    const companyId = "legit-company";
    const teamId = "legit-team";
    const subjectTaskId = "task_legitCompleted01";
    authority.syncScopes([{
      companyId,
      teamId,
      teamName: "Legit Team",
      active: true,
    }]);
    authority.recordRejectedCompletion({
      taskId: subjectTaskId,
      companyId,
      teamId,
      actorId: "legit-actor",
      eventId: "event-legit-needs-audit",
      reason: "verified completion requires receiptId",
    });
    db.prepare(`
      UPDATE verification_directives
      SET status='completed'
      WHERE type='audit_required' AND subject_task_id IS NULL
    `).run();

    observer.mockObservation = validObservation;
    const submission = createBaseSubmission();
    submission.taskId = subjectTaskId;
    submission.companyId = companyId;
    submission.teamId = teamId;
    submission.actorId = "legit-actor";
    submission.uiInspection!.required = false;
    submission.uiInspection!.reason = "No user interface is present.";
    const approved = await authority.submit(submission);
    assert.strictEqual(approved.status, "approved");
    assert.strictEqual(authority.consumeCompletionReceipts({
      receiptId: approved.receiptId!,
      taskId: subjectTaskId,
      companyId,
      teamId,
      actorId: submission.actorId,
      eventId: "event-legit-consumed",
    }).accepted, true);

    const completed = (authority.getOversight() as any).directives.find(
      (directive: any) => directive.subjectTaskId === subjectTaskId
    );
    assert.strictEqual(completed.status, "completed");

    const outcome = await authority.dispatchDirectives({
      async createTask() {
        throw new Error("legitimate completion must not be redispatched");
      },
    }, { limit: 5 });

    const after = (authority.getOversight() as any).directives.find(
      (directive: any) => directive.subjectTaskId === subjectTaskId
    );
    assert.strictEqual(after.status, "completed");
    assert.strictEqual(outcome.selected, 0);
    assert.strictEqual(outcome.requeued, 0);
    assert.strictEqual(
      (db.prepare(`
        SELECT COUNT(*) count FROM verification_audit
        WHERE event_type='task_audit_false_completion_requeued'
          AND task_id=?
      `).get(subjectTaskId) as any).count,
      0
    );
  });

  test("26. 업그레이드 전 예산 초과 queued 지시는 새 NCO 작업 없이 정지한다", async () => {
    authority.syncScopes([{
      companyId: "legacy-flood-company",
      teamId: "legacy-flood-team",
      teamName: "Legacy Flood Team",
      active: true,
    }]);
    db.prepare(`
      UPDATE verification_directives
      SET attempt_count=?, last_error='NCO audit task ended as failed'
      WHERE company_id='legacy-flood-company' AND team_id='legacy-flood-team'
    `).run(VERIFICATION_DIRECTIVE_MAX_ATTEMPTS + 7);

    let createCalls = 0;
    const outcome = await authority.dispatchDirectives({
      async createTask() {
        createCalls++;
        return { taskId: "must-not-exist" };
      },
    }, { limit: 5 });

    assert.strictEqual(createCalls, 0);
    assert.strictEqual(outcome.dispatched, 0);
    assert.strictEqual(outcome.exhausted, 1);
    const directive = (authority.getOversight() as any).directives.find(
      (item: any) => item.companyId === "legacy-flood-company"
    );
    assert.strictEqual(directive.status, "cancelled");
    assert.match(directive.lastError, /retry budget exhausted after 12 attempts/);
  });

  test("27. 감사 작업을 다시 감사하는 레거시 중첩 지시는 실행 없이 제거한다", async () => {
    authority.syncScopes([{
      companyId: "nested-company",
      teamId: "nested-team",
      teamName: "Nested Audit Team",
      active: true,
    }]);
    authority.recordRejectedCompletion({
      taskId: "legacy-audit-worker",
      companyId: "nested-company",
      teamId: "nested-team",
      actorId: "legacy-worker",
      eventId: "event-nested-audit",
      reason: "verified completion requires receiptId",
    });
    db.prepare(`
      UPDATE verification_directives
      SET status='completed'
      WHERE type='audit_required' AND subject_task_id IS NULL
    `).run();

    let createCalls = 0;
    const outcome = await authority.dispatchDirectives({
      async createTask() {
        createCalls++;
        return { taskId: "must-not-be-created" };
      },
      async getTask() {
        return {
          task: {
            status: "reviewing",
            metadata_json: JSON.stringify({
              workReportId: "completion_audit_task_business-subject",
            }),
          },
        };
      },
    }, { limit: 5 });

    assert.strictEqual(createCalls, 0);
    assert.strictEqual(outcome.pruned, 1);
    const nested = (authority.getOversight() as any).directives.find(
      (item: any) => item.subjectTaskId === "legacy-audit-worker"
    );
    assert.strictEqual(nested.status, "cancelled");
    assert.match(nested.lastError, /invalid nested audit-control subject/);
  });

  test("28. NCO background queue 429/503은 예산을 소진하는 감사 실패가 아니다", async () => {
    assert.strictEqual(isInfrastructureFailure("NCO POST /api/task → 429"), true);
    assert.strictEqual(isInfrastructureFailure("NCO POST /api/task → 503"), true);
    assert.strictEqual(isInfrastructureFailure("background_queue_backpressure"), true);
    assert.strictEqual(isInfrastructureFailure("NCO_BACKGROUND_QUEUE_HIGH_WATER"), true);

    authority.syncScopes([{
      companyId: "backpressure-company",
      teamId: "backpressure-team",
      teamName: "Backpressure Team",
      active: true,
    }]);
    db.prepare(`
      UPDATE verification_directives
      SET attempt_count=?, next_attempt_at=NULL
      WHERE company_id='backpressure-company' AND team_id='backpressure-team'
    `).run(VERIFICATION_DIRECTIVE_MAX_ATTEMPTS - 1);

    const beforeDispatch = Date.now();
    const outcome = await authority.dispatchDirectives({
      async createTask() {
        throw new Error("NCO POST /api/task → 429");
      },
    }, { limit: 1 });

    assert.strictEqual(outcome.errors, 1);
    assert.strictEqual(outcome.exhausted, 0);
    const directive = (authority.getOversight() as any).directives.find(
      (item: any) => item.companyId === "backpressure-company"
    );
    assert.strictEqual(directive.status, "queued");
    assert.strictEqual(directive.attemptCount, VERIFICATION_DIRECTIVE_MAX_ATTEMPTS);
    assert.match(directive.lastError, /NCO POST \/api\/task → 429/);
    const retryDelayMs = Date.parse(directive.nextAttemptAt) - beforeDispatch;
    assert.ok(retryDelayMs > 0);
    assert.ok(retryDelayMs <= INFRA_BACKOFF_MAX_MS + 1_000);
  });
});

describe("resolveDirectiveExecutor", () => {
  const scopedCalls: Array<readonly string[] | undefined> = [];
  const clientWith = (
    reply: (capabilities: readonly string[]) => { status: number; body?: any },
  ) => ({
    createTask: async () => ({ taskId: "unused" }),
    providerAssignment: async (
      _scopeType: "organization" | "team",
      _scopeId: string,
      options?: { refresh?: boolean; taskCapabilities?: readonly string[] },
    ) => {
      scopedCalls.push(options?.taskCapabilities);
      return reply(options?.taskCapabilities ?? []);
    },
  });

  beforeEach(() => { scopedCalls.length = 0; });

  test("uses the capability-scoped assignment when one exists", async () => {
    const client = clientWith((capabilities) => capabilities.includes("review")
      ? { status: 200, body: { assignment: { status: "assigned", primaryProviderId: "cursor-agent" } } }
      : { status: 200, body: { assignment: { status: "assigned", primaryProviderId: "opencode" } } });
    const resolved = await resolveDirectiveExecutor(client, "team", "team-x", ["review"]);
    assert.strictEqual(resolved.executor, "cursor-agent");
    assert.strictEqual(resolved.saturated, false);
    assert.strictEqual(scopedCalls.length, 1);
  });

  // NCO 는 taskCapability 를 requiredCapabilities 로 합류시켜 후보를 탈락시킨다.
  // review 보유자가 전부 바쁘면 배정이 비는데, 그때 팀 배정을 포기하면 안 된다.
  test("retries without capabilities when the scoped assignment is empty", async () => {
    const client = clientWith((capabilities) => capabilities.length > 0
      ? { status: 200, body: { assignment: { status: "unassigned", primaryProviderId: null } } }
      : { status: 200, body: { assignment: { status: "assigned", primaryProviderId: "opencode" } } });
    const resolved = await resolveDirectiveExecutor(client, "team", "team-x", ["review"]);
    assert.strictEqual(resolved.executor, "opencode");
    assert.deepStrictEqual(scopedCalls, [["review"], []]);
  });

  test("falls back to NCO routing when no assignment exists at all", async () => {
    const client = clientWith(() => (
      { status: 200, body: { assignment: { status: "unassigned", primaryProviderId: null } } }
    ));
    assert.strictEqual(
      (await resolveDirectiveExecutor(client, "team", "team-x", ["review"])).executor,
      undefined,
    );
  });

  test("never queries a scope it cannot address", async () => {
    const client = clientWith(() => (
      { status: 200, body: { assignment: { status: "assigned", primaryProviderId: "opencode" } } }
    ));
    assert.strictEqual(
      (await resolveDirectiveExecutor(client, "team", COMPANY_SCOPE_TEAM_ID, ["review"])).executor,
      undefined,
    );
    assert.strictEqual(scopedCalls.length, 0);
  });

  test("a failing assignment lookup does not block dispatch", async () => {
    const client = {
      createTask: async () => ({ taskId: "unused" }),
      providerAssignment: async () => { throw new Error("NCO unreachable"); },
    };
    assert.strictEqual(
      (await resolveDirectiveExecutor(client, "team", "team-x", ["review"])).executor,
      undefined,
    );
  });
});

describe("capacity backpressure", () => {
  const saturatedAssignment = {
    status: "unassigned",
    primaryProviderId: null,
    candidates: [
      { id: "opencode", eligible: false, reasons: ["capacity_full"] },
      { id: "claude-code", eligible: false, reasons: ["capacity_full"] },
      { id: "hermes", eligible: false, reasons: ["health_unavailable", "circuit_open"] },
    ],
  };
  const deadAssignment = {
    status: "unassigned",
    primaryProviderId: null,
    candidates: [
      { id: "hermes", eligible: false, reasons: ["health_unavailable", "circuit_open"] },
      { id: "agy", eligible: false, reasons: ["not_enabled_by_local_nco"] },
    ],
  };
  const clientFor = (assignment: {
    status?: string;
    primaryProviderId?: string | null;
    candidates?: Array<{ id?: string; eligible?: boolean; reasons?: string[] }>;
  }) => ({
    createTask: async () => ({ taskId: "unused" }),
    providerAssignment: async () => ({ status: 200, body: { assignment } }),
  });

  test("정원 소진은 포화로 보고한다", async () => {
    const resolved = await resolveDirectiveExecutor(
      clientFor(saturatedAssignment), "team", "team-x", ["review"],
    );
    assert.strictEqual(resolved.executor, undefined);
    assert.strictEqual(resolved.saturated, true);
  });

  // 기다려도 안 풀리는 실패를 포화로 오인하면 감사가 창 내내 멈춘다.
  test("서킷 오픈·미등록만 있으면 포화가 아니다", async () => {
    const resolved = await resolveDirectiveExecutor(
      clientFor(deadAssignment), "team", "team-x", ["review"],
    );
    assert.strictEqual(resolved.saturated, false);
  });

  test("배정이 성사되면 포화가 아니다", async () => {
    const resolved = await resolveDirectiveExecutor(
      clientFor({ status: "assigned", primaryProviderId: "codex", candidates: [] }),
      "team", "team-x", ["review"],
    );
    assert.strictEqual(resolved.executor, "codex");
    assert.strictEqual(resolved.saturated, false);
  });

  test("포화 상태의 지시는 NCO 작업을 만들지 않고 물러난다", async () => {
    const db = new Database(":memory:");
    const authority = new SupremeVerificationAuthority(db, { secret: "capacity-secret-1234567890" });
    const created: string[] = [];
    const client = {
      createTask: async (prompt: string) => { created.push(prompt); return { taskId: `task_${created.length}` }; },
      providerAssignment: async () => ({ status: 200, body: { assignment: saturatedAssignment } }),
    };
    authority.syncScopes([{
      companyId: "cap-company", teamId: "cap-team", teamName: "Capacity Team", active: true,
    }]);
    const outcome = await authority.dispatchDirectives(client as any, { limit: 5 });
    assert.strictEqual(created.length, 0, "포화 중에는 NCO 작업을 만들면 안 된다");
    assert.ok(outcome.capacityDeferred >= 1);
    const directive = (authority.getOversight() as any).directives
      .find((item: any) => item.companyId === "cap-company");
    assert.strictEqual(directive.status, "queued");
    // 재시도 예산을 태우면 포화가 지시를 소멸시킨다.
    assert.strictEqual(directive.attemptCount, 0);
    assert.ok(Date.parse(directive.nextAttemptAt) > Date.now());
    db.close();
  });

  test("창을 넘긴 지시는 포화여도 폴백으로 내보낸다", async () => {
    const db = new Database(":memory:");
    const authority = new SupremeVerificationAuthority(db, { secret: "capacity-secret-1234567890" });
    const created: string[] = [];
    const client = {
      createTask: async (prompt: string) => { created.push(prompt); return { taskId: "task_late" }; },
      providerAssignment: async () => ({ status: 200, body: { assignment: saturatedAssignment } }),
    };
    authority.syncScopes([{
      companyId: "late-company", teamId: "late-team", teamName: "Late Team", active: true,
    }]);
    const stale = new Date(Date.now() - CAPACITY_DEFER_WINDOW_MS - 60_000).toISOString();
    db.prepare("UPDATE verification_directives SET created_at=? WHERE company_id=?")
      .run(stale, "late-company");
    const outcome = await authority.dispatchDirectives(client as any, { limit: 5 });
    assert.strictEqual(outcome.capacityDeferred, 0);
    assert.strictEqual(created.length, 1, "창 밖에서는 감사가 정지하면 안 된다");
    db.close();
  });
});

describe("infrastructure retry ceiling", () => {
  test("인프라 실패 면제에도 절대 상한이 있다", async () => {
    const db = new Database(":memory:");
    const authority = new SupremeVerificationAuthority(db, { secret: "infra-ceiling-secret-1234567890" });
    const created: string[] = [];
    const client = {
      // NCO 포화는 인프라 실패로 분류돼 일반 예산(5회)을 면제받는다.
      createTask: async () => { throw new Error("NCO POST /api/task → 503"); },
      providerAssignment: async () => ({ status: 200, body: { assignment: null } }),
    };
    authority.syncScopes([{
      companyId: "infra-company", teamId: "infra-team", teamName: "Infra Team", active: true,
    }]);

    const directiveId = (authority.getOversight() as any).directives
      .find((item: any) => item.companyId === "infra-company").id;

    // 절대 상한 직전까지 밀어 올린다. 디스패치 실패는 attempt_count+1 로 세므로
    // 이번 시도가 천장에 닿지 않으려면 두 칸을 남겨야 한다.
    // last_error 도 함께 심는다. 면제는 "직전 실패가 인프라성일 때" 적용되므로,
    // 비워 두면 일반 예산에 걸려 천장을 시험하지 못한다.
    db.prepare(
      "UPDATE verification_directives SET attempt_count=?, last_error=?, next_attempt_at=NULL WHERE id=?",
    ).run(VERIFICATION_DIRECTIVE_ABSOLUTE_MAX_ATTEMPTS - 2, "NCO POST /api/task → 503", directiveId);
    await authority.dispatchDirectives(client as any, { limit: 5 });
    const beforeCeiling = (authority.getOversight() as any).directives
      .find((item: any) => item.id === directiveId);
    // 아직은 면제가 살아 있어야 한다 — 천장이 너무 일찍 걸리면 인프라 복구를 못 기다린다.
    assert.equal(beforeCeiling.status, "queued");

    db.prepare(
      "UPDATE verification_directives SET attempt_count=?, last_error=?, next_attempt_at=NULL WHERE id=?",
    ).run(VERIFICATION_DIRECTIVE_ABSOLUTE_MAX_ATTEMPTS - 1, "NCO POST /api/task → 503", directiveId);
    const outcome = await authority.dispatchDirectives(client as any, { limit: 5 });
    const atCeiling = (authority.getOversight() as any).directives
      .find((item: any) => item.id === directiveId);
    // 천장에서는 인프라 실패여도 종결한다. 아니면 NCO 가 죽어 있는 동안 영원히 돈다.
    assert.equal(atCeiling.status, "cancelled");
    assert.match(atCeiling.lastError, /retry budget exhausted/);
    assert.ok(outcome.exhausted >= 1);
    assert.equal(created.length, 0);
    db.close();
  });

  test("절대 상한은 일반 예산보다 낮을 수 없다", () => {
    assert.ok(
      VERIFICATION_DIRECTIVE_ABSOLUTE_MAX_ATTEMPTS >= VERIFICATION_DIRECTIVE_MAX_ATTEMPTS,
      "ceiling below the normal budget would make the exemption meaningless",
    );
  });
});
