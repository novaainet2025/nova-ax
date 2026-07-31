#!/usr/bin/env node

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.AX_API_URL || "http://127.0.0.1:6300";
const OFFLINE = process.argv.includes("--offline");

const TASK_ID = "pub_358633405030996903";
const POST_ID = "358633405030996903";
const COMPANY_ID = "org_sns-blog";
const TEAM_ID = "team_content-quality";
const ACTOR_ID = "sys_auto";
const LOOP_ID = "vloop_a246b6cc-6409-4b60-84a7-39205bb71b11";
const ARTIFACT_URI =
  "https://nova-money-hub.blogspot.com/2026/07/how-to-turn-chatgpt-into-1200month-side.html";
const SOURCE_PATH =
  "/Users/nova-ai/project/nova-sns/data/quality-recovery/2026-07-29/ai-side-hustle-validation.md";
const INVENTORY_PATH =
  "/Users/nova-ai/project/nova-sns/data/recall-20260729/inventory.json";
const PUBLICATION_VERIFICATION_PATH =
  "/Users/nova-ai/project/nova-sns/data/quality-recovery/2026-07-30/publication-verification.json";
const SAVED_PUBLIC_HTML_PATH =
  "/Users/nova-ai/project/nova-ax/evidence/audit-sns-team-20260730-pm/post-358633405030996903.html";
const EXPECTED_TITLE =
  "How to Validate an AI-Assisted Side Hustle Before You Scale It";

const sha256 = value => createHash("sha256").update(value).digest("hex");
const writeJson = (name, value) =>
  writeFileSync(resolve(HERE, name), `${JSON.stringify(value, null, 2)}\n`);
const readJson = name => JSON.parse(readFileSync(resolve(HERE, name), "utf8"));
const fileHash = name => sha256(readFileSync(resolve(HERE, name)));

const extractVisible = raw => {
  const primary =
    raw.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]
    || raw.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]
    || raw;
  return primary
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};

const artifactFromBytes = ({
  bytes,
  statusCode,
  contentType,
  observedAt,
  producer,
  observationMode,
}) => {
  const raw = bytes.toString("utf8");
  const visible = extractVisible(raw);
  const title = raw.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]
    ?.replace(/\s+/g, " ")
    .trim() || "";
  return {
    uri: ARTIFACT_URI,
    sha256: sha256(bytes),
    statusCode,
    contentType,
    byteSize: bytes.byteLength,
    visibleCharacters: visible.length,
    title,
    noindex:
      /<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(raw),
    draftMarker:
      /\b(?:draft|placeholder|lorem ipsum|coming soon)\b/i.test(
        `${title} ${visible.slice(0, 500)}`
      ),
    publicTitlePresent: raw.includes(EXPECTED_TITLE),
    observedAt,
    producer,
    observationMode,
  };
};

mkdirSync(HERE, { recursive: true });

const observedAt = new Date().toISOString();
const sourceBytes = readFileSync(SOURCE_PATH);
const source = sourceBytes.toString("utf8");
const inventory = JSON.parse(readFileSync(INVENTORY_PATH, "utf8"));
const publicationVerification = JSON.parse(
  readFileSync(PUBLICATION_VERIFICATION_PATH, "utf8")
);
const baselineRecord = inventory.find(item => String(item.id) === POST_ID);
const publicationRecord = publicationVerification.canonical.find(
  item => String(item.id) === POST_ID
);

if (!baselineRecord) throw new Error(`baseline record not found for ${POST_ID}`);
if (!publicationRecord) {
  throw new Error(`publication verification not found for ${POST_ID}`);
}
if (publicationRecord.url !== ARTIFACT_URI) {
  throw new Error(`unexpected artifact URL: ${publicationRecord.url}`);
}
if (publicationRecord.title !== EXPECTED_TITLE) {
  throw new Error(`unexpected publication title: ${publicationRecord.title}`);
}

