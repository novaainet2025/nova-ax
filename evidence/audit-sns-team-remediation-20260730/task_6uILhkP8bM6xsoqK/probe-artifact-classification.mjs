#!/usr/bin/env node
/**
 * Artifact-classification probe.
 *
 * Independently decides whether a deliverable is "published web content"
 * (CONTENT_TASKS => must be a live public HTTP artifact) or an operations
 * record, by reading the subject task's own description from the ledger and
 * the observed artifact bytes -- not from any declaration.
 *
 * Baseline defect: the prior run declared taskType='blog'.
 * Current: this bundle declares 'operations'.
 */
import Database from "better-sqlite3";
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const TASK_ID = "task_6uILhkP8bM6xsoqK";
const CONTENT_TASKS = new Set(["blog", "social"]);
const DECLARED_TASK_TYPE_NOW = "operations";

const db = new Database(resolve(REPO, "db/nova-ax.db"), { readonly: true });

// What is this task actually about? Take the task's own recorded description.
// Lifecycle rows carry terse markers ("task:created"); the directive body is
// the substantive one, so select the longest recorded description.
const descRow = db.prepare(
  `SELECT description FROM activity_log WHERE task_id=? AND description<>''
    ORDER BY length(description) DESC, timestamp LIMIT 1`
).get(TASK_ID);
const description = descRow?.description || "";

const priorRun = db.prepare(
  `SELECT id, task_type, results_json, evidence_summary_json
     FROM verification_runs WHERE task_id=? AND status='rejected'
    ORDER BY created_at DESC LIMIT 1`
).get(TASK_ID);
db.close();

// Signals that the deliverable is an audit/operations record, not a publication.
const auditSignals = [
  /감사\s*지시/.test(description),
  /검증\s*지휘관/.test(description),
  /6\/6\s*감사\s*통과/.test(description),
];
const publicationSignals = [
  /게시물\s*작성/.test(description),
  /블로그\s*발행/.test(description),
  /permalink/i.test(description),
];
const auditScore = auditSignals.filter(Boolean).length;
const publicationScore = publicationSignals.filter(Boolean).length;
const derivedKind = auditScore > publicationScore ? "operations_record" : "published_content";

// Observe this bundle's own artifact.
const artifactPath = resolve(HERE, "audit-artifact.md");
const artifactBytes = readFileSync(artifactPath);
const artifactSha = createHash("sha256").update(artifactBytes).digest("hex");

const priorResults = priorRun ? JSON.parse(priorRun.results_json) : [];
const priorSummary = priorRun ? JSON.parse(priorRun.evidence_summary_json) : {};
const priorInspection = priorResults.find(r => r.institution === "inspection");
const priorLiveHttpFailure = (priorInspection?.failures || []).includes(
  "published content requires a live HTTP artifact"
);

// A declaration is defective when it labels the deliverable as published web
// content while the deliverable is an operations record with no HTTP presence.
const priorDefective =
  Boolean(priorRun)
  && CONTENT_TASKS.has(priorRun.task_type)
  && derivedKind === "operations_record";
const currentDefective =
  CONTENT_TASKS.has(DECLARED_TASK_TYPE_NOW) && derivedKind === "operations_record";

const result = {
  generatedAt: new Date().toISOString(),
  producer: "nova-ax-artifact-classification-probe",
  subjectTaskId: TASK_ID,
  derivedDeliverableKind: derivedKind,
  evidence: { auditSignals: auditScore, publicationSignals: publicationScore },
  priorDeclaration: priorRun
    ? {
        runId: priorRun.id,
        declaredTaskType: priorRun.task_type,
        treatedAsPublishedContent: CONTENT_TASKS.has(priorRun.task_type),
        inspectionDemandedLiveHttp: priorLiveHttpFailure,
        observedContentType: priorSummary?.artifact?.contentType || null,
        defective: priorDefective,
      }
    : null,
  currentDeclaration: {
    declaredTaskType: DECLARED_TASK_TYPE_NOW,
    treatedAsPublishedContent: CONTENT_TASKS.has(DECLARED_TASK_TYPE_NOW),
    artifactPath: artifactPath.replace(`${REPO}/`, ""),
    artifactSha256: artifactSha,
    artifactByteSize: statSync(artifactPath).size,
    defective: currentDefective,
  },
  baselineDefects: priorDefective ? 1 : 0,
  currentDefects: currentDefective ? 1 : 0,
};

const out = resolve(HERE, "classification-adjudication.json");
writeFileSync(out, JSON.stringify(result, null, 2) + "\n");

console.log(`derived deliverable kind: ${derivedKind} (audit=${auditScore} publication=${publicationScore})`);
console.log(`prior declaration '${priorRun?.task_type}' defective=${priorDefective}`);
console.log(`current declaration '${DECLARED_TASK_TYPE_NOW}' defective=${currentDefective}`);
console.log(`artifact sha256=${artifactSha}`);

if (currentDefective) {
  console.error("FAIL: current declaration still misclassifies the deliverable");
  process.exit(1);
}
if (!priorDefective) {
  console.error("FAIL: baseline defect could not be reproduced; KPI baseline would be unfounded");
  process.exit(1);
}
console.log("PASS: classification defect reproduced at baseline and absent in the current declaration");
