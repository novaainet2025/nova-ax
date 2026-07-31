# Nova-AX 반시드 교정 감사 보고

- generatedAt: `2026-07-30T04:49:53Z`
- companyId: `org_sns-blog`
- teamId: `team_sns`
- taskId: `sns-blog-publish-358633405030996903-20260730`
- loopId: `vloop_ac915746-8541-4cf3-b73f-c180cb475c69`
- requestedIteration: `1`
- auditVerdict: `BLOCKED_NOT_COMPLETED`
- evidenceTier: `[Evidence Tier 1] file/content and SQLite row verified`

## 검증 실행

- latestVerifiedRunId: `vrun_1f51380e-48a3-4f55-a353-71d32583c7ec`
- status: `rejected`
- passedInstitutions: `5/6`
- receiptId: `null`
- evidenceDigest: `595a49d6a3eeb1cd8b4bb39202bcdef522346b4329777855d7b32ccd77e00441`
- newVerificationRunCreated: `false`

실제 공개 산출물의 permalink 교정이 확인되지 않았으므로 새 검증 실행을
제출하지 않았다.

## 기관별 판정

| 기관 | 판정 | evidenceRefs |
|---|---|---|
| inspection | approved | `df35b8b852ce2dc85e425d1cb36e0d7d74c46a28fa0143ecb218eec8331d5756` |
| validation | approved | `df35b8b852ce2dc85e425d1cb36e0d7d74c46a28fa0143ecb218eec8331d5756` |
| measurement | approved | `df35b8b852ce2dc85e425d1cb36e0d7d74c46a28fa0143ecb218eec8331d5756`, `27fa034c6de3b928e0c5f57cb32bff484d5eb3ced0c5dc387ca27ac016ddf562`, `7b10948fe9d61a4a63f2fa2e8f35bc26391fbd41e2bd1fafb6273827c876b77e` |
| performance | approved | `e3079250aca51c6a86c51602710a50153a0b18195dd9e135cfd5dbd83cef21b8` |
| optimization | approved | `27fa034c6de3b928e0c5f57cb32bff484d5eb3ced0c5dc387ca27ac016ddf562` |
| goal | rejected | `df35b8b852ce2dc85e425d1cb36e0d7d74c46a28fa0143ecb218eec8331d5756`, `27fa034c6de3b928e0c5f57cb32bff484d5eb3ced0c5dc387ca27ac016ddf562`, `7b10948fe9d61a4a63f2fa2e8f35bc26391fbd41e2bd1fafb6273827c876b77e` |

## 남은 실패

- institution: `goal`
- actionId: `vaction_22b6da754cb60b111480c17969dcaa9f`
- failure: `material-permalink-integrity is not satisfied`
- actionStatus: `pending`
- requiredEvidence: `requirement evidence SHA-256`, `new goal result evidence reference`
- observedArtifactUrl: `https://nova-money-hub.blogspot.com/2026/07/how-to-turn-chatgpt-into-1200month-side.html`
- discrepancy: 본문에서 제거된 `$1,200/month` 주장이 permalink의
  `1200month` 문자열로 남아 있다.

## 반시드 loop

- status: `action_required`
- currentIteration: `1`
- maxIterations: `5`
- latestRunId: `null`
- attemptCount: `0`
- completionEventBound: `false`

## 기계 증거 경로와 SHA-256

- `/Users/nova-ai/project/nova-sns/data/quality-recovery/2026-07-30/publication-verification.json`
  - `27fa034c6de3b928e0c5f57cb32bff484d5eb3ced0c5dc387ca27ac016ddf562`
- `/Users/nova-ai/project/nova-sns/data/quality-recovery/2026-07-29/ai-side-hustle-validation.md`
  - `1c8b0e2c7d653a464830355eb8821e9a4ca7f184978841079e2110416d8b0e92`
- `/Users/nova-ai/project/nova-sns/data/quality-recovery/2026-07-30/root-cause-and-prevention-report.md`
  - `d11e4c7ffe4f9540929ee181a7af6d7e83a6e3d11129088113af44049c00d3d0`
- `/Users/nova-ai/project/nova-ax/evidence/sns-blog/2026-07-30/nova-ax-verification-receipt.json`
  - `629e602aebba564608f09453cf7f260657abe0229b2153c4c3f5e5e94760964e`
- `/Users/nova-ai/project/nova-ax/db/nova-ax.db`
  - authoritative rows: `verification_runs`, `verification_loops`,
    `verification_remediations`, `verification_loop_attempts`

## 실행 차단 증거

- Nova-AX health: `curl: (7) Failed to connect to localhost port 6300 after 0 ms: Couldn't connect to server`
- NCO activity: `curl: (7) Failed to connect to localhost port 6200 after 0 ms: Couldn't connect to server`
- browser discovery: `[]`
- Blogger API/public fetch: `fetch failed`
- Jina Reader: `curl: (6) Could not resolve host: r.jina.ai`

## 완료 조건

다음 모두가 직접 관찰될 때만 완료할 수 있다.

1. 지원되지 않은 수익 문구가 없는 새 공개 permalink가 존재한다.
2. 같은 task/company/team/actor의 새 Nova-AX 실행이 `6/6 approved`다.
3. 새 `goal` 판정의 evidence reference가 requirement SHA-256을 포함한다.
4. loop attempt가 `completed`이고 새 승인 receipt가 완료 이벤트에 1회 소비된다.
