import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const html = await readFile(new URL("./public/index.html", import.meta.url), "utf8");

test("dashboard serves pinned local UI assets", () => {
  assert.match(html, /href="\/assets\/tailwind\.css"/);
  assert.match(html, /src="\/assets\/alpine\.min\.js"/);
  assert.doesNotMatch(html, /cdn\.tailwindcss\.com|cdn\.jsdelivr\.net/);
});

test("Alpine initializes polling and SSE exactly once", () => {
  assert.match(html, /x-data="dashboard\(\)"/);
  assert.doesNotMatch(html, /x-init=/);
  assert.match(html, /sse\(\)\{if\(this\.eventSource\)return;/);
  assert.match(html, /if\(this\.activity\.some\(x=>x\.id===log\.id\)\)return;/);
  assert.doesNotMatch(html, /setTimeout\(\(\)=>this\.sse\(\)/);
});
