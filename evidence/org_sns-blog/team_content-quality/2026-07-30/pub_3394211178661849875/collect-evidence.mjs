#!/usr/bin/env node

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const TASK_ID = "pub_3394211178661849875";
const POST_ID = "3394211178661849875";
const SOURCE_PATH =
  "/Users/nova-ai/project/nova-sns/data/quality-recovery/2026-07-29/bitcoin-risk-budget.md";
const INVENTORY_PATH =
  "/Users/nova-ai/project/nova-sns/data/recall-20260729/inventory.json";
const PUBLICATION_VERIFICATION_PATH =
  "/Users/nova-ai/project/nova-sns/data/quality-recovery/2026-07-30/publication-verification.json";

const sha256 = value => createHash("sha256").update(value).digest("hex");
const writeJson = (name, value) =>
  writeFileSync(resolve(HERE, name), `${JSON.stringify(value, null, 2)}\n`);

mkdirSync(HERE, { recursive: true });

const observedAt = new Date().toISOString();
const sourceBytes = readFileSync(SOURCE_PATH);
const source = sourceBytes.toString("utf8");
const inventory = JSON.parse(readFileSync(INVENTORY_PATH, "utf8"));
const publicationVerification = JSON.parse(
  readFileSync(PUBLICATION_VERIFICATION_PATH, "utf8")
);

const baselineRecord = inventory.find(item => String(item.id) === POST_ID);
const liveRecord = publicationVerification.canonical.find(
  item => String(item.id) === POST_ID
);

if (!baselineRecord) throw new Error(`baseline record not found for ${POST_ID}`);
if (!liveRecord) throw new Error(`publication verification not found for ${POST_ID}`);
if (liveRecord.url !==
  "https://nova-money-hub.blogspot.com/2026/07/the-2026-bitcoin-investment-strategy.html") {
  throw new Error(`unexpected artifact URL: ${liveRecord.url}`);
}

