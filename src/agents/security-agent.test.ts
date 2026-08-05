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
