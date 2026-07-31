/**
 * Live inference probe for the nova-cli advertised default model surface.
 *
 * Every receipt in the output is produced by spawning the real provider CLI and
 * matching a sentinel that only a live model response can contain. Nothing here
 * reads a cached snapshot, a work log, or an LLM's self-report.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const SENTINEL = 'NOVA-AX-LIVE-PROBE-OK';
const PROMPT = `Reply with exactly ${SENTINEL} and nothing else.`;
const OUTPUT_LIMIT = 64 * 1024;

/** The default model each provider advertises as its primary selection. */
const TARGETS = [
  { selection: 'ollama:qwen3:14b', provider: 'ollama', model: 'qwen3:14b',
    program: 'ollama', args: ['run', 'qwen3:14b', PROMPT], timeoutMs: 180_000 },
  { selection: 'opencode/ling-3.0-flash-free', provider: 'opencode', model: 'opencode/ling-3.0-flash-free',
    program: 'opencode', args: ['run', '--pure', '--model', 'opencode/ling-3.0-flash-free', PROMPT], timeoutMs: 240_000 },
  { selection: 'claude-code:haiku', provider: 'claude-code', model: 'haiku',
    program: 'claude', args: ['--model', 'haiku', '--dangerously-skip-permissions', '-p', PROMPT, '--output-format', 'text'], timeoutMs: 240_000 },
  { selection: 'cursor-agent:gpt-5.6', provider: 'cursor-agent', model: 'gpt-5.6',
    program: 'cursor-agent', args: ['-p', '--output-format', 'text', '--mode', 'ask', '--trust', '--model', 'gpt-5.6', PROMPT], timeoutMs: 240_000 },
];

const probe = (target) => new Promise((done) => {
  const startedAt = Date.now();
  let stdout = '';
  let stderr = '';
  let timedOut = false;
  let child;
  try {
    child = spawn(target.program, target.args, { stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  } catch (error) {
    done({ ...target, spawned: false, sentinelMatched: false, error: String(error?.message || error) });
    return;
  }
  const cap = (current, chunk) => (current + chunk.toString('utf8')).slice(-OUTPUT_LIMIT);
  child.stdout.on('data', (chunk) => { stdout = cap(stdout, chunk); });
  child.stderr.on('data', (chunk) => { stderr = cap(stderr, chunk); });
  const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, target.timeoutMs);
  child.on('error', (error) => {
    clearTimeout(timer);
    done({ ...target, spawned: false, sentinelMatched: false, error: String(error?.message || error) });
  });
  child.on('close', (code) => {
    clearTimeout(timer);
    const combined = `${stdout}${stderr}`;
    done({
      selection: target.selection,
      provider: target.provider,
      model: target.model,
      command: `${target.program} ${target.args.join(' ')}`,
      spawned: true,
      exitCode: code,
      timedOut,
      durationMs: Math.max(Date.now() - startedAt, 1),
      sentinelMatched: combined.includes(SENTINEL),
      responseSha256: createHash('sha256').update(combined).digest('hex'),
      responseBytes: Buffer.byteLength(combined, 'utf8'),
      responseExcerpt: combined.replace(/\s+/g, ' ').trim().slice(0, 400),
      observedAt: new Date().toISOString(),
    });
  });
});

const receipts = [];
for (const target of TARGETS) {
  const receipt = await probe(target);
  receipts.push(receipt);
  console.error(`[probe] ${receipt.selection} matched=${receipt.sentinelMatched} exit=${receipt.exitCode ?? 'n/a'} ${receipt.durationMs ?? 0}ms`);
}

const verified = receipts.filter((r) => r.sentinelMatched);
const report = {
  sentinel: SENTINEL,
  prompt: PROMPT,
  generatedAt: new Date().toISOString(),
  totals: { probed: receipts.length, liveReceipts: verified.length, failed: receipts.length - verified.length },
  receipts,
};
const outPath = resolve(evidenceDir, 'live-model-receipts.json');
writeFileSync(outPath, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.totals));
process.exit(verified.length > 0 ? 0 : 1);
