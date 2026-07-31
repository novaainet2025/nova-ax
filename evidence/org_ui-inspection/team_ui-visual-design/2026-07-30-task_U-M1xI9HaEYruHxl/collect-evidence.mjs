#!/usr/bin/env node
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = "/Users/nova-ai/project/nova-ax";
const taskId = "task_U-M1xI9HaEYruHxl";
const digest = (value) => createHash("sha256").update(value).digest("hex");
const fileDigest = (path) => digest(readFileSync(path));

const htmlPath = resolve(projectRoot, "src/dashboard/public/index.html");
const registryPath = resolve(projectRoot, "src/core/organization-directory.ts");
const screenshotPath = resolve(
  projectRoot,
  "output/playwright/nova-ax-ui-mobile-inspection-company.png",
);

const testStartedAt = Date.now();
const test = spawnSync("npm", ["run", "test:verification:unit"], {
  cwd: projectRoot,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
});
const testDurationMs = Math.max(Date.now() - testStartedAt, 1);
const testOutput = `${test.stdout || ""}${test.stderr || ""}`;
const testExitCode = Number.isInteger(test.status) ? test.status : 1;
const testLogPath = resolve(evidenceDir, "verification-unit.log");
writeFileSync(testLogPath, testOutput);

process.env.AX_NO_LISTEN = "1";
process.env.NODE_ENV = "production";
const { app } = await import("../../../../src/index.ts");
const routeStartedAt = Date.now();
const [dashboardPage, dashboardData] = await Promise.all([
  app.inject({ method: "GET", url: "/" }),
  app.inject({ method: "GET", url: "/api/dashboard" }),
]);
const routeDurationMs = Math.max(Date.now() - routeStartedAt, 1);
const routeChecks = {
  dashboardPageStatus: dashboardPage.statusCode,
  dashboardDataStatus: dashboardData.statusCode,
  organizationDirectoryMarker: dashboardPage.body.includes(
    'data-testid="organization-directory"',
  ),
  verificationGateMarker: dashboardPage.body.includes(
    'data-testid="verification-gate"',
  ),
  uiInspectionCompanyMarker: dashboardPage.body.includes(
    "ui-inspection-company",
  ),
};
const routeExitCode = Object.values(routeChecks).every(
  (value) => value === true || value === 200,
) ? 0 : 1;
const routeOutput = JSON.stringify(routeChecks, null, 2);
const routeLogPath = resolve(evidenceDir, "dashboard-inject.log");
writeFileSync(routeLogPath, routeOutput);
await app.close();

const html = readFileSync(htmlPath, "utf8");
const screenshot = readFileSync(screenshotPath);
const screenshotWidth = screenshot.readUInt32BE(16);
const screenshotHeight = screenshot.readUInt32BE(20);
const designSignals = {
  responsiveMediaQueries: (html.match(/@media/g) || []).length,
  tailwindClassAttributes: (html.match(/class="/g) || []).length,
  uiTeamBadgeMappings: (html.match(/team_ui-/g) || []).length,
  organizationDirectorySection: html.includes(
    'data-testid="organization-directory"',
  ),
  verificationGateSection: html.includes('data-testid="verification-gate"'),
  uiInspectionCompanyCard: html.includes("ui-inspection-company"),
  statusColorTokens: (
    html.match(/text-(green|red|amber|cyan|purple|blue)-/g) || []
  ).length,
  roundedComponentShells: (
    html.match(/rounded-(xl|lg|md|full)/g) || []
  ).length,
};

const deliverable = (type, path) => {
  const buffer = readFileSync(path);
  const stat = statSync(path);
  return {
    type,
    path,
    relativePath: path.slice(projectRoot.length + 1),
    exists: true,
    sha256: digest(buffer),
    byteSize: buffer.length,
    modifiedAt: stat.mtime.toISOString(),
    evidenceTier: "T1",
  };
};

const requirementChecks = {
  organizationDirectorySection: designSignals.organizationDirectorySection,
  verificationGateSection: designSignals.verificationGateSection,
  uiInspectionCompanyCard: designSignals.uiInspectionCompanyCard,
  atLeastEightUiTeamBadges: designSignals.uiTeamBadgeMappings >= 8,
  responsiveBreakpoints: designSignals.responsiveMediaQueries >= 2,
  verificationUnitSuitePassed: testExitCode === 0,
  dashboardRouteProbePassed: routeExitCode === 0,
  screenshotPresent: screenshot.length > 0,
  screenshotDimensionsObserved: screenshotWidth > 0 && screenshotHeight > 0,
};

const artifact = {
  schema: "nova-ax.ui-visual-design-routine-audit.v1",
  status: "final",
  generatedAt: new Date().toISOString(),
  producer: "ui-visual-design-routine-audit-collector",
  scope: {
    companyId: "org_ui-inspection",
    teamId: "team_ui-visual-design",
    teamName: "UI·비주얼 시스템 설계팀",
    subjectTaskId: taskId,
    sourceVerificationTaskId: "task_gpLhwvfaPdvEEYjR",
    sourceRemediationLoopId: "vloop_75c54b54-1af2-4d37-8293-952a894b6f03",
  },
  deliverables: [
    deliverable("visual-design-surface", htmlPath),
    deliverable("design-system-registry", registryPath),
    {
      ...deliverable("browser-rendered-mobile-screenshot", screenshotPath),
      width: screenshotWidth,
      height: screenshotHeight,
    },
  ],
  designSignals,
  verificationUnitSuite: {
    command: "npm run test:verification:unit",
    exitCode: testExitCode,
    durationMs: testDurationMs,
    outputHash: digest(testOutput),
    logPath: testLogPath,
  },
  dashboardRouteProbe: {
    command: "Fastify app.inject GET / and GET /api/dashboard",
    exitCode: routeExitCode,
    durationMs: routeDurationMs,
    outputHash: digest(routeOutput),
    logPath: routeLogPath,
    checks: routeChecks,
  },
  requirement: {
    id: "visual-design-system-surface",
    checks: requirementChecks,
    satisfied: Object.values(requirementChecks).every(Boolean),
  },
};

const artifactPath = resolve(evidenceDir, "audit-artifact.json");
writeFileSync(artifactPath, JSON.stringify(artifact, null, 2));
const collection = {
  artifactPath,
  artifactSha256: fileDigest(artifactPath),
  testExitCode,
  testDurationMs,
  testOutputSha256: fileDigest(testLogPath),
  routeExitCode,
  routeDurationMs,
  routeOutputSha256: fileDigest(routeLogPath),
  screenshotSha256: fileDigest(screenshotPath),
  screenshotDimensions: `${screenshotWidth}x${screenshotHeight}`,
  requirementSatisfied: artifact.requirement.satisfied,
  designSignals,
};
writeFileSync(
  resolve(evidenceDir, "collection-result.json"),
  JSON.stringify(collection, null, 2),
);
console.log(JSON.stringify(collection, null, 2));

if (!artifact.requirement.satisfied) process.exit(1);
