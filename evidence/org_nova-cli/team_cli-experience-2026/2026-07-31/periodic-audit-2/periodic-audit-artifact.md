# nova-cli 정기 감사 산출물 — org_nova-cli / team_cli-experience-2026 (2026-07-31)

감사 대상 원본 작업: `nova-cli-readiness-audit-20260730-team_cli-experience-2026`
저장소: `/Users/nova-ai/project/nova-cli` @ `d4695e8b71b4978ded952fc08cc5bbf31e0f359c`
패키지: `nova-cli@1.0.0`

이 문서는 **자가보고가 아니다.** 아래 모든 수치는 별도 프로세스가 기록한 기계 산출물
(`qa-all-timed.log` · `release-artifact-evidence.json` · `live-inference-receipts.json` ·
`directive-state-evidence.json`)에서 그대로 읽어온 값이며, 각 값은 해당 파일의 SHA-256으로
Nova-AX 6개 기관 제출 페이로드에 결박된다.

## 1. 필수 QA 스위트 (성능테스트기관)

| 항목 | 값 |
|---|---|
| 명령 | `npm run qa:all` |
| 종료코드 | **0** (1차 시도, 재시도 0회) |
| 소요 | 65,404 ms |
| 테스트 | **596 / 596 passed** (테스트 파일 63개) |
| 체인 단계 | `test` → `typecheck` → `qa:matrix` → `qa:shell` → `qa:shell:live` → `qa:models` (6/6 실행 확인) |

원본 로그: `qa-all-timed.log` (552 KB, 해시가 `qa-all-timed.json.logSha256`와 일치해야 게이트 통과).

## 2. 불변 릴리스 아티팩트 (검사기관)

`npm pack`은 `prepack` → `release:gate`(typecheck && test && build)를 실행하므로,
tarball이 생성되었다는 사실 자체가 릴리스 게이트 영수증이다.

| 항목 | 값 |
|---|---|
| tarball SHA-256 (설치 전) | `51cc1950ca4c9f33ade14c2b94a814dc0976bfbe67ef88f163a99991fb7648bb` |
| tarball SHA-256 (설치 후) | `51cc1950ca4c9f33ade14c2b94a814dc0976bfbe67ef88f163a99991fb7648bb` — **불변** |
| 설치 진입점 SHA-256 | `16d1d8d3e0ce49ffd375eb790e9e09d4ccc01a52c43a9d1bc1c4be1a365753e3` |
| 설치된 bin | `nova`, `nova-cli` |

설치는 빈 prefix에 `--ignore-scripts`로 수행되어 어떤 스크립트도 페이로드를 재생성·변조할 수 없다.
설치된 아티팩트에서 광고 명령 표면을 직접 실행한 결과 **6/6 라이브 산출**:

| 명령 | exit | stdout chars |
|---|---|---|
| `nova --version` | 0 | 6 |
| `nova --help` | 0 | 1147 |
| `nova status` | 0 | 36 |
| `nova providers` | 0 | 120 |
| `nova doctor runtime` | 0 | 211 |
| `nova api GET nco:/health` | 0 | 270 |

exit 0만으로는 인정하지 않고 **비어 있지 않은 stdout**까지 있어야 라이브 산출로 계수했다.

## 3. 라이브 모델 추론 영수증 (실측기관)

로컬 `ollama` 프로바이더가 광고하는 chat 모델 전부에 대해 센티넬 응답을 요구했다.
HTTP 200은 증거로 인정하지 않고, 어시스턴트 본문에 센티넬이 실제로 포함된 경우만 영수증으로 계수한다.

| 모델 | 영수증 | 응답 chars | 응답 SHA-256(앞 16) | ms |
|---|---|---|---|---|
| `qwen3:14b` | ✅ | 16 | `4279b32a7131430d` | 12,680 |
| `qwen3:30b-a3b` | ✅ | 1,128 | `8b2e48e2bb0ce46d` | 9,447 |

**2 / 2** — 광고된 로컬 chat 모델 전부가 라이브 추론 영수증을 보유.

## 4. Nova-AX 권한 상태 (목표달성 체크기관)

`db/nova-ax.db`를 읽기 전용으로 직접 SELECT한 결과(오버사이트 요약 JSON이 아님):

- 범위 내 반시드 루프 **3/3 completed**, 전부 **6/6 만장일치 실행으로 종결**, 종결 영수증 전부 소비됨
- 미해소 remediation action **0건**
- 원본 작업 `nova-cli-readiness-audit-…`: 승인 실행 `vrun_78a4dafd-3060-4858-b766-4631d8543378`(6/6),
  영수증 소비 완료, `audit_required` 지시 **completed**

## 5. 여전히 열려 있는 결함 (은폐하지 않고 공시)

1. **원격 모델 증거 스냅샷 영구 만료** — `nova-cli/src/models.ts`의
   `MODEL_EVIDENCE_OBSERVED_AT` 하드코딩 + 24h TTL. 갱신 경로가 없어 원격 프로바이더가 광고하는
   나머지 **647종**은 `catalog-only`로 강등된 채이며 라이브 추론 영수증이 없다.
   본 감사는 로컬 2종만 영수증으로 주장하고 647종은 **미해소로 남긴다**.
2. **`qa:matrix` 5000ms 고정 타임아웃** — NCO `/api/ai-providers/enabled` 조회에 하드코딩된
   5000ms 타임아웃 의존. 2026-07-30 사이클에서는 이 때문에 1차 시도가 **exit 1**로 실패했다.
   이번 실행에서는 트립하지 않았을 뿐이며 **수정된 것이 아니다**.
3. **지시 재발행(flapping)** — NCO 완료 이벤트가 재생될 때
   `queueCompletionAuditDirective`(`verification-authority.ts:1246-1252`)가
   이미 `completed`인 `audit_required` 지시를 다시 `queued`로 되돌린다.
   그 결과 `task_0ErbIZXQrrzv8LTC`는 승인 6/6 실행과 소비된 영수증을 이미 보유했음에도
   지시가 `dispatched`로 재개방되어 있다. 본 감사는 새 영수증 소비로 이를 다시 닫지만,
   **재발 원인 자체는 수정되지 않았다.**

## 6. 권한 경계

이 문서는 기계 증거의 연결만 확립한다. 통과 여부, 지시 종결, 영수증 소비의 판단 권한은
Nova-AX 6개 기관에 있으며, 본 문서의 어떤 문장도 그 판정을 대체하지 않는다.
