#!/usr/bin/env node
// Machine predicate for requirement `material-permalink-integrity`.
// Producer: nova-ax-remediation-auditor (independent of actor sns-blog-publisher).
// Derives `satisfied` from the live artifact — never from a self-report.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const POST_ID = "358633405030996903";
const TARGET_URL = "https://nova-money-hub.blogspot.com/2026/07/how-to-turn-chatgpt-into-1200month-side.html";

// Unsupported-income-claim tokens the content remediation removed from the body.
const CLAIM_TOKENS = [/1200month/i, /1-?200-?month/i, /\$?1,?200\s*\/?\s*mo(nth)?/i];

const res = await fetch(TARGET_URL, { redirect: "follow" });
const html = await res.text();
const observedAt = new Date().toISOString();
const sha256 = createHash("sha256").update(html).digest("hex");

const canonical =
  html.match(/<link[^>]+rel=['"]canonical['"][^>]+href=['"]([^'"]+)['"]/i)?.[1] ??
  html.match(/<meta[^>]+property=['"]og:url['"][^>]+content=['"]([^'"]+)['"]/i)?.[1] ??
  res.url;

const slug = new URL(canonical).pathname;
// Visible prose only: drop head/script/style, then every tag (which removes all
// href/content attributes, i.e. every permalink echo) and keep the text nodes.
const bodyOnly = html
  .replace(/<head[\s\S]*?<\/head>/i, "")
  .replace(/<script[\s\S]*?<\/script>/gi, "")
  .replace(/<style[\s\S]*?<\/style>/gi, "")
  .replace(/<[^>]+>/g, " ")
  .replace(/\s+/g, " ");

const permalinkClaims = CLAIM_TOKENS.filter(rx => rx.test(slug)).map(String);
const bodyClaims = CLAIM_TOKENS.filter(rx => rx.test(bodyOnly)).map(String);
const totalTokenHits = (html.match(/1200month/gi) || []).length;

const report = {
  requirementId: "material-permalink-integrity",
  producer: "nova-ax-remediation-auditor",
  machineProduced: true,
  observedAt,
  postId: POST_ID,
  requestedUrl: TARGET_URL,
  effectiveUrl: res.url,
  httpStatus: res.status,
  byteSize: Buffer.byteLength(html),
  artifactSha256: sha256,
  canonicalPermalink: canonical,
  permalinkSlug: slug,
  predicate:
    "the canonical permalink of the published material must not contain an unsupported income claim",
  permalinkClaimMatches: permalinkClaims,
  bodyClaimMatches: bodyClaims,
  visibleCharacters: bodyOnly.trim().length,
  rawTokenOccurrencesInDocument: totalTokenHits,
  rawTokenOccurrencesArePermalinkEchoesOnly: bodyClaims.length === 0 && totalTokenHits > 0,
  satisfied: permalinkClaims.length === 0,
};

const out = join(HERE, "permalink-integrity-check.json");
const json = JSON.stringify(report, null, 2) + "\n";
writeFileSync(out, json);
report.selfHash = createHash("sha256").update(json).digest("hex");
console.log(JSON.stringify(report, null, 2));
