import Database from "better-sqlite3";
import { SupremeVerificationAuthority, ArtifactObserver, ArtifactObservation } from "./core/verification-authority.js";

class MockObserver implements ArtifactObserver {
  public mockObservation: ArtifactObservation | null = null;
  public shouldThrow: Error | null = null;
  async observe(uri: string): Promise<ArtifactObservation> {
    if (this.shouldThrow) throw this.shouldThrow;
    if (!this.mockObservation) throw new Error("mock observation not set");
    return this.mockObservation;
  }
}

async function debug() {
  const db = new Database(":memory:");
  const observer = new MockObserver();
  const authority = new SupremeVerificationAuthority(db, { secret: "test-secret-123456", observer });

  const scopes = [
    { companyId: "c1", teamId: "t1", teamName: "Team 1", active: true },
    { companyId: "c2", teamId: "", teamName: "Company 2 Only", active: true }
  ];
  const syncRes = authority.syncScopes(scopes);
  console.log("Sync result:", syncRes);

  const sub = {
    taskId: "remediation-task",
    companyId: "comp-1",
    teamId: "team-1",
    actorId: "actor-1",
    taskType: "blog" as const,
    artifact: { uri: "file:///test/file.ts", expectedSha256: "a".repeat(64), status: "final" as const },
    integrityAttestation: { observedSha256: "a".repeat(64), provenance: { kind: "ci" as const, producer: "ci", machineProduced: true, observedAt: new Date().toISOString(), evidenceHash: "b".repeat(64) } },
    measurements: [{ name: "coverage", unit: "percent", baseline: 80, current: 90, target: 85, direction: "higher_is_better" as const, sampleSize: 1, provenance: { kind: "monitor" as const, producer: "metrics", machineProduced: true, observedAt: new Date().toISOString(), evidenceHash: "c".repeat(64) } }],
    testRuns: [{ name: "unit-tests", exitCode: 0, durationMs: 100, commandHash: "d".repeat(64), outputHash: "e".repeat(64), provenance: { kind: "ci" as const, producer: "ci", machineProduced: true, observedAt: new Date().toISOString(), evidenceHash: "f".repeat(64) } }],
    optimization: { regressionGuardPassed: true, evidenceHash: "6".repeat(64), provenance: { kind: "ci" as const, producer: "ci", machineProduced: true, observedAt: new Date().toISOString(), evidenceHash: "6".repeat(64) } },
    requirements: [{ id: "req-1", satisfied: true, evidenceHashes: ["b".repeat(64)] }],
    goalAttestation: { provenance: { kind: "independent_verifier" as const, producer: "qa", machineProduced: true, observedAt: new Date().toISOString(), evidenceHash: "7".repeat(64) } },
    uiInspection: {
      required: true,
      reason: "The blog fixture has a browser user interface.",
      provenance: { kind: "independent_verifier" as const, producer: "ui-classifier", machineProduced: true, observedAt: new Date().toISOString(), evidenceHash: "8".repeat(64) }
    }
  };

  observer.mockObservation = { sha256: "a".repeat(64), byteSize: 1000, visibleCharacters: 500, contentType: "text/plain", statusCode: 200, observedAt: new Date().toISOString(), draftSignals: [] };
  const failRes = await authority.submit(sub);
  console.log("Fail res:", failRes.status, failRes.passedInstitutions);

  observer.mockObservation = { ...observer.mockObservation, visibleCharacters: 1500 };
  const successRes = await authority.submit(sub);
  console.log("Success res:", successRes.status, successRes.passedInstitutions);
  if (successRes.status === "rejected") {
    console.log("Failures:");
    for (const r of successRes.results) {
      if (!r.passed) console.log(r.institution, r.failures);
    }
  }

}

debug().catch(console.error);
