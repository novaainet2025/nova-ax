import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parseNpmAuditFindings, SecurityAgent } from "./security-agent.js";

test("npm audit exit-1 JSON vulnerabilities remain visible", () => {
  const findings = parseNpmAuditFindings({
    vulnerabilities: {
      "unsafe-package": {
        severity: "high",
        range: "<=1.0.0",
        fixAvailable: true,
        via: [{ title: "test advisory", cwe: ["CWE-400"] }],
      },
    },
  });

  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, "high");
  assert.match(findings[0].description, /test advisory/);
  assert.equal(findings[0].cwe, "CWE-400");
});

test("npm audit moderate severity is normalized and deducted as medium", async () => {
  const findings = parseNpmAuditFindings({
    vulnerabilities: {
      "moderate-package": {
        severity: "moderate",
        range: "<2.0.0",
        fixAvailable: false,
        via: [{ title: "moderate advisory" }],
      },
    },
  });
  assert.equal(findings[0].severity, "medium");
});

test("credential fixtures are ignored without hiding executable test hazards", async () => {
  const root = mkdtempSync(join(tmpdir(), "nova-ax-security-fixtures-"));
  try {
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "src/production.ts"), 'const config = { password: "production-secret" };\n');
    writeFileSync(
      join(root, "src/governance.test.ts"),
      'const fixture = { password: "test-only-secret" };\nexecSync("unsafe command");\n',
    );

    const findings = await new SecurityAgent().scanCode(root);
    assert.equal(findings.filter(finding => finding.title === "하드코딩된 패스워드").length, 1);
    assert.equal(findings.some(finding => finding.title === "Shell 명령 실행 (execSync)"), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("over-permissive local secret files are reported", async () => {
  const root = mkdtempSync(join(tmpdir(), "nova-ax-security-permissions-"));
  try {
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, ".gitignore"), ".env\n");
    writeFileSync(join(root, ".env"), "AX_HOST=127.0.0.1\n");
    chmodSync(join(root, ".env"), 0o644);
    writeFileSync(join(root, "src/index.ts"), 'const host = process.env.AX_HOST || "127.0.0.1";\n');

    const insecure = await new SecurityAgent().scanConfig(root);
    assert.equal(insecure.some(finding => finding.title.includes("민감 파일 권한 과다")), true);

    chmodSync(join(root, ".env"), 0o600);
    const hardened = await new SecurityAgent().scanConfig(root);
    assert.equal(hardened.some(finding => finding.title.includes("민감 파일 권한 과다")), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("loopback-only configuration does not require a TLS termination finding", async () => {
  const root = mkdtempSync(join(tmpdir(), "nova-ax-security-loopback-"));
  try {
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, ".gitignore"), ".env\n");
    writeFileSync(join(root, ".env"), "AX_HOST=127.0.0.1\n");
    writeFileSync(
      join(root, "src/index.ts"),
      'const host = process.env.AX_HOST || "127.0.0.1";\n',
    );

    const findings = await new SecurityAgent().scanConfig(root);
    assert.equal(findings.some(finding => finding.title === "HTTPS 미설정"), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("externally bound configuration without TLS is reported", async () => {
  const root = mkdtempSync(join(tmpdir(), "nova-ax-security-external-"));
  try {
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, ".gitignore"), ".env\n");
    writeFileSync(join(root, ".env"), "AX_HOST=0.0.0.0\n");
    writeFileSync(
      join(root, "src/index.ts"),
      'const host = process.env.AX_HOST || "127.0.0.1";\n',
    );

    const findings = await new SecurityAgent().scanConfig(root);
    assert.equal(findings.some(finding => finding.title === "HTTPS 미설정"), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/**
 * scan 계열은 npm audit 을 서브프로세스로 부른다. package.json 이 없으면 그 전에
 * 반환하므로, 빈 디렉터리를 주면 프로세스를 띄우지 않고 집계·점수 로직만 태울 수
 * 있다. 점수는 조용히 틀리는 부류다 — 100 점이 나오면 아무도 다시 안 본다.
 */
test("의존성 스캔은 package.json 이 없으면 프로세스를 띄우지 않는다", async () => {
  const root = mkdtempSync(join(tmpdir(), "sec-nodeps-"));
  try {
    const findings = await new SecurityAgent().scanDependencies(root);
    assert.deepEqual(findings, []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("깨끗한 프로젝트는 100점이고 요약이 모두 0이다", async () => {
  const root = mkdtempSync(join(tmpdir(), "sec-clean-"));
  try {
    const report = await new SecurityAgent().scan(root);
    assert.equal(report.score, 100);
    assert.deepEqual(report.summary, {
      critical: 0, high: 0, medium: 0, low: 0, info: 0, total: 0,
    });
    assert.deepEqual(report.findings, []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("점수는 심각도별 가중 감점이고 0 아래로 내려가지 않는다", async () => {
  const root = mkdtempSync(join(tmpdir(), "sec-score-"));
  try {
    // .env 를 world-readable 로 두면 config 스캔이 실제 발견을 만든다.
    writeFileSync(join(root, ".env"), "AX_API_TOKEN=secret\n");
    chmodSync(join(root, ".env"), 0o644);
    const report = await new SecurityAgent().scan(root);

    assert.ok(report.summary.total > 0, "insecure .env must produce a finding");
    const expected = Math.max(0, 100 - (
      report.summary.critical * 20 + report.summary.high * 10
      + report.summary.medium * 5 + report.summary.low * 2
    ));
    // 점수 공식이 요약과 어긋나면 대시보드 숫자와 실제 위험이 갈린다.
    assert.equal(report.score, expected);
    assert.ok(report.score >= 0 && report.score <= 100);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("quickScore 는 전체 스캔과 같은 숫자를 요약해 돌려준다", async () => {
  const root = mkdtempSync(join(tmpdir(), "sec-quick-"));
  try {
    writeFileSync(join(root, ".env"), "AX_API_TOKEN=secret\n");
    chmodSync(join(root, ".env"), 0o644);
    const agent = new SecurityAgent();
    const full = await agent.scan(root);
    const quick = await agent.quickScore(root);
    // 두 표면이 다른 숫자를 말하면 어느 쪽을 믿을지 알 수 없다.
    assert.deepEqual(quick, {
      score: full.score, critical: full.summary.critical, high: full.summary.high,
    });
  } finally { rmSync(root, { recursive: true, force: true }); }
});