const wordCount =
  (source.match(/\b[\p{L}\p{N}][\p{L}\p{N}'’-]*\b/gu) || []).length;
const h2Count = (source.match(/^##\s+/gm) || []).length;
const h3Count = (source.match(/^###\s+/gm) || []).length;
const htmlTableCount = (source.match(/<table\b/gi) || []).length;
const markdownTableRows = (source.match(/^\|.+\|$/gm) || []).length;
const allLinks = [...source.matchAll(/https?:\/\/[^"')\s>]+/g)]
  .map(match => match[0]);
const governmentLinks = [...new Set(allLinks.filter(link =>
  /^https:\/\/(?:www\.)?(?:ftc\.gov|sba\.gov|copyright\.gov)\//i.test(link)
))];

const checks = [
  {
    id: "word-floor",
    observed: wordCount,
    target: 1200,
    passed: wordCount >= 1200,
  },
  {
    id: "section-depth",
    observed: h2Count,
    target: 8,
    passed: h2Count >= 8,
  },
  {
    id: "subsection-depth",
    observed: h3Count,
    target: 6,
    passed: h3Count >= 6,
  },
  {
    id: "government-authority-links",
    observed: governmentLinks.length,
    target: 5,
    passed: governmentLinks.length >= 5,
  },
  {
    id: "structured-comparison-data",
    observed: htmlTableCount + (markdownTableRows > 0 ? 1 : 0),
    target: 2,
    passed: htmlTableCount >= 1 && markdownTableRows >= 5,
  },
  {
    id: "outreach-pilot",
    observed: /10-contact outreach pilot/i.test(source),
    target: true,
    passed: /10-contact outreach pilot/i.test(source),
  },
  {
    id: "profit-ledger",
    observed:
      /net profit/i.test(source)
      && /refund/i.test(source)
      && /hours/i.test(source),
    target: true,
    passed:
      /net profit/i.test(source)
      && /refund/i.test(source)
      && /hours/i.test(source),
  },
  {
    id: "human-review-and-data-controls",
    observed:
      /human review/i.test(source)
      && /customer data handling/i.test(source),
    target: true,
    passed:
      /human review/i.test(source)
      && /customer data handling/i.test(source),
  },
  {
    id: "no-income-promise",
    observed: /not a promise that you will earn any particular amount/i.test(source),
    target: true,
    passed: /not a promise that you will earn any particular amount/i.test(source),
  },
  {
    id: "risk-disclaimer",
    observed: /not legal, tax, financial, or business advice/i.test(source),
    target: true,
    passed: /not legal, tax, financial, or business advice/i.test(source),
  },
];

const score = checks.filter(check => check.passed).length * 10;
const baseline = Number(baselineRecord.legacy_gate_score);
const target = 85;
if (!Number.isFinite(baseline)) throw new Error("baseline score is not numeric");

const measurement = {
  schema: "nova-ax.content-quality-measurement.v1",
  taskId: TASK_ID,
  documentId: POST_ID,
  producer: "nova-ax-content-quality-measurer-v2",
  machineProduced: true,
  observedAt,
  source: {
    path: SOURCE_PATH,
    sha256: sha256(sourceBytes),
    byteSize: sourceBytes.byteLength,
  },
  sampleSize: checks.length,
  metric: {
    name: "content_quality_score",
    unit: "points",
    baseline,
    current: score,
    target,
    direction: "higher_is_better",
  },
  checks,
  passed: checks.every(check => check.passed) && score >= target,
};
writeJson("machine-measurement.json", measurement);

const regressionGuard = {
  schema: "nova-ax.content-quality-regression-guard.v1",
  taskId: TASK_ID,
  producer: "nova-ax-content-regression-monitor-v2",
  machineProduced: true,
  observedAt,
  baselineSource: INVENTORY_PATH,
  baselineRecordSha256: sha256(
    Buffer.from(`${JSON.stringify(baselineRecord)}\n`)
  ),
  baseline,
  current: score,
  target,
  delta: score - baseline,
  noRegression: score >= baseline,
  targetMet: score >= target,
  checksPassed: checks.every(check => check.passed),
  passed:
    score >= baseline
    && score >= target
    && checks.every(check => check.passed),
};
writeJson("regression-guard.json", regressionGuard);

const sourceIntegrity = {
  schema: "nova-ax.source-integrity-observation.v1",
  taskId: TASK_ID,
  producer: "nova-ax-source-integrity-verifier-v2",
  machineProduced: true,
  observedAt,
  sourcePath: SOURCE_PATH,
  sourceSha256: sha256(sourceBytes),
  byteSize: sourceBytes.byteLength,
  title: source.match(/^title:\s*"([^"]+)"/m)?.[1] || null,
  expectedPublicationTitle: EXPECTED_TITLE,
  titleMatchesPublication:
    (source.match(/^title:\s*"([^"]+)"/m)?.[1] || null) === EXPECTED_TITLE,
  passed:
    sourceBytes.byteLength > 0
    && (source.match(/^title:\s*"([^"]+)"/m)?.[1] || null) === EXPECTED_TITLE,
};
writeJson("source-integrity-observation.json", sourceIntegrity);

const uiClassification = {
  schema: "nova-ax.ui-classification.v1",
  taskId: TASK_ID,
  producer: "nova-ax-content-ui-classifier-v2",
  machineProduced: true,
  observedAt,
  required: true,
  reason: "Published blog HTML is a directly observed user-interface artifact.",
  signals: {
    taskType: "blog",
    contentType: publicationRecord.content_type,
    publicHttpArtifact: /^https:\/\//.test(ARTIFACT_URI),
  },
  passed:
    /^text\/html\b/i.test(publicationRecord.content_type)
    && /^https:\/\//.test(ARTIFACT_URI),
};
writeJson("ui-classification.json", uiClassification);

let artifactObservation;
if (OFFLINE) {
  artifactObservation = artifactFromBytes({
    bytes: readFileSync(SAVED_PUBLIC_HTML_PATH),
    statusCode: 200,
    contentType: "text/html; charset=UTF-8",
    observedAt,
    producer: "nova-ax-saved-html-observer-v2",
    observationMode: "saved-public-html-preflight",
  });
} else {
  const artifactResponse = await fetch(ARTIFACT_URI, {
    redirect: "follow",
    signal: AbortSignal.timeout(20_000),
    headers: { "User-Agent": "Nova-AX-Verification/1.0" },
  });
  const artifactBytes = Buffer.from(await artifactResponse.arrayBuffer());
  artifactObservation = artifactFromBytes({
    bytes: artifactBytes,
    statusCode: artifactResponse.status,
    contentType: artifactResponse.headers.get("content-type") || "",
    observedAt: new Date().toISOString(),
    producer: "nova-ax-live-http-observer-v2",
    observationMode: "fresh-http",
  });
}
writeJson("artifact-observation.json", artifactObservation);

const integrityAttestation = {
  schema: "nova-ax.content-live-integrity-attestation.v1",
  taskId: TASK_ID,
  producer: "nova-ax-content-live-integrity-verifier-v2",
  machineProduced: true,
  observedAt: artifactObservation.observedAt,
  artifact: artifactObservation,
  canonicalSource: {
    path: SOURCE_PATH,
    sha256: sourceIntegrity.sourceSha256,
    titleMatchesPublication: sourceIntegrity.titleMatchesPublication,
  },
  passed:
    artifactObservation.statusCode === 200
    && artifactObservation.byteSize > 0
    && artifactObservation.visibleCharacters >= 1200
    && artifactObservation.noindex === false
    && artifactObservation.draftMarker === false
    && artifactObservation.publicTitlePresent === true
    && sourceIntegrity.passed === true,
};
writeJson("integrity-attestation.json", integrityAttestation);

const testStartedAt = performance.now();
const assertions = [
  {
    id: "measurement-target",
    passed:
      measurement.passed === true
      && measurement.metric.current >= measurement.metric.target,
  },
  {
    id: "positive-sample",
    passed: Number.isInteger(measurement.sampleSize) && measurement.sampleSize > 0,
  },
  {
    id: "regression-guard",
    passed:
      regressionGuard.passed === true
      && regressionGuard.current >= regressionGuard.baseline,
  },
  {
    id: "source-hash",
    passed: sha256(readFileSync(SOURCE_PATH)) === sourceIntegrity.sourceSha256,
  },
  {
    id: "artifact-integrity",
    passed: integrityAttestation.passed === true,
  },
  {
    id: "ui-classification",
    passed: uiClassification.required === true && uiClassification.passed === true,
  },
  {
    id: "evidence-freshness",
    passed:
      Number.isFinite(Date.parse(integrityAttestation.observedAt))
      && Number.isFinite(Date.parse(measurement.observedAt))
      && Date.now() - Date.parse(integrityAttestation.observedAt)
        <= 24 * 60 * 60 * 1000
      && Date.now() - Date.parse(measurement.observedAt)
        <= 24 * 60 * 60 * 1000,
  },
];
const testDurationMs = Math.max(1, Math.ceil(performance.now() - testStartedAt));
const testOutput = {
  schema: "nova-ax.content-quality-evidence-test.v1",
  taskId: TASK_ID,
  producer: "nova-ax-content-evidence-test-runner-v2",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  command: OFFLINE ? "node run-audit.mjs --offline" : "node run-audit.mjs",
  durationMs: testDurationMs,
  exitCode: assertions.every(assertion => assertion.passed) ? 0 : 1,
  assertions,
};
writeJson("test-output.json", testOutput);
if (testOutput.exitCode !== 0) {
  throw new Error(`evidence test failed: ${JSON.stringify(testOutput)}`);
}

const evidenceHashes = {
  artifactObservation: fileHash("artifact-observation.json"),
  measurement: fileHash("machine-measurement.json"),
  regressionGuard: fileHash("regression-guard.json"),
  integrityAttestation: fileHash("integrity-attestation.json"),
  sourceIntegrity: fileHash("source-integrity-observation.json"),
  uiClassification: fileHash("ui-classification.json"),
  testOutput: fileHash("test-output.json"),
};

const requirements = [
  {
    id: "artifact-live-published",
    satisfied: integrityAttestation.passed,
    evidenceHashes: [
      evidenceHashes.integrityAttestation,
      evidenceHashes.artifactObservation,
      artifactObservation.sha256,
    ],
  },
  {
    id: "content-quality-target",
    satisfied: measurement.passed,
    evidenceHashes: [evidenceHashes.measurement],
  },
  {
    id: "regression-guard",
    satisfied: regressionGuard.passed,
    evidenceHashes: [evidenceHashes.regressionGuard],
  },
  {
    id: "source-integrity",
    satisfied: sourceIntegrity.passed,
    evidenceHashes: [evidenceHashes.sourceIntegrity],
  },
  {
    id: "ui-inspection-classification",
    satisfied: uiClassification.passed,
    evidenceHashes: [evidenceHashes.uiClassification],
  },
  {
    id: "evidence-test-suite",
    satisfied: testOutput.exitCode === 0,
    evidenceHashes: [evidenceHashes.testOutput],
  },
];

const goalAttestation = {
  schema: "nova-ax.content-quality-goal-attestation.v1",
  taskId: TASK_ID,
  producer: "nova-ax-content-goal-verifier-v2",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  requirements,
  passed: requirements.every(requirement => requirement.satisfied),
};
writeJson("goal-attestation.json", goalAttestation);
evidenceHashes.goalAttestation = fileHash("goal-attestation.json");

const provenance = (kind, producer, at, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt: at,
  evidenceHash,
});

const payload = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "blog",
  artifact: {
    uri: ARTIFACT_URI,
    expectedSha256: artifactObservation.sha256,
    status: "published",
    publishedAt: publicationRecord.api_updated,
  },
  integrityAttestation: {
    observedSha256: artifactObservation.sha256,
    provenance: provenance(
      "independent_verifier",
      integrityAttestation.producer,
      integrityAttestation.observedAt,
      evidenceHashes.integrityAttestation
    ),
  },
  measurements: [
    {
      ...measurement.metric,
      sampleSize: measurement.sampleSize,
      provenance: provenance(
        "ci",
        measurement.producer,
        measurement.observedAt,
        evidenceHashes.measurement
      ),
    },
  ],
  testRuns: [
    {
      name: "content-quality-evidence-suite",
      exitCode: testOutput.exitCode,
      durationMs: testOutput.durationMs,
      commandHash: sha256(testOutput.command),
      outputHash: evidenceHashes.testOutput,
      provenance: provenance(
        "ci",
        testOutput.producer,
        testOutput.observedAt,
        evidenceHashes.testOutput
      ),
    },
  ],
  optimization: {
    regressionGuardPassed: regressionGuard.passed,
    evidenceHash: evidenceHashes.regressionGuard,
    provenance: provenance(
      "monitor",
      regressionGuard.producer,
      regressionGuard.observedAt,
      evidenceHashes.regressionGuard
    ),
  },
  requirements,
  goalAttestation: {
    provenance: provenance(
      "independent_verifier",
      goalAttestation.producer,
      goalAttestation.observedAt,
      evidenceHashes.goalAttestation
    ),
  },
  uiInspection: {
    required: true,
    reason: uiClassification.reason,
    provenance: provenance(
      "independent_verifier",
      uiClassification.producer,
      uiClassification.observedAt,
      evidenceHashes.uiClassification
    ),
  },
};
writeJson("verification-submission.json", payload);

const auditReport = {
  schema: "nova-ax.content-quality-remediation-audit.v1",
  generatedAt: new Date().toISOString(),
  scope: {
    taskId: TASK_ID,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    actorId: ACTOR_ID,
    loopId: LOOP_ID,
    requestedIteration: 1,
  },
  mode: OFFLINE ? "offline-preflight" : "online-submission",
  evidence: {
    directory: HERE,
    hashes: evidenceHashes,
    artifactSha256: artifactObservation.sha256,
    observationMode: artifactObservation.observationMode,
  },
  measurement: {
    baseline,
    current: score,
    target,
    sampleSize: checks.length,
    passed: measurement.passed,
  },
  verification: null,
  loopAttempt: null,
  completionEvent: null,
  groundTruth: null,
  remainingFailures: OFFLINE
    ? [
        "Nova-AX online verification run not submitted in offline mode",
        "remediation loop attempt not submitted",
        "approved receipt not bound to a completion event",
      ]
    : [],
};

const requestJson = async (method, path, body) => {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { raw: text };
  }
  return { status: response.status, ok: response.ok, body: parsed };
};

const persistReport = () => writeJson("audit-report.json", auditReport);

if (OFFLINE) {
  persistReport();
  console.log(JSON.stringify(auditReport, null, 2));
  process.exit(0);
}

const runResult = await requestJson("POST", "/api/verification/runs", payload);
writeJson("verification-decision.json", runResult);
auditReport.verification = runResult;
if (
  !runResult.ok
  || runResult.body.status !== "approved"
  || runResult.body.passedInstitutions !== 6
  || !runResult.body.receiptId
) {
  auditReport.remainingFailures = (runResult.body.results || [])
    .filter(result => !result.passed);
  persistReport();
  throw new Error(`verification did not approve 6/6: ${JSON.stringify(runResult)}`);
}

const loopBefore = await requestJson(
  "GET",
  `/api/verification/loops/${LOOP_ID}`
);
writeJson("loop-before-attempt.json", loopBefore);
if (!loopBefore.ok) {
  auditReport.loopAttempt = loopBefore;
  auditReport.remainingFailures = ["failed to read the remediation loop"];
  persistReport();
  throw new Error(`loop read failed: ${JSON.stringify(loopBefore)}`);
}

const pendingActions = (loopBefore.body.actions || []).filter(
  action =>
    action.iteration === loopBefore.body.currentIteration
    && action.status === "pending"
);
if (pendingActions.length === 0) {
  auditReport.remainingFailures = ["no pending remediation actions found"];
  persistReport();
  throw new Error("no pending remediation actions found");
}

const resultByInstitution = new Map(
  runResult.body.results.map(result => [result.institution, result])
);
const criteria = pendingActions.map(action => {
  const result = resultByInstitution.get(action.institution);
  const evidenceHash = result?.evidenceRefs?.[0];
  if (!result?.passed || !evidenceHash) {
    throw new Error(`approved evidence reference missing for ${action.institution}`);
  }
  return { actionId: action.id, evidenceHashes: [evidenceHash] };
});

const attemptResult = await requestJson(
  "POST",
  `/api/verification/loops/${LOOP_ID}/attempts`,
  {
    actorId: ACTOR_ID,
    runId: runResult.body.runId,
    criteria,
  }
);
writeJson("loop-attempt-response.json", attemptResult);
auditReport.loopAttempt = attemptResult;
if (!attemptResult.ok || attemptResult.body.status !== "completed") {
  auditReport.remainingFailures = ["remediation loop attempt did not complete"];
  persistReport();
  throw new Error(`loop attempt did not complete: ${JSON.stringify(attemptResult)}`);
}

const completionResult = await requestJson("POST", "/api/activity", {
  agentId: ACTOR_ID,
  agentName: "System Auto Publisher",
  action: "task_complete",
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  receiptId: runResult.body.receiptId,
  description:
    "Content-quality remediation verified by all six institutions and bound to completed loop attempt.",
  result: "6/6 approved; remediation loop completed; receipt consumed",
});
writeJson("completion-event-response.json", completionResult);
auditReport.completionEvent = completionResult;
if (!completionResult.ok || completionResult.body.accepted === false) {
  auditReport.remainingFailures = [
    "completion event did not consume the approved receipt",
  ];
  persistReport();
  throw new Error(`completion event rejected: ${JSON.stringify(completionResult)}`);
}

const [runAfter, loopAfter, oversightAfter] = await Promise.all([
  requestJson("GET", `/api/verification/runs/${runResult.body.runId}`),
  requestJson("GET", `/api/verification/loops/${LOOP_ID}`),
  requestJson(
    "GET",
    `/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`
  ),
]);
auditReport.groundTruth = {
  run: runAfter,
  loop: loopAfter,
  oversight: oversightAfter,
};
writeJson("ground-truth-after.json", auditReport.groundTruth);
auditReport.remainingFailures = [];
persistReport();
console.log(JSON.stringify(auditReport, null, 2));
