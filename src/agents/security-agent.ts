/**
 * Nova-AX Security Agent
 * 프로젝트 보안 스캔, 취약점 탐지, 의존성 감사를 수행하는 보안 전문 에이전트
 */
import { execFile } from "child_process";
import { promisify } from "util";
import { existsSync, readFileSync, statSync } from "fs";
import { join } from "path";

const execFileAsync = promisify(execFile);

export interface SecurityFinding {
  id: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  category: string;
  title: string;
  description: string;
  file?: string;
  line?: number;
  recommendation: string;
  cwe?: string;
}

export interface SecurityReport {
  timestamp: string;
  projectPath: string;
  findings: SecurityFinding[];
  summary: { critical: number; high: number; medium: number; low: number; info: number; total: number };
  score: number; // 0-100 (높을수록 안전)
}

type FindingWithoutId = Omit<SecurityFinding, "id">;

/**
 * npm audit exits with code 1 when it finds vulnerabilities. Keep parsing the
 * JSON report from stdout instead of treating that expected exit as no result.
 */
export function parseNpmAuditFindings(audit: unknown): FindingWithoutId[] {
  if (!audit || typeof audit !== "object") return [];
  const vulnerabilities = (audit as { vulnerabilities?: unknown }).vulnerabilities;
  if (!vulnerabilities || typeof vulnerabilities !== "object") return [];

  return Object.entries(vulnerabilities).map(([name, raw]) => {
    const vulnerability = raw && typeof raw === "object"
      ? raw as Record<string, any>
      : {};
    const firstAdvisory = Array.isArray(vulnerability.via)
      ? vulnerability.via.find(item => item && typeof item === "object")
      : undefined;
    const auditSeverity = String(vulnerability.severity || "medium").toLowerCase();
    const severity: SecurityFinding["severity"] = auditSeverity === "moderate"
      ? "medium"
      : (["critical", "high", "medium", "low", "info"] as const).includes(auditSeverity as any)
        ? auditSeverity as SecurityFinding["severity"]
        : "medium";
    return {
      severity,
      category: "dependency",
      title: `취약한 의존성: ${name}`,
      description: `${name}@${vulnerability.range || "unknown"} — ${firstAdvisory?.title || "알려진 취약점"}`,
      recommendation: vulnerability.fixAvailable ? "안전한 호환 버전으로 업데이트" : "대체 패키지 검토",
      cwe: Array.isArray(firstAdvisory?.cwe) ? firstAdvisory.cwe.join(", ") : undefined,
    } satisfies FindingWithoutId;
  });
}

export class SecurityAgent {
  private findingCounter = 0;

  private nextId(): string {
    return `sec_${Date.now().toString(36)}_${++this.findingCounter}`;
  }

  /**
   * 전체 보안 스캔 실행
   */
  async scan(projectPath: string): Promise<SecurityReport> {
    const findings: SecurityFinding[] = [];

    // 병렬 스캔
    const [depFindings, codeFindings, configFindings] = await Promise.all([
      this.scanDependencies(projectPath),
      this.scanCode(projectPath),
      this.scanConfig(projectPath),
    ]);

    findings.push(...depFindings, ...codeFindings, ...configFindings);

    const summary = {
      critical: findings.filter(f => f.severity === "critical").length,
      high: findings.filter(f => f.severity === "high").length,
      medium: findings.filter(f => f.severity === "medium").length,
      low: findings.filter(f => f.severity === "low").length,
      info: findings.filter(f => f.severity === "info").length,
      total: findings.length,
    };

    // 보안 점수 계산 (감점 방식)
    const deductions = summary.critical * 20 + summary.high * 10 + summary.medium * 5 + summary.low * 2;
    const score = Math.max(0, 100 - deductions);

    return {
      timestamp: new Date().toISOString(),
      projectPath,
      findings,
      summary,
      score,
    };
  }

