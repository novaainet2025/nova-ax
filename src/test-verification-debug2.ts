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
  authority.syncScopes(scopes);
  
  const oversight = authority.getOversight();
  console.log("Directives:", oversight.directives);
}
debug().catch(console.error);
