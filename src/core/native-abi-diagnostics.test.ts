import test, { describe } from "node:test";
import assert from "node:assert/strict";
import {
  describeNativeAbiFailure,
  isNativeAbiFailure,
  parseNativeAbiFailure,
} from "./native-abi-diagnostics.js";

/** 젠탑에서 실제로 찍힌 형태. */
function abiError(): NodeJS.ErrnoException {
  const error = new Error(
    "The module '/x/better_sqlite3.node' was compiled against a different Node.js version "
    + "using NODE_MODULE_VERSION 147. This version of Node.js requires NODE_MODULE_VERSION 127. "
    + "Please try re-compiling or re-installing the module",
  ) as NodeJS.ErrnoException;
  error.code = "ERR_DLOPEN_FAILED";
  return error;
}

describe("native ABI diagnostics", () => {
  test("두 ABI 를 순서대로 구분한다 — 앞이 컴파일 대상, 뒤가 런타임 요구", () => {
    const parsed = parseNativeAbiFailure(abiError().message);
    // 라벨이 뒤집히면 "무엇을 rebuild 해야 하는지"가 반대로 읽힌다.
    assert.equal(parsed.compiledFor, 147);
    assert.equal(parsed.runtimeRequires, 127);
  });

  test("숫자가 하나뿐이면 컴파일 대상으로 보고 런타임은 현재 값을 쓴다", () => {
    const parsed = parseNativeAbiFailure("needs NODE_MODULE_VERSION 137", "115");
    assert.equal(parsed.compiledFor, 137);
    assert.equal(parsed.runtimeRequires, 115);
  });

  test("code 가 없어도 메시지로 ABI 실패를 잡는다", () => {
    assert.equal(isNativeAbiFailure(abiError()), true);
    assert.equal(isNativeAbiFailure(new Error("requires NODE_MODULE_VERSION 127")), true);
    // 무관한 오류를 ABI 실패로 오인하면 진짜 원인이 가려진다.
    assert.equal(isNativeAbiFailure(new Error("SQLITE_CANTOPEN: unable to open database")), false);
    assert.equal(isNativeAbiFailure(undefined), false);
  });

  test("진단에는 두 버전과 조치가 모두 담긴다", () => {
    const text = describeNativeAbiFailure(abiError())!;
    assert.match(text, /Node ABI 불일치/);
    assert.match(text, /NODE_MODULE_VERSION 127/);   // 런타임
    assert.match(text, /NODE_MODULE_VERSION 147/);   // 컴파일 대상
    assert.match(text, /npm rebuild better-sqlite3/);
    // PM2 가 online 으로 보고해 실패가 감춰지는 것이 이 사고의 핵심이었다.
    assert.match(text, /wait_ready/);
  });

  test("ABI 실패가 아니면 null 을 돌려 원래 오류를 가리지 않는다", () => {
    assert.equal(describeNativeAbiFailure(new Error("disk full")), null);
    assert.equal(describeNativeAbiFailure(null), null);
  });
});