  /**
   * 의존성 취약점 스캔 (npm audit)
   */
  async scanDependencies(projectPath: string): Promise<SecurityFinding[]> {
    const findings: SecurityFinding[] = [];
    const pkgPath = join(projectPath, "package.json");

    if (!existsSync(pkgPath)) return findings;

    let auditStdout = "";
    try {
      const { stdout } = await execFileAsync("npm", ["audit", "--json"], {
        cwd: projectPath,
        timeout: 30000,
        maxBuffer: 10 * 1024 * 1024,
      });
      auditStdout = stdout;
    } catch (error: unknown) {
      // npm audit returns exit 1 when vulnerabilities are present. Its stdout
      // is still the authoritative machine report and must not be discarded.
      const failed = error as { stdout?: string | Buffer };
      auditStdout = Buffer.isBuffer(failed.stdout)
        ? failed.stdout.toString("utf8")
        : failed.stdout || "";
    }
    if (auditStdout) {
      try {
        const audit = JSON.parse(auditStdout);
        findings.push(...parseNpmAuditFindings(audit).map(finding => ({
          id: this.nextId(),
          ...finding,
        })));
      } catch {
        // 네트워크/레지스트리 오류처럼 JSON 보고서가 없으면 정적 검사만 계속한다.
      }
    }

    // package.json 버전 고정 검사
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
      const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
      for (const [name, version] of Object.entries(allDeps) as [string, string][]) {
        if (version.startsWith("^") || version.startsWith("~")) {
          findings.push({
            id: this.nextId(),
            severity: "low",
            category: "dependency",
            title: `버전 미고정: ${name}`,
            description: `${name}@${version} — 시맨틱 범위 사용 중`,
            file: "package.json",
            recommendation: "프로덕션에서는 정확한 버전 고정 권장",
          });
        }
      }
    } catch {}

