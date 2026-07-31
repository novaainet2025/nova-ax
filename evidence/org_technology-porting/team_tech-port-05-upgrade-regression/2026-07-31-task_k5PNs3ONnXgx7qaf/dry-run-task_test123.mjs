
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "node:fs";
import { SupremeVerificationAuthority } from "/Users/nova-ai/project/nova-ax/dist/core/verification-authority.js";
const submission = JSON.parse(readFileSync("submission-task_test123.json","utf8"));
const auth = new SupremeVerificationAuthority(new Database(":memory:"), {
  secret: "dry-run-only-secret",
  allowedRoots: ["/Users/nova-ai/project/nova-ax"],
  autoStartRemediation: false,
  requireActiveScope: false,
});
const decision = await auth.submit(submission);
const summary = {
  status: decision.status,
  passed: decision.passedInstitutions,
  failures: decision.results.filter(r=>!r.passed).map(r=>({institution:r.institution, failures:r.failures})),
};
writeFileSync("dry-run-task_test123.json", JSON.stringify(summary,null,2)+"\n");
console.log(JSON.stringify(summary,null,2));
process.exit(decision.status==="approved" && decision.passedInstitutions===6 ? 0 : 1);
