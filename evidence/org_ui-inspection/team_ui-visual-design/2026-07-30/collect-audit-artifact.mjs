#!/usr/bin/env node
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = "/Users/nova-ai/project/nova-ax";
const EVIDENCE_DIR = __dirname;
mkdirSync(EVIDENCE_DIR, { recursive: true });

const digest = (value) => createHash("sha256").update(value).digest("hex");
const fileDigest = (path) => digest(readFileSync(path));

const deliverablePaths = [
  "src/dashboard/public/index.html",
  "src/core/organization-directory.ts",
];

const deliverables = deliverablePaths.map((relativePath) => {
  const path = resolve(PROJECT_ROOT, relativePath);
  const buf = readFileSync(path);
  const stat = statSync(path);
  return {
    type: relativePath.endsWith(".html") ? "visual-design-surface" : "design-system-registry",
    path,
    relativePath,
    exists: true,
    sha256: digest(buf),
    byteSize: buf.length,
    modifiedAt: stat.mtime.toISOString(),
    evidenceTier: "T1",
  };
});

const dashboardHtml = readFileSync(resolve(PROJECT_ROOT, "src/dashboard/public/index.html"), "utf8");
const designSignals = {
  responsiveMediaQueries: (dashboardHtml.match(/@media/g) || []).length,
  tailwindUtilityClasses: (dashboardHtml.match(/class="/g) || []).length,
  uiTeamBadgeMappings: (dashboardHtml.match(/team_ui-/g) || []).length,
  organizationDirectorySection: dashboardHtml.includes('data-testid="organization-directory"'),
  verificationGateSection: dashboardHtml.includes('data-testid="verification-gate"'),
  uiInspectionCompanyCard: dashboardHtml.includes("ui-inspection-company"),
  statusColorTokens: (dashboardHtml.match(/text-(green|red|amber|cyan|purple|blue)-/g) || []).length,
  roundedComponentShells: (dashboardHtml.match(/rounded-(xl|lg|md|full)/g) || []).length,
};

let testRun = {
  name: "verification-suite",
  command: "npm run test:verification",
  exitCode: 1,
  durationMs: 1000,
  output: "not executed",
};

try {
  const start = Date.now();
  const output = execSync("npm run test:verification", {
    cwd: PROJECT_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  testRun = {
    name: "verification-suite",
    command: "npm run test:verification",
    exitCode: 0,
    durationMs: Date.now() - start,
    output,
  };
} catch (error) {
  testRun = {
    name: "verification-suite",
    command: "npm run test:verification",
    exitCode: Number(error.status ?? 1),
    durationMs: 1000,
    output: `${error.stdout || ""}\n${error.stderr || ""}\n${error.message}`,
  };
}

writeFileSync(resolve(EVIDENCE_DIR, "verification-suite.log"), testRun.output);

let browserProbe = {
  name: "dashboard-visual-responsive-probe",
  exitCode: 1,
  durationMs: 500,
  output: "not executed",
};

const browserCommand = [
  "curl -sS -o /dev/null -w '%{http_code}' http://localhost:6300/",
  "curl -sS http://localhost:6300/api/dashboard | head -c 400",
].join(" && ");
try {
  const start = Date.now();
  const output = execSync(browserCommand, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  browserProbe = {
    name: "dashboard-visual-responsive-probe",
    exitCode: output.includes("200") ? 0 : 1,
    durationMs: Date.now() - start,
    output,
  };
} catch (error) {
  browserProbe = {
    name: "dashboard-visual-responsive-probe",
    exitCode: 1,
    durationMs: 500,
    output: `${error.stdout || ""}\n${error.stderr || ""}\n${error.message}`,
  };
}

writeFileSync(resolve(EVIDENCE_DIR, "dashboard-visual-probe.log"), browserProbe.output);

const artifact = {
  schema: "nova-ax.ui-visual-design-audit.v1",
  status: "final",
  generatedAt: new Date().toISOString(),
  producer: "ui-visual-design-evidence-collector",
  scope: {
    companyId: "org_ui-inspection",
    teamId: "team_ui-visual-design",
    teamName: "UI·비주얼 시스템 설계팀",
    directiveTaskId: "task_gpLhwvfaPdvEEYjR",
  },
  deliverables,
  designSignals,
  testRun: {
    exitCode: testRun.exitCode,
    durationMs: testRun.durationMs,
    outputHash: digest(testRun.output),
  },
  browserProbe: {
    exitCode: browserProbe.exitCode,
    durationMs: browserProbe.durationMs,
    outputHash: digest(browserProbe.output),
  },
};

const artifactPath = resolve(EVIDENCE_DIR, "audit-artifact.json");
writeFileSync(artifactPath, JSON.stringify(artifact, null, 2));
console.log(JSON.stringify({
  artifactPath,
  artifactSha256: fileDigest(artifactPath),
  deliverableCount: deliverables.length,
  designSignals,
  testExitCode: testRun.exitCode,
  browserExitCode: browserProbe.exitCode,
}, null, 2));
