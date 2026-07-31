import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import Database from "better-sqlite3";
import { GovernanceEngine } from "./core/governance-engine.js";
import {
  DirectArtifactObserver,
  SupremeVerificationAuthority,
  type ArtifactObservation,
  type EvidenceProvenance,
  type VerificationSubmission,
} from "./core/verification-authority.js";

const hash = (value: string | Buffer) => createHash("sha256").update(value as any).digest("hex");
const now = () => new Date().toISOString();

function provenance(producer: string, observedAt = now()): EvidenceProvenance {
  return {
    kind: "ci",
    producer,
    machineProduced: true,
    observedAt,
    evidenceHash: hash(`${producer}:${observedAt}`),
  };
}

function validSubmission(artifactHash: string): VerificationSubmission {
  const measurementSource = provenance("metrics-collector");
  const testSource = provenance("ci-test-runner");
  const goalSource = provenance("acceptance-monitor");
  return {
    taskId: "task-real-001",
    companyId: "company-content",
    teamId: "team-blog",
    actorId: "codex",
    taskType: "blog",
    artifact: {
      uri: "https://example.test/published-post",
      expectedSha256: artifactHash,
      status: "published",
      publishedAt: now(),
    },
    integrityAttestation: {
      observedSha256: artifactHash,
      provenance: {
        ...provenance("independent-integrity-verifier"),
        kind: "independent_verifier",
      },
    },
    measurements: [{
      name: "content-quality-checks",
      unit: "passed-checks",
      baseline: 7,
      current: 10,
      target: 9,
      direction: "higher_is_better",
      sampleSize: 10,
      provenance: measurementSource,
    }],
    testRuns: [{
      name: "published-url-and-content-suite",
      exitCode: 0,
      durationMs: 1250,
      commandHash: hash("approved-test-command"),
      outputHash: hash("10 tests passed"),
      provenance: testSource,
    }],
    optimization: {
      regressionGuardPassed: true,
      evidenceHash: hash("baseline 7 current 10"),
      provenance: provenance("optimization-monitor"),
    },
    requirements: [{
      id: "publish-high-quality-post",
      satisfied: true,
      evidenceHashes: [artifactHash, testSource.evidenceHash, measurementSource.evidenceHash],
    }],
    goalAttestation: { provenance: goalSource },
    uiInspection: {
      required: true,
      reason: "Published blog content is rendered through a browser user interface.",
      provenance: {
        ...provenance("ui-presence-classifier"),
        kind: "independent_verifier",
      },
    },
    selfReportedScore: 99,
    workJournal: "This claim is intentionally ignored.",
  };
}

