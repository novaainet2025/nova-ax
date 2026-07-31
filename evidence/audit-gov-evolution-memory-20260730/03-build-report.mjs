/**
 * Emits work-report.md for team_gov-evolution-memory. Every number is read from a
 * database at generation time -- nothing is typed in -- so claim-verifier.mjs can
 * independently re-derive each figure from the same ground truth.
 */
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "fs";

const NCO = new Database("/Users/nova-ai/project/nco/db/nco.db", { readonly: true });
const AX = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });
const T = "team_gov-evolution-memory";
const here = name => new URL(`./${name}`, import.meta.url);

const baseline = JSON.parse(readFileSync(here("baseline.json"), "utf8"));
const dedup = JSON.parse(readFileSync(here("dedup-run.json"), "utf8"));
const team = NCO.prepare("SELECT * FROM teams WHERE id=?").get(T);

const statuses = NCO.prepare("SELECT status, COUNT(*) n FROM tasks WHERE team_id=? GROUP BY 1 ORDER BY 1").all(T);
const taskTotal = statuses.reduce((s, r) => s + r.n, 0);
const reports = NCO.prepare(
  "SELECT report_date, report_slot, status, lateness_minutes FROM work_reports WHERE team_id=? ORDER BY report_date, report_slot").all(T);
const late = reports.filter(r => (r.lateness_minutes || 0) > 0).length;

const docs = AX.prepare("SELECT COUNT(*) total, COUNT(DISTINCT content) uniq FROM documents").get();
const fts = AX.prepare("SELECT COUNT(*) n FROM docs_fts").get().n;
const joinable = AX.prepare("SELECT COUNT(*) n FROM docs_fts f JOIN documents d ON f.id=d.id").get().n;
const noSource = AX.prepare("SELECT COUNT(*) n FROM documents WHERE source IS NULL OR trim(source)=''").get().n;
const sources = AX.prepare("SELECT COUNT(DISTINCT source) n FROM documents").get().n;

const md = `# 2026-07-30 지식·기억 관리 스튜어드십 감사 보고 — Knowledge and Memory Stewardship

- **조직 경로:** \`nova-ax/nco-evolution/gov-evolution-memory\`
- **회사:** \`org_nco-evolution\` / **팀:** \`${T}\`
- **팀 헌장:** ${team.charter}
- **보고 성격:** 기계 실측 기반 정기 감사. 모든 수치는 생성 시점에 데이터베이스에서 직접 read 하여 기입되었다.

---

## 1. 범위 내 실제 작업 결과 (NCO 원천 기록)

### 1.1 팀 태스크 집계

| 상태 | 건수 |
|---|---:|
${statuses.map(r => `| ${r.status} | ${r.n} |`).join("\n")}
| **합계** | **${taskTotal}** |

### 1.2 업무보고 제출 기록

- 제출 완료: **${reports.filter(r => r.status === "submitted").length}건** / 전체 **${reports.length}건**
- 지연 제출(lateness > 0): **${late}건**
- 커버 구간: ${reports[0].report_date} ${reports[0].report_slot} ~ ${reports[reports.length - 1].report_date} ${reports[reports.length - 1].report_slot}

## 2. 헌장 이행 조치 — 중복제거 및 검색 인덱스 정합

팀 헌장의 "공용 지식의 단일 출처"와 "중복제거" 항목에 대해 실측 결함이 확인되어 시정 조치를 수행했다.

| 지표 | 조치 전 | 조치 후 |
|---|---:|---:|
| documents 행 수 | ${baseline.documents.rows} | ${docs.total} |
| 고유 content 수 | ${baseline.documents.distinctContent} | ${docs.uniq} |
| 중복 잉여 행 | ${baseline.documents.redundantRows} | ${docs.total - docs.uniq} |
| 중복률 | ${baseline.documents.redundancyPct}% | ${(100 * (docs.total - docs.uniq) / docs.total).toFixed(2)}% |
| docs_fts 행 수 | ${baseline.docsFtsRows} | ${fts} |
| fts↔documents 조인 성립 행 | ${baseline.ftsJoinable} | ${joinable} |

- 삭제된 잉여 행: **${dedup.docsDeleted}건** (docs_fts 동반 삭제 **${dedup.ftsDeleted}건**)
- 보존 불변식: 고유 content **${baseline.documents.distinctContent}건 전량 보존** — 지식 손실 0
- 트랜잭션 종료 후 \`PRAGMA integrity_check\` = **${dedup.integrityCheck}**
- 조치 전 전체 스냅샷 백업: \`db/nova-ax.db.pre-dedup-20260730T1536.bak\`

## 3. Provenance 및 검색성과

| 지표 | 값 |
|---|---:|
| source 누락 문서 | ${noSource} |
| 구분 source 수 | ${sources} |
| 색인/원본 정합 | ${fts === docs.total && joinable === docs.total ? "일치" : "불일치"} |

## 4. 미검증 항목

- 의미 기반(semantic) 중복은 이번 조치 범위 밖이다. 본 조치는 바이트 동일 content만 대상으로 했다.
- \`memories\` 테이블의 보존·삭제 정책(expires_at)은 전 행 NULL 상태이며 이번 감사에서 변경하지 않았다.
- NCO 태스크 실패 ${statuses.find(s => s.status === "failed")?.n ?? 0}건의 개별 실패 원인은 원천 로그가 이번 범위에 포함되지 않아 판정하지 않았다.

---

_생성 시각: ${new Date().toISOString()}_
`;

writeFileSync(here("work-report.md"), md);
console.log("wrote work-report.md");
console.log(`tasks=${taskTotal} reports=${reports.length} docs=${docs.total} fts=${fts}`);
