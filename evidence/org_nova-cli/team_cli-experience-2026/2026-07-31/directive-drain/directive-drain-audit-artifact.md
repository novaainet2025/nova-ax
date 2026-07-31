# nova-cli 감사 의무 이행 보고 — 미해소 `audit_required` 지시 2건

- 회사: `org_nova-cli`
- 팀: `team_cli-experience-2026`
- 작성: 2026-07-31 (UTC)
- 대상 NCO 작업: `task_0ErbIZXQrrzv8LTC`, `task_4dMJmmnNYNaiHg6i`
- nova-cli git HEAD: `d4695e8b71b4978ded952fc08cc5bbf31e0f359c`

## 1. 배경 — 무엇이 실제로 열려 있었는가

정기 감사 지시가 지목한 원본 작업
`nova-cli-readiness-audit-20260730-team_cli-experience-2026` 은 **이미 완결**되어
있다. 재제출 대상이 아니다.

- 6/6 승인 실행 `vrun_78a4dafd-3060-4858-b766-4631d8543378`
- 반시드 루프 `vloop_898eeda0-6f08-425c-bf06-32aafb3039f0` → `completed`
- 영수증 소비 완료 (`verification_receipt_consumptions` 행 존재)

그럼에도 해당 범위는 완전 준수 상태가 아니었다. `verification_directives` 에
**queued 상태의 `audit_required` 지시 2건**이 남아 있었기 때문이다.

| 지시 | 대상 작업 | 잔류 사유 |
|---|---|---|
| `vdir_45ffd701-a497-4984-b2a5-3c57431b0af1` | `task_0ErbIZXQrrzv8LTC` | NCO 작업이 45분 넘게 `reviewing` 에 정체 (재시도 11회) |
| `vdir_65542cd8-2afa-4ceb-8e6a-4e859ffc72fc` | `task_4dMJmmnNYNaiHg6i` | NCO 작업이 `failed` 로 종료 (재시도 2회) |

두 NCO 작업의 원래 지시 내용은 각각 (a) 이미 `completed` 된 루프
`vloop_898eeda0` 의 1회차 교정, (b) 그 (a) 작업에 대한 감사였다. 즉 **실질
의무는 이미 이행되었으나 NCO 작업이 종결 상태로 전이되지 못해** 지시 큐가
백오프 재시도를 반복하던 상태다.

`src/core/verification-authority.ts:2077-2090` 에 따라 `audit_required` 지시는
**대상 작업 id 와 동일한 `taskId` 의 6/6 영수증이 완료 이벤트로 소비될 때에만**
`completed` 로 전이된다. 따라서 각 대상 작업마다 독립적인 검증 실행이 필요하다.

## 2. 이번에 새로 수집한 기계 증거

모든 수치는 별도 프로세스가 기록한 산출물에서 읽어온 값이다. 손으로 적은 값은
없으며, 프로브가 실패하면 번들 조립 자체가 중단된다.

| 증거 | 결과 | 산출 파일 |
|---|---|---|
| 필수 QA 스위트 `npm run qa:all` | **exit 0**, 596/596 tests, 63/63 files, 58.5s | `qa-all-timed.log` / `.json` |
| 로컬 모델 라이브 추론 | **2/2 receipts** (`qwen3:14b`, `qwen3:30b-a3b`) | `live-inference-receipts.json` |
| 불변 릴리스 아티팩트 | tarball 설치 전후 해시 동일, 광고 명령 **6/6 live** | `release-artifact-evidence.json` |
| Nova-AX 권한 상태 | 루프 `completed`, 6/6 만장일치, 영수증 소비됨 | `directive-state-evidence.json` |

`qa:all` 은 sentinel 토큰이 실제 assistant 응답 본문에 포함될 때에만 추론
영수증을 인정하며, HTTP 200 자체는 증거로 받지 않는다.

## 3. 공시 — 숨기지 않은 사실

1. **`qa:all` 1차 시도는 exit 1 로 실패했다.** 로그를
   `qa-all-attempt1-nco-down.log` 로 보존했다. 원인은 NCO 백엔드(:6200)가
   pm2 재기동(restart #7) 중이어서 `qa:matrix` 의 프로바이더 조회가 하드코딩된
   5000ms 타임아웃을 초과한 것이다. nova-cli 회귀가 아니라 의존 인프라 중단이며,
   NCO 복구(health 200, 응답 234ms) 확인 후 재실행하여 exit 0 을 얻었다.
   이 5000ms 고정 타임아웃 의존성은 **미해소 결함으로 계속 공시**한다.
2. **원격 프로바이더 모델 증거 공백은 해소되지 않았다.** 추론 영수증은 로컬
   ollama 프로바이더 2종에 한정된다. CLI 가 광고하는 나머지 카탈로그 전용 ID
   (`qa:models` 기준 647종)는 여전히 라이브 추론 영수증이 없다.
   `src/models.ts` 의 `MODEL_EVIDENCE_OBSERVED_AT` + 24h TTL 하드코딩 탓에
   갱신 경로가 없으며, 유일한 원격 라이브 프로브 대상이던 nvidia 는 퇴출되었다.
   본 보고는 이 공백을 **열린 상태로 보고하며 충족되었다고 주장하지 않는다.**
3. 본 보고가 주장하는 범위는 위 표의 4개 프로브가 실제로 관측한 것뿐이다.
   Nova-AX 6개 기관의 판정·루프 종결·영수증 소비가 최종 권위이며, 본 문서는
   기계 증거의 연결만을 확립한다.

## 4. 결론

두 대상 작업의 실질 의무는 이행되었고, 그 사실을 뒷받침하는 독립 기계 증거를
위와 같이 새로 수집했다. 이를 근거로 각 대상 작업에 대해 Nova-AX 6개 기관
검증을 제출하고, 승인 영수증을 완료 이벤트에 결박하여 잔류 지시를 종결한다.
