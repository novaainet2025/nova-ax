#!/usr/bin/env node

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { performance } from "node:perf_hooks";

const startedAt = performance.now();
const artifactPath = resolve(process.argv[2] || "src/dashboard/public/index.html");
const outputPath = process.argv[3] ? resolve(process.argv[3]) : null;
const source = readFileSync(artifactPath, "utf8");
const sha256 = createHash("sha256").update(source).digest("hex");

const tags = name => [
  ...source.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi")),
].map(match => match[0]);
const hasAttribute = (tag, name) =>
  new RegExp(`\\s${name}(?:\\s*=|\\s|>)`, "i").test(`${tag}>`);
const attribute = (tag, name) =>
  tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, "i"))?.[1] || "";
const hasProgrammaticLabel = tag => {
  if (attribute(tag, "aria-label").trim() || attribute(tag, "aria-labelledby").trim()) return true;
  const id = attribute(tag, "id");
  return Boolean(id && new RegExp(`<label\\b[^>]*\\sfor=["']${id}["']`, "i").test(source));
};

const inputControls = [...tags("input"), ...tags("select"), ...tags("textarea")];
const unlabeledControls = inputControls.filter(tag => !hasProgrammaticLabel(tag));
const buttonBodies = [
  ...source.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/gi),
].map(match => match[1]
  .replace(/<[^>]+>/g, " ")
  .replace(/&(?:times|#215);/gi, "×")
  .replace(/\s+/g, " ")
  .trim());
const unnamedButtons = buttonBodies.filter(body => body.length === 0);
const clickHandlers = [
  ...source.matchAll(/<([a-z][a-z0-9-]*)\b[^>]*@click(?:\.[^=\s]+)*\s*=\s*["'][^"']*["'][^>]*>/gi),
].map(match => ({ element: match[1].toLowerCase(), tag: match[0] }));
const nativeInteractive = new Set(["a", "button", "input", "select", "textarea", "summary"]);
const keyboardInaccessibleClicks = clickHandlers.filter(({ element, tag }) => {
  if (nativeInteractive.has(element)) return false;
  const role = attribute(tag, "role").toLowerCase();
  return !["button", "link"].includes(role)
    || attribute(tag, "tabindex") !== "0"
    || !/@keydown\.(?:enter|space)(?:\.[^=\s]+)*\s*=/i.test(tag);
});
const asidesWithoutNames = tags("aside").filter(tag =>
  !attribute(tag, "aria-label").trim() && !attribute(tag, "aria-labelledby").trim()
);
const tabButtons = tags("button").filter(tag =>
  /@click\s*=\s*"[^"]*mainTab/i.test(tag)
  || /@click\s*=\s*'[^']*mainTab/i.test(tag)
);

const checks = [
  {
    id: "document-language",
    passed: /<html\b[^>]*\blang=["'][a-z]{2}(?:-[a-z0-9]+)?["']/i.test(source),
    evidence: "html[lang]",
  },
  {
    id: "document-title",
    passed: /<title\b[^>]*>\s*[^<\s][^<]*<\/title>/i.test(source),
    evidence: "non-empty <title>",
  },
  {
    id: "responsive-viewport",
    passed: /<meta\b[^>]*name=["']viewport["'][^>]*>/i.test(source),
    evidence: "meta[name=viewport]",
  },
  {
    id: "primary-landmarks",
    passed: tags("header").length >= 1 && tags("main").length === 1,
    evidence: `headers=${tags("header").length}; mains=${tags("main").length}`,
  },
  {
    id: "named-complementary-landmarks",
    passed: tags("aside").length > 0 && asidesWithoutNames.length === 0,
    evidence: `asides=${tags("aside").length}; unnamed=${asidesWithoutNames.length}`,
  },
  {
    id: "skip-navigation",
    passed: /<a\b[^>]*href=["']#main-content["'][^>]*>/i.test(source)
      && /<main\b[^>]*id=["']main-content["']/i.test(source),
    evidence: "skip link bound to #main-content",
  },
  {
    id: "form-control-labels",
    passed: inputControls.length > 0 && unlabeledControls.length === 0,
    evidence: `controls=${inputControls.length}; unlabeled=${unlabeledControls.length}`,
  },
  {
    id: "button-accessible-names",
    passed: buttonBodies.length > 0 && unnamedButtons.length === 0,
    evidence: `buttons=${buttonBodies.length}; unnamed=${unnamedButtons.length}`,
  },
  {
    id: "custom-control-keyboard-support",
    passed: keyboardInaccessibleClicks.length === 0,
    evidence: `clickHandlers=${clickHandlers.length}; inaccessible=${keyboardInaccessibleClicks.length}`,
  },
  {
    id: "visible-keyboard-focus",
    passed: /:focus-visible\b/i.test(source) && !/\boutline-none\b/.test(source),
    evidence: "focus-visible style present and outline-none absent",
  },
  {
    id: "tab-semantics",
    passed: /role=["']tablist["']/i.test(source)
      && tabButtons.length === 3
      && tabButtons.every(tag =>
        attribute(tag, "role") === "tab" && hasAttribute(tag, ":aria-selected")
      ),
    evidence: `mainTabButtons=${tabButtons.length}`,
  },
  {
    id: "single-page-heading",
    passed: (source.match(/<h1\b/gi) || []).length === 1,
    evidence: `h1=${(source.match(/<h1\b/gi) || []).length}`,
  },
];

const passed = checks.filter(check => check.passed).length;
const failed = checks.length - passed;
const score = Math.round((passed / checks.length) * 10000) / 100;
const result = {
  schemaVersion: 1,
  tool: "nova-ax-static-accessibility-audit",
  producer: "node-static-a11y-audit",
  artifactPath,
  artifactSha256: sha256,
  observedAt: new Date().toISOString(),
  durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
  sampleSize: checks.length,
  passed,
  failed,
  score,
  target: 100,
  checks,
};

if (outputPath) {
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
}
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
process.exitCode = failed === 0 ? 0 : 1;
