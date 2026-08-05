export interface LocalRoutineTaskClassification {
  eligible: boolean;
  simple: boolean;
  repetitive: boolean;
  blockedByHighRisk: boolean;
  blockedByComplexity: boolean;
  signals: string[];
  blockers: string[];
}

const SIMPLE_TASK_PATTERN =
  /(?:단순|간단|짧은|요약|분류|태그|라벨|정리|목록|포맷|형식|변환|추출|교정|맞춤법|문구|초안|번역|중복\s*제거|simple|summari[sz]e|classif|tagg?ing|label|format|convert|extract|proofread|rewrite|translate|deduplicat)/i;

const REPETITIVE_TASK_PATTERN =
  /(?:반복|대량|일괄|여러\s*(?:개|건)|각각|매번|배치|루틴|정기|템플릿|repetitive|routine|bulk|batch|each|template)/i;

// These domains require a specialist or an explicit human/governance gate even
// when the requested surface operation sounds simple (for example, "계약 요약").
const HIGH_RISK_PATTERN =
  /(?:보안|취약점|침투|비밀|자격증명|개인정보|법무|법률|계약|규정|컴플라이언스|재무|회계|예산|결제|세금|투자|배포|릴리스|프로덕션|운영\s*반영|승인|결재|감사|security|vulnerab|penetration|secret|credential|privacy|legal|contract|compliance|financial|finance|accounting|budget|payment|tax|investment|deploy|release|production|approval|authorize|audit)/i;

const COMPLEX_TASK_PATTERN =
  /(?:아키텍처|시스템\s*설계|상세\s*설계|기술\s*의사결정|마이그레이션|데이터베이스\s*변경|스키마\s*변경|코드\s*구현|디버깅|장애\s*분석|근본\s*원인|architecture|system\s*design|technical\s*decision|migration|database\s*change|schema\s*change|implement(?:ation)?|debugg?|root\s*cause)/i;

/**
 * Pure, deterministic policy for deciding whether a task may use the local
 * Ollama fast path. High-risk and complex signals always win over cheap/simple
 * signals so callers cannot accidentally route specialist work to Ollama.
 */
export function classifyLocalRoutineTask(
  text: string,
  capabilities: readonly string[] = [],
): LocalRoutineTaskClassification {
  const haystack = `${text} ${capabilities.join(" ")}`.trim();
  const simple = SIMPLE_TASK_PATTERN.test(haystack);
  const repetitive = REPETITIVE_TASK_PATTERN.test(haystack);
  const blockedByHighRisk = HIGH_RISK_PATTERN.test(haystack);
  const blockedByComplexity = COMPLEX_TASK_PATTERN.test(haystack);

  const signals: string[] = [];
  if (simple) signals.push("simple-text-work");
  if (repetitive) signals.push("repetitive-work");

  const blockers: string[] = [];
  if (blockedByHighRisk) blockers.push("high-risk-domain");
  if (blockedByComplexity) blockers.push("complex-task");

  return {
    eligible: (simple || repetitive) && blockers.length === 0,
    simple,
    repetitive,
    blockedByHighRisk,
    blockedByComplexity,
    signals,
    blockers,
  };
}