async function main() {
  const db = new Database(":memory:");
  let observation: ArtifactObservation = {
    sha256: hash("observed high quality published content"),
    byteSize: 4096,
    visibleCharacters: 2400,
    contentType: "text/html",
    statusCode: 200,
    observedAt: now(),
    draftSignals: [],
  };
  const authority = new SupremeVerificationAuthority(db, {
    secret: "unit-test-verification-secret-32-bytes",
    observer: { observe: async () => ({ ...observation }) },
  });
  const governance = new GovernanceEngine(db);

  assert.equal(authority.getInstitutions().length, 6, "six institutions must exist");
  assert.equal(governance.getComplianceScore(), 0, "no evidence must never produce 100% compliance");

  {
    const noScopeDb = new Database(":memory:");
    const noScopeAuthority = new SupremeVerificationAuthority(noScopeDb, {
      secret: "unit-test-verification-secret-32-bytes",
      observer: { observe: async () => ({ ...observation }) },
    });
    const noScopeGovernance = new GovernanceEngine(noScopeDb);
    const approvedWithoutScope = await noScopeAuthority.submit(
      validSubmission(observation.sha256)
    );
    assert.equal(approvedWithoutScope.status, "approved");
    assert.equal(
      noScopeGovernance.getComplianceScore(),
      0,
      "an approved run cannot create compliance while the active scope denominator is empty"
    );
    noScopeDb.close();
  }

  const claimOnly = await authority.submit({
    taskId: "claim-only",
    companyId: "company-content",
    teamId: "team-blog",
    actorId: "codex",
    taskType: "blog",
    selfReportedScore: 95,
    workJournal: "Everything is complete.",
  } as VerificationSubmission);
  assert.equal(claimOnly.status, "rejected");
  assert.equal(claimOnly.receiptId, undefined);
  assert.ok(claimOnly.passedInstitutions < 6);

  observation = { ...observation, draftSignals: ["draft-marker"] };
  const oldDraft = validSubmission(observation.sha256);
  oldDraft.taskId = "task-old-draft";
  oldDraft.artifact.status = "draft";
  oldDraft.artifact.publishedAt = new Date(Date.now() - 4 * 86_400_000).toISOString();
  const oldDraftDecision = await authority.submit(oldDraft);
  assert.equal(oldDraftDecision.status, "rejected");
  assert.ok(oldDraftDecision.results.find(result => result.institution === "inspection")?.failures.some(item => item.includes("final state")));

  observation = { ...observation, draftSignals: [], visibleCharacters: 120 };
  const thinSubmission = validSubmission(observation.sha256);
  thinSubmission.taskId = "task-thin-content";
  const thinContent = await authority.submit(thinSubmission);
  assert.equal(thinContent.status, "rejected");
  assert.ok(thinContent.results.find(result => result.institution === "inspection")?.failures.some(item => item.includes("quality floor")));

  observation = { ...observation, visibleCharacters: 2400 };
  const failingTest = validSubmission(observation.sha256);
  failingTest.taskId = "task-five-of-six";
  failingTest.testRuns[0].exitCode = 1;
  const fiveOfSix = await authority.submit(failingTest);
  assert.equal(fiveOfSix.status, "rejected");
  assert.equal(fiveOfSix.passedInstitutions, 5);
  assert.equal(fiveOfSix.results.find(result => result.institution === "performance")?.passed, false);

  const approvedSubmission = validSubmission(observation.sha256);
  const approved = await authority.submit(approvedSubmission);
  assert.equal(approved.status, "approved");
  assert.equal(approved.passedInstitutions, 6);
  assert.ok(approved.receiptId);
  assert.equal(
    governance.getComplianceScore(),
    0,
    "one unresolved task must keep the entire audited scope non-compliant"
  );

  const wrongSubject = authority.consumeReceipt({
    receiptId: approved.receiptId!,
    taskId: "different-task",
    companyId: approvedSubmission.companyId,
    teamId: approvedSubmission.teamId,
    actorId: approvedSubmission.actorId,
    eventId: "event-wrong-subject",
  });
  assert.equal(wrongSubject.accepted, false);
  assert.match(wrongSubject.reason || "", /subject mismatch/);

  const uiApprovalSubmission = validSubmission(observation.sha256);
  uiApprovalSubmission.taskId = approvedSubmission.taskId;
  uiApprovalSubmission.companyId = "org_ui-inspection";
  uiApprovalSubmission.teamId = "team_ui-audit-approval";
  uiApprovalSubmission.actorId = "independent-ui-auditor";
  uiApprovalSubmission.uiInspection!.workEvidenceDigest = approved.evidenceDigest;
  uiApprovalSubmission.testRuns[0].name = "playwright-browser-visual-e2e";
  uiApprovalSubmission.requirements[0].id = "ui_browser_e2e_gate";
  const uiApproval = await authority.submit(uiApprovalSubmission);
  assert.equal(uiApproval.status, "approved");
  assert.ok(uiApproval.receiptId);

  const consumed = authority.consumeCompletionReceipts({
    receiptId: approved.receiptId!,
    taskId: approvedSubmission.taskId,
    companyId: approvedSubmission.companyId,
    teamId: approvedSubmission.teamId,
    actorId: approvedSubmission.actorId,
    eventId: "event-valid-completion",
    uiInspectionReceiptId: uiApproval.receiptId,
  });
  assert.equal(consumed.accepted, true);

  const reused = authority.consumeCompletionReceipts({
    receiptId: approved.receiptId!,
    taskId: approvedSubmission.taskId,
    companyId: approvedSubmission.companyId,
    teamId: approvedSubmission.teamId,
    actorId: approvedSubmission.actorId,
    eventId: "event-reuse-attempt",
    uiInspectionReceiptId: uiApproval.receiptId,
  });
  assert.equal(reused.accepted, false);
  assert.match(reused.reason || "", /already been consumed/);

  const tamperSubmission = validSubmission(observation.sha256);
  tamperSubmission.taskId = "task-tamper";
  const tamperDecision = await authority.submit(tamperSubmission);
  assert.ok(tamperDecision.receiptId);
  db.prepare("UPDATE verification_receipts SET signature=? WHERE id=?")
    .run(hash("tampered-signature"), tamperDecision.receiptId);
  const tampered = authority.consumeReceipt({
    receiptId: tamperDecision.receiptId!,
    taskId: tamperSubmission.taskId,
    companyId: tamperSubmission.companyId,
    teamId: tamperSubmission.teamId,
    actorId: tamperSubmission.actorId,
    eventId: "event-tampered-receipt",
  });
  assert.equal(tampered.accepted, false);
  assert.match(tampered.reason || "", /signature is invalid/);

  const packageBody = await readFile("package.json");
  const directObservation = await new DirectArtifactObserver([process.cwd()]).observe("package.json");
  assert.equal(directObservation.sha256, hash(packageBody), "direct observer must hash actual file bytes");

  const scopeSync = authority.syncScopes([
    { companyId: "company-content", teamId: "team-blog", teamName: "Blog Team", active: true, source: "test" },
    { companyId: "company-content", teamId: "team-unverified", teamName: "Unverified Team", active: true, source: "test" },
  ]);
  assert.deepEqual(scopeSync, { synced: 2, active: 2 });
  assert.equal(
    governance.getComplianceScore(),
    0,
    "unverified and unresolved active scopes must both remain fail-closed"
  );

  const oversight = authority.getOversight({ companyId: "company-content", teamId: "team-blog" }) as any;
  assert.equal(oversight.institutions.length, 6);
  assert.equal(oversight.totals.approved, 2);
  assert.equal(oversight.totals.rejected, 4);
  assert.equal(oversight.totals.consumedReceipts, 1);
  assert.equal(oversight.totals.activeScopes, 1);
  assert.equal(
    oversight.totals.compliantScopes,
    0,
    "an unresolved rejected task must keep the whole scope non-compliant"
  );
  assert.equal(oversight.totals.failedScopes, 1);
  const globalOversight = authority.getOversight() as any;
  assert.equal(globalOversight.totals.unverifiedScopes, 2);
  assert.ok(
    globalOversight.unverifiedScopeQueue.some(
      (scope: any) =>
        scope.teamId === "team-blog"
        && scope.latestStatus === "rejected"
        && scope.unresolvedFailures === 4
    )
  );
  assert.ok(
    globalOversight.unverifiedScopeQueue.some(
      (scope: any) =>
        scope.teamId === "team-unverified"
        && scope.latestStatus === null
    )
  );
  assert.ok((db.prepare("SELECT COUNT(*) count FROM verification_audit").get() as any).count >= 10);

  db.close();
  console.log("verification-authority: 28 assertions passed");
  console.log("verified scenarios: claim-only, stale draft, thin content, 5/6, 6/6, subject binding, single-use, tamper detection, direct file hash, active-scope denominator");
}

await main();
