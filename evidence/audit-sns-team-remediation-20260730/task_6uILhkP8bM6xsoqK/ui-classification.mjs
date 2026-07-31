#!/usr/bin/env node
/**
 * Mandatory UI-inspection classifier.
 *
 * Decides from the observed artifact bytes -- not from a declaration --
 * whether the deliverable renders through a user interface.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const artifactPath = resolve(HERE, "audit-artifact.md");
const bytes = readFileSync(artifactPath);
const text = bytes.toString("utf8");

const signals = {
  htmlMarkup: /<(html|body|div|span|section|button|form)\b/i.test(text),
  scriptTag: /<script\b/i.test(text),
  styleSheet: /<style\b|stylesheet/i.test(text),
  markdownDocument: /^#\s/m.test(text),
  interactiveWidgets: /onclick=|addEventListener\(/i.test(text),
};
const uiRequired = signals.htmlMarkup || signals.scriptTag || signals.interactiveWidgets;

const result = {
  generatedAt: new Date().toISOString(),
  producer: "nova-ax-artifact-ui-classifier",
  artifactPath: "evidence/audit-sns-team-remediation-20260730/task_6uILhkP8bM6xsoqK/audit-artifact.md",
  artifactSha256: createHash("sha256").update(bytes).digest("hex"),
  signals,
  required: uiRequired,
  reason: uiRequired
    ? "The artifact contains rendered interface markup and must be inspected through a browser."
    : "The deliverable is a Markdown audit record with no interface markup; the audited surfaces are the Nova-AX SQLite ledger and its verification API, both examined at the data layer.",
};

const out = resolve(HERE, "ui-classification.json");
writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
console.log(`uiInspection.required=${result.required}`);
console.log(`signals=${JSON.stringify(signals)}`);
console.log(`artifact sha256=${result.artifactSha256}`);
console.log("PASS: UI classification derived from artifact bytes");
