1. Update `NCOClient` to accept `metadata` in `createTask`.
2. Update `VerificationAuthority` schema with `verification_directives`.
3. Update `syncScopes` to create `audit_required` directives for non-compliant active scopes. Cancel directives for inactive scopes. Include company-only scopes.
4. Update `ensureRemediationLoop` / `submit` to create `remediation` directives when a loop is created.
5. Update `submit` to `complete` directives when 6/6 approved run happens.
6. Add `dispatchDirectives(ncoClient)` or similar method, or just `getQueuedDirectives()` and `markDirectiveDispatched()` so `index.ts` can do the dispatch and comms announcement.
7. Update `getOversight` to return queued/dispatched directives, and split historical rejected runs from unresolved failures.
8. Fix `GovernanceEngine.getComplianceScore()` strict task-latest logic.
9. Update `index.ts` to fetch `/api/organizations` along with `/api/teams` and sync all scopes.
10. Setup dispatch interval in `index.ts`.