const wordCount = (source.match(/\b[\p{L}\p{N}][\p{L}\p{N}'’-]*\b/gu) || []).length;
const h2Count = (source.match(/^##\s+/gm) || []).length;
const stepSectionCount = (source.match(/^## Step \d+:/gm) || []).length;
const allLinks = [...source.matchAll(/https?:\/\/[^"')\s>]+/g)].map(match => match[0]);
const authorityLinks = allLinks.filter(link =>
  /^https:\/\/(?:www\.)?(?:sec\.gov|cftc\.gov)\//i.test(link)
);
const tableCount = (source.match(/<table\b/gi) || []).length;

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
    target: 10,
    passed: h2Count >= 10,
  },
  {
    id: "actionable-steps",
    observed: stepSectionCount,
    target: 5,
    passed: stepSectionCount >= 5,
  },
  {
    id: "primary-authority-links",
    observed: new Set(authorityLinks).size,
    target: 3,
    passed: new Set(authorityLinks).size >= 3,
  },
  {
    id: "total-source-links",
    observed: new Set(allLinks).size,
    target: 5,
    passed: new Set(allLinks).size >= 5,
  },
  {
    id: "comparison-tables",
    observed: tableCount,
    target: 3,
    passed: tableCount >= 3,
  },
  {
    id: "risk-topic-coverage",
    observed: ["custod", "security", "rebalanc"].filter(token =>
      source.toLowerCase().includes(token)
    ).length,
    target: 3,
    passed: ["custod", "security", "rebalanc"].every(token =>
      source.toLowerCase().includes(token)
    ),
  },
  {
    id: "no-price-prediction-positioning",
    observed: /does not predict bitcoin.?s price/i.test(source),
    target: true,
    passed: /does not predict bitcoin.?s price/i.test(source),
  },
  {
    id: "no-allocation-recommendation",
    observed: /does not recommend an allocation/i.test(source),
    target: true,
    passed: /does not recommend an allocation/i.test(source),
  },
  {
    id: "financial-risk-disclaimer",
    observed: /not financial, investment, tax, legal, or cybersecurity advice/i.test(source),
    target: true,
    passed: /not financial, investment, tax, legal, or cybersecurity advice/i.test(source),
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
  producer: "nova-ax-content-quality-measurer-v1",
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
  producer: "nova-ax-content-regression-monitor-v1",
  machineProduced: true,
  observedAt,
  baselineSource: INVENTORY_PATH,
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

const savedLiveObservation = {
  schema: "nova-ax.saved-live-artifact-observation.v1",
  taskId: TASK_ID,
  producer: "nova-sns-publication-verifier",
  machineProduced: true,
  observedAt: publicationVerification.generated_at,
  sourcePath: PUBLICATION_VERIFICATION_PATH,
  sourceSha256: sha256(readFileSync(PUBLICATION_VERIFICATION_PATH)),
  artifact: {
    uri: liveRecord.url,
    sha256: liveRecord.sha256,
    statusCode: liveRecord.http_status,
    contentType: liveRecord.content_type,
    byteSize: liveRecord.byte_size,
    visibleWords: liveRecord.visible_words,
    visibleCharacters: liveRecord.visible_characters,
    noindex: liveRecord.noindex,
    draftMarker: liveRecord.draft_marker,
    publicTitlePresent: liveRecord.public_title_present,
    requestDurationMs: liveRecord.request_duration_ms,
    publishedAt: liveRecord.api_updated,
    live: liveRecord.api_status === "LIVE",
    checks: liveRecord.checks,
  },
  passed:
    liveRecord.passed === true
    && liveRecord.http_status === 200
    && liveRecord.noindex === false
    && liveRecord.draft_marker === false,
};
writeJson("saved-live-observation.json", savedLiveObservation);

const sourceObservation = {
  schema: "nova-ax.source-integrity-observation.v1",
  taskId: TASK_ID,
  producer: "nova-ax-content-integrity-verifier-v1",
  machineProduced: true,
  observedAt,
  sourcePath: SOURCE_PATH,
  sourceSha256: sha256(sourceBytes),
  title:
    source.match(/^title:\s*"([^"]+)"/m)?.[1] || null,
  byteSize: sourceBytes.byteLength,
  wordCount,
  expectedPublicationTitle: liveRecord.title,
  titleMatchesPublication:
    (source.match(/^title:\s*"([^"]+)"/m)?.[1] || null) === liveRecord.title,
  passed:
    sourceBytes.byteLength > 0
    && (source.match(/^title:\s*"([^"]+)"/m)?.[1] || null) === liveRecord.title,
};
writeJson("source-integrity-observation.json", sourceObservation);

const uiClassification = {
  schema: "nova-ax.ui-classification.v1",
  taskId: TASK_ID,
  producer: "nova-ax-content-ui-classifier-v1",
  machineProduced: true,
  observedAt,
  required: true,
  reason: "Published blog HTML is a directly observed user-interface artifact.",
  signals: {
    taskType: "blog",
    contentType: liveRecord.content_type,
    publicHttpArtifact: /^https:\/\//.test(liveRecord.url),
  },
  passed:
    /^text\/html\b/i.test(liveRecord.content_type)
    && /^https:\/\//.test(liveRecord.url),
};
writeJson("ui-classification.json", uiClassification);

const collectionReceipt = {
  schema: "nova-ax.content-quality-evidence-collection.v1",
  taskId: TASK_ID,
  observedAt,
  inputs: {
    source: SOURCE_PATH,
    inventory: INVENTORY_PATH,
    publicationVerification: PUBLICATION_VERIFICATION_PATH,
  },
  outputs: [
    "machine-measurement.json",
    "regression-guard.json",
    "saved-live-observation.json",
    "source-integrity-observation.json",
    "ui-classification.json",
  ],
  result: {
    baseline,
    current: score,
    target,
    sampleSize: checks.length,
    passed:
      measurement.passed
      && regressionGuard.passed
      && savedLiveObservation.passed
      && sourceObservation.passed
      && uiClassification.passed,
  },
};
writeJson("collection-receipt.json", collectionReceipt);

console.log(JSON.stringify(collectionReceipt, null, 2));
