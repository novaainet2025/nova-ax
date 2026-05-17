/**
 * Nova-AX Security Agent
 * 프로젝트 보안 스캔, 취약점 탐지, 의존성 감사를 수행하는 보안 전문 에이전트
 */
import { execFile } from "child_process";
import { promisify } from "util";
import { existsSync, readFileSync } from "fs";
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

    try {
      const { stdout } = await execFileAsync("npm", ["audit", "--json"], { cwd: projectPath, timeout: 30000 });
      const audit = JSON.parse(stdout);
      if (audit.vulnerabilities) {
        for (const [name, vuln] of Object.entries(audit.vulnerabilities) as any[]) {
          findings.push({
            id: this.nextId(),
            severity: vuln.severity || "medium",
            category: "dependency",
            title: `취약한 의존성: ${name}`,
            description: `${name}@${vuln.range || "unknown"} — ${vuln.via?.[0]?.title || "알려진 취약점"}`,
            recommendation: vuln.fixAvailable ? `npm audit fix 또는 수동 업데이트` : "대체 패키지 검토",
            cwe: vuln.via?.[0]?.cwe?.join(", "),
          });
        }
      }
    } catch {
      // npm audit 실패 시 무시 (네트워크 등)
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

          for (const pattern of patterns) {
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

    // HTTPS 설정 확인
    const indexPath = join(projectPath, "src/index.ts");
    if (existsSync(indexPath)) {
      const content = readFileSync(indexPath, "utf-8");
      if (!content.includes("https") && !content.includes("tls") && !content.includes("ssl")) {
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