    return findings;
  }

  /**
   * 소스 코드 정적 분석
   */
  async scanCode(projectPath: string): Promise<SecurityFinding[]> {
    const findings: SecurityFinding[] = [];
    const patterns: Array<{ regex: RegExp; severity: SecurityFinding["severity"]; title: string; category: string; recommendation: string; cwe?: string }> = [
      { regex: /execSync\s*\(/, severity: "high", title: "Shell 명령 실행 (execSync)", category: "injection", recommendation: "execFile + allowlist 사용", cwe: "CWE-78" },
      { regex: /exec\s*\(\s*[^)]*\+/, severity: "critical", title: "동적 명령 실행 (문자열 결합)", category: "injection", recommendation: "사용자 입력을 명령에 직접 삽입 금지", cwe: "CWE-78" },
      { regex: /LIKE\s*'%\$\{/, severity: "critical", title: "SQL Injection (LIKE + 템플릿 리터럴)", category: "injection", recommendation: "Parameterized query 사용", cwe: "CWE-89" },
      { regex: /eval\s*\(/, severity: "critical", title: "eval() 사용", category: "injection", recommendation: "eval 제거, 안전한 대안 사용", cwe: "CWE-95" },
      { regex: /StrictHostKeyChecking=no/, severity: "high", title: "SSH 호스트 키 검증 비활성화", category: "network", recommendation: "StrictHostKeyChecking=yes 사용", cwe: "CWE-295" },
      { regex: /0\.0\.0\.0/, severity: "medium", title: "모든 인터페이스 바인딩", category: "network", recommendation: "127.0.0.1 또는 특정 인터페이스 바인딩", cwe: "CWE-668" },
      { regex: /password\s*[:=]\s*["'][^"']+["']/, severity: "critical", title: "하드코딩된 패스워드", category: "credential", recommendation: "환경변수 또는 시크릿 매니저 사용", cwe: "CWE-798" },
      { regex: /api[_-]?key\s*[:=]\s*["'][^"']{10,}["']/, severity: "critical", title: "하드코딩된 API 키", category: "credential", recommendation: "환경변수 사용", cwe: "CWE-798" },
      { regex: /Math\.random\(\).*(?:id|token|key|secret|uuid)/i, severity: "low", title: "비암호학적 난수 사용 (ID/토큰 생성)", category: "crypto", recommendation: "보안 목적에는 crypto.randomUUID() 사용", cwe: "CWE-330" },
      { regex: /innerHTML\s*=|x-html=/, severity: "medium", title: "XSS 위험 (innerHTML)", category: "xss", recommendation: "textContent 또는 DOMPurify 사용", cwe: "CWE-79" },
    ];

    // src 디렉토리 파일 스캔
    try {
      const { stdout } = await execFileAsync("find", [join(projectPath, "src"), "-name", "*.ts", "-o", "-name", "*.html"], { timeout: 10000 });
      const files = stdout.trim().split("\n").filter(Boolean);

      for (const file of files) {
        if (file.includes("security-agent")) continue; // 자기 자신 스캔 제외
        try {
          const content = readFileSync(file, "utf-8");
          const lines = content.split("\n");
          const credentialFixture = /(?:\.test\.[cm]?[jt]sx?|\/test-[^/]+\.[cm]?[jt]sx?)$/.test(file);

          for (const pattern of patterns) {
            if (credentialFixture && pattern.category === "credential") continue;
            for (let i = 0; i < lines.length; i++) {
              if (pattern.regex.test(lines[i])) {
                findings.push({
                  id: this.nextId(),
                  severity: pattern.severity,
                  category: pattern.category,
                  title: pattern.title,
                  description: `${file}:${i + 1} — ${lines[i].trim().slice(0, 80)}`,
                  file: file.replace(projectPath + "/", ""),
                  line: i + 1,
                  recommendation: pattern.recommendation,
                  cwe: pattern.cwe,
                });
              }
            }
          }
        } catch {}
      }
    } catch {}

    return findings;
  }

  /**
   * 설정/환경 보안 검사
   */
  async scanConfig(projectPath: string): Promise<SecurityFinding[]> {
    const findings: SecurityFinding[] = [];

    // .env 파일이 .gitignore에 있는지 확인
    const gitignorePath = join(projectPath, ".gitignore");
    if (existsSync(gitignorePath)) {
      const gitignore = readFileSync(gitignorePath, "utf-8");
      if (!gitignore.includes(".env")) {
        findings.push({
          id: this.nextId(),
          severity: "high",
          category: "config",
          title: ".env가 .gitignore에 미포함",
          description: ".env 파일이 버전관리에 포함될 수 있음",
          file: ".gitignore",
          recommendation: ".gitignore에 .env 추가",
          cwe: "CWE-200",
        });
      }
    }

    // Local secret and audit-state files must be owner-only on POSIX hosts.
    if (process.platform !== "win32") {
      for (const [relativePath, label] of [
        [".env", "환경 시크릿"],
        ["db/nova-ax.db", "감사 상태 DB"],
        ["db/nova-ax.db-wal", "감사 상태 DB WAL"],
        ["db/nova-ax.db-shm", "감사 상태 DB SHM"],
      ] as const) {
        const path = join(projectPath, relativePath);
        if (existsSync(path) && (statSync(path).mode & 0o077) !== 0) {
          findings.push({
            id: this.nextId(),
            severity: "high",
            category: "config",
            title: `민감 파일 권한 과다: ${relativePath}`,
            description: `${label} 파일을 소유자 외 사용자가 읽거나 쓸 수 있음`,
            file: relativePath,
            recommendation: `chmod 600 ${relativePath}`,
            cwe: "CWE-732",
          });
        }
      }
    }

    // 외부 인터페이스에 노출되는 서버만 TLS 미설정을 경고한다. 기본값과
    // .env가 loopback이면 로컬 제어면이므로 평문 HTTP가 신뢰 경계를 넘지 않는다.
    const indexPath = join(projectPath, "src/index.ts");
    if (existsSync(indexPath)) {
      const content = readFileSync(indexPath, "utf-8");
      const defaultHost = content.match(
        /process\.env\.AX_HOST\s*\|\|\s*["']([^"']+)["']/
      )?.[1];
      const envPath = join(projectPath, ".env");
      const configuredHost = existsSync(envPath)
        ? readFileSync(envPath, "utf-8").match(/^\s*AX_HOST\s*=\s*([^#\r\n]+)/m)?.[1]?.trim().replace(/^['"]|['"]$/g, "")
        : undefined;
      const effectiveHost = configuredHost || defaultHost;
      const loopbackOnly = ["127.0.0.1", "localhost", "::1"].includes(effectiveHost || "");
      const hasTlsConfig = /\b(?:https|http2)\s*:\s*\{|\b(?:key|cert)\s*:/.test(content);
      if (!hasTlsConfig && !loopbackOnly) {
        findings.push({
          id: this.nextId(),
          severity: "medium",
          category: "network",
          title: "HTTPS 미설정",
          description: "TLS/SSL 설정이 감지되지 않음",
          recommendation: "리버스 프록시(nginx) 또는 @fastify/https 사용",
          cwe: "CWE-319",
        });
      }
    }

    return findings;
  }

  /**
   * 빠른 점수 확인 (전체 스캔 없이)
   */
  async quickScore(projectPath: string): Promise<{ score: number; critical: number; high: number }> {
    const report = await this.scan(projectPath);
    return { score: report.score, critical: report.summary.critical, high: report.summary.high };
  }
}
