/**
 * 네이티브 모듈 ABI 불일치를 읽을 수 있는 진단으로 바꾼다.
 *
 * better-sqlite3 는 모듈 로드 시점에 dlopen 되므로, ABI 가 안 맞으면 서버가
 * app.listen() 까지 가지 못하고 죽는다. 그런데 원시 ERR_DLOPEN_FAILED 는
 * "무엇을 해야 하는지"를 말해주지 않는다.
 *
 * 젠탑 실측(2026-08-06): 활성화본의 better_sqlite3.node 가 NODE_MODULE_VERSION 147
 * (node 24)로 컴파일됐는데 런타임은 127(node 22 toolchain)이었다. 부팅이 4회 실패했고
 * activity_log 는 44시간 정지했는데, PM2 는 online·restarts 0 으로 보고했다 —
 * 그 활성화본 ecosystem 에 wait_ready 가 없었기 때문이다.
 *
 * 문자열 조립을 순수 함수로 분리해 두면 실패를 재현하지 않고도 검증할 수 있다.
 */
export interface NativeAbiFailure {
  /** 모듈이 컴파일된 대상 ABI. 메시지에서 못 읽으면 null. */
  compiledFor: number | null;
  /** 이 런타임이 요구하는 ABI. 메시지에서 못 읽으면 현재 프로세스 값. */
  runtimeRequires: number;
}

/** ERR_DLOPEN_FAILED 계열인지 판정한다. code 가 없어도 메시지로 잡는다. */
export function isNativeAbiFailure(error: unknown): boolean {
  const err = error as NodeJS.ErrnoException | undefined;
  if (err?.code === "ERR_DLOPEN_FAILED") return true;
  return /NODE_MODULE_VERSION/.test(String(err?.message ?? ""));
}

/**
 * Node 의 표준 문구에서 두 ABI 를 뽑는다. 형식은 이렇다 —
 *   "... was compiled against a different Node.js version using
 *    NODE_MODULE_VERSION 147. This version of Node.js requires
 *    NODE_MODULE_VERSION 127."
 * 앞이 컴파일 대상, 뒤가 런타임 요구다. 하나만 있으면 컴파일 대상으로 본다.
 */
export function parseNativeAbiFailure(
  message: string,
  currentModules: string = process.versions.modules,
): NativeAbiFailure {
  const found = [...String(message).matchAll(/NODE_MODULE_VERSION (\d+)/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite);
  return {
    compiledFor: found.length > 0 ? found[0] : null,
    runtimeRequires: found.length > 1 ? found[1] : Number(currentModules),
  };
}

/**
 * 진단 문구를 만든다. ABI 실패가 아니면 null 을 돌려 호출자가 원래 오류를
 * 그대로 던지게 한다.
 */
export function describeNativeAbiFailure(error: unknown): string | null {
  if (!isNativeAbiFailure(error)) return null;
  const message = String((error as Error)?.message ?? "");
  const { compiledFor, runtimeRequires } = parseNativeAbiFailure(message);
  return [
    "[FATAL] better-sqlite3 네이티브 바인딩을 열 수 없습니다 — Node ABI 불일치.",
    `  실행 중인 Node: ${process.version} (NODE_MODULE_VERSION ${runtimeRequires})`,
    `  모듈 컴파일 대상: NODE_MODULE_VERSION ${compiledFor ?? "확인 불가"}`,
    "  이 배포본의 node_modules 가 다른 Node 로 빌드됐습니다. 조치:",
    "    npm rebuild better-sqlite3   또는   같은 Node 로 npm ci 재실행",
    "  PM2 로 띄운다면 ecosystem 에 wait_ready: true 를 두십시오. 없으면 이 실패에도",
    "  status 가 online 으로 보고돼 서비스가 죽은 것을 오래 모르게 됩니다.",
  ].join("\n");
}
