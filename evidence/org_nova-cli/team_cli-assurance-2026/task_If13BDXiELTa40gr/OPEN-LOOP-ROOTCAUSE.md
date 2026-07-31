# 미종결 루프 근본원인 — vloop_1bf7fffc-9aa4-4dfe-a4f2-936ff62e9111

- 회사/팀: `org_nova-cli` / `team_cli-assurance-2026`
- 루프 대상 작업: `nova-cli-readiness-audit-20260730-team_cli-assurance-2026`
- 루프 상태: `action_required` (attempts=0, iteration 1/5)
- 조사 일시: 2026-07-31T01:41Z
- 조사자: claude-code

## 결론

이 루프는 **정직하게 종결할 수 없다.** 팀의 작업 미수행이 아니라 nova-cli 코드의 구조적 결함 때문이다.

## 차단 항목

| 루프 액션 | 기관 | 실측 상태 |
|---|---|---|
| `advertised-models-have-live-inference-receipts` | goal | **불가** — 라이브 추론 영수증 0건 |
| `live-model-inference-receipts: target not met` | measurement | **불가** — 동일 원인 |

나머지 9개 액션은 이번 감사에서 실측으로 충족됨(아래 "실측 충족" 참조).

## 근본원인 (T1)

`src/models.ts:46`

```ts
const MODEL_EVIDENCE_OBSERVED_AT = '2026-07-28T23:30:00Z';   // 하드코딩 상수
```

`src/models.ts:112-121`

```ts
const hasCurrentModelEvidence = (fingerprint, expectedFingerprint, context) => {
  if (fingerprint !== expectedFingerprint) return false;
  if (context.ignoreExpiry) return true;
  const ageMs = context.now - MODEL_EVIDENCE_OBSERVED_AT_MS;
  return ageMs >= 0 && ageMs <= context.ttlMs;      // TTL 24h
};
```

모델 검증 증거가 **하드코딩된 스냅샷 타임스탬프 + 24시간 TTL**로만 성립하고, 이를 갱신하는 실행 경로가 없다.

- 스냅샷 기준시각: `2026-07-28T23:30:00Z`
- 현재시각: `2026-07-31T01:41Z`
- 경과: **50.2시간** (TTL 24h) → **26.2시간 전 만료**
- 결과: `hasCurrentModelEvidence()` = `false` → `asCatalogOnly()` 로 전량 강등

실측: `node tools/qa-model-evidence.mjs` → exit 0, 그러나
**228/228 모델 `availability=catalog-only`, `freshProbes: []`, 라이브 추론 영수증 0건.**

도구 자체 caveat:
> "catalog-only and unavailable remain selectable for explicit retry but **must not be reported as working**."

### 왜 영구적인가

`availability:'verified'`를 만들 수 있는 경로는 `src/models.ts` 4곳뿐이며 전부 위 만료 게이트를 통과해야 한다.
유일하게 게이트와 무관하게 실시간 추론으로 `verified`를 생성하던 경로는 NVIDIA 라이브 채팅 프로브
(`toNvidiaProbeOptions`, `src/models.ts:554`; `tools/qa-model-evidence.mjs` `evidenceOf()`)인데,
**nvidia 프로바이더는 2026-07-29 퇴출**되어 `buildModelOptions`의
`configuredProviderIds.has('nvidia')` 가 항상 false다(`src/commands/supervise.ts:212`).

현재 활성 프로바이더: `claude-code, opencode, codex, cursor-agent, ollama, agy, hermes` — nvidia 없음.
`runProbe()`(`tools/qa-model-evidence.mjs`)는 `cursor-agent`/`opencode`만 지원하고
`--probe-unavailable` 플래그에서만 동작하며, 그 결과도 스냅샷 상수를 갱신하지 않는다.

즉 **코드 수정 없이는 어떤 실행으로도 라이브 추론 영수증을 만들 수 없다.**

## 필요한 수정 (미적용 — 승인 대기)

감사 범위 밖이므로 이번 작업에서 코드를 변경하지 않았다.

1. 활성 프로바이더(ollama 로컬이 가장 저비용) 대상 라이브 추론 프로브를 구현해
   `verified` 판정을 실행 시점에 생성한다.
2. 프로브 결과를 캐시/스냅샷 파일로 기록하고 `MODEL_EVIDENCE_OBSERVED_AT` 하드코딩 상수를
   해당 파일의 실제 기록 시각으로 대체한다.
3. 갱신 경로가 생기기 전까지 `advertised-models-have-live-inference-receipts` 요구사항은
   충족 불가이므로, 루프를 강제 종결하지 말 것.

## 실측 충족 (이번 감사에서 T1 확인)

| 항목 | 명령 | 결과 |
|---|---|---|
| 필수 테스트 | `npm test` | exit 0 — 63파일 / **596/596 통과** |
| 타입체크 | `npm run typecheck` | exit 0 |
| 릴리스 빌드 | `npm run build` | exit 0 |
| 명령 표면 스모크 | `npm run qa:shell` | exit 0 — 35개 명령, failures `[]` |
| 명령×모델 매트릭스 | `node tools/qa-command-model-matrix.mjs` | exit 0 — 133명령/649모델/7프로바이더, failures `[]` |
| 빌드 결정성 | 재빌드 트리 해시 대조 | 동일 — `c1849e76…d8c2`, 160 파일 |

git HEAD: `d4695e8b71b4978ded952fc08cc5bbf31e0f359c`

## 부수 발견 — NCO 게이트웨이 지연 (중간 심각도)

`GET http://127.0.0.1:6200/api/ai-providers/enabled` 8회 idle 실측:
min 0.20s / median 1.74s / **max 30.08s**, 8회 중 2회가 고정 `LOOKUP_TIMEOUT_MS`(5000ms) 초과.

콜드 게이트웨이 상태에서 `qa:matrix`·`qa:models`가 간헐 실패하며, 두 스위트 모두
게이트웨이를 워밍한 뒤에야 exit 0을 반환했다. QA 하네스 결함이 아니라 NCO 지연 문제다.
증거: `logs/nco-latency-samples.txt`
