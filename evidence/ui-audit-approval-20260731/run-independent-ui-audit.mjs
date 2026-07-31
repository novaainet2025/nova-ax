// Independent UI audit probe — org_ui-inspection / team_ui-audit-approval
// Machine-produced evidence only. No self-reported claims.
// Target: live NCO dashboard at http://127.0.0.1:5173/
import { chromium } from '/Users/nova-ai/project/nco-dashboard/node_modules/playwright/index.mjs';
import { createHash } from 'node:crypto';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = '/Users/nova-ai/project/nova-ax/evidence/ui-audit-approval-20260731';
const TARGET = process.env.UI_TARGET || 'http://127.0.0.1:5173/';
mkdirSync(OUT, { recursive: true });

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const started = Date.now();
const viewports = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'tablet-1024', width: 1024, height: 768 },
  { name: 'mobile-390', width: 390, height: 844 },
];

const report = {
  probe: 'independent-ui-audit-approval',
  version: '1.0',
  target: TARGET,
  startedAt: new Date(started).toISOString(),
  httpObservation: null,
  viewports: [],
  accessibility: null,
  keyboard: null,
  consoleErrors: [],
  pageErrors: [],
  screenshots: [],
  checks: {},
};

// 1) Raw HTTP observation (independent of the browser)
const res = await fetch(TARGET, { headers: { 'User-Agent': 'Nova-AX-UI-Audit/1.0' } });
const htmlBody = Buffer.from(await res.arrayBuffer());
report.httpObservation = {
  status: res.status,
  contentType: res.headers.get('content-type'),
  bytes: htmlBody.byteLength,
  bodySha256: sha256(htmlBody),
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: viewports[0] });
const page = await context.newPage();
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 400)); });
page.on('pageerror', (e) => report.pageErrors.push(String(e).slice(0, 400)));

// The dashboard keeps live WebSocket/SSE connections open, so `networkidle`
// never settles. Wait for DOM + an actually-rendered body instead.
await page.goto(TARGET, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForFunction(
  () => document.body && (document.body.innerText || '').trim().length > 50,
  null,
  { timeout: 45000 }
);
await page.waitForTimeout(2500);

// 2) Per-viewport render + screenshot + layout overflow measurement
for (const vp of viewports) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await page.waitForTimeout(700);
  const file = join(OUT, `ui-audit-${vp.name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  const png = readFileSync(file);
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    visibleText: (document.body.innerText || '').trim().length,
    elementCount: document.querySelectorAll('*').length,
    interactive: document.querySelectorAll('button,a[href],input,select,textarea,[role="button"],[tabindex]').length,
  }));
  const horizontalOverflowPx = Math.max(0, metrics.scrollWidth - metrics.clientWidth);
  report.viewports.push({ ...vp, ...metrics, horizontalOverflowPx });
  report.screenshots.push({ name: vp.name, path: file, bytes: png.byteLength, sha256: sha256(png) });
}

await page.setViewportSize(viewports[0]);
await page.waitForTimeout(500);

// 3) Accessibility probe (DOM-derived, machine-measured)
report.accessibility = await page.evaluate(() => {
  const vis = (el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  };
  const accName = (el) =>
    (el.getAttribute('aria-label') || '').trim() ||
    (el.getAttribute('title') || '').trim() ||
    (el.innerText || '').trim() ||
    (el.getAttribute('aria-labelledby') ? 'labelledby' : '') ||
    (el.querySelector('img[alt]')?.getAttribute('alt') || '').trim();

  const controls = [...document.querySelectorAll('button,[role="button"],a[href]')].filter(vis);
  const unnamed = controls.filter((el) => accName(el).length === 0);
  const imgs = [...document.querySelectorAll('img')].filter(vis);
  const imgsNoAlt = imgs.filter((el) => !el.hasAttribute('alt'));
  const fields = [...document.querySelectorAll('input:not([type=hidden]),select,textarea')].filter(vis);
  const fieldsNoLabel = fields.filter((el) => {
    if ((el.getAttribute('aria-label') || '').trim()) return false;
    if (el.getAttribute('aria-labelledby')) return false;
    if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) return false;
    return !el.closest('label');
  });
  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(vis);
  const levels = headings.map((h) => Number(h.tagName[1]));
  let headingSkips = 0;
  for (let i = 1; i < levels.length; i++) if (levels[i] - levels[i - 1] > 1) headingSkips++;

  return {
    lang: document.documentElement.getAttribute('lang'),
    title: document.title,
    hasViewportMeta: !!document.querySelector('meta[name="viewport"]'),
    landmarks: document.querySelectorAll('main,nav,header,footer,aside,[role="main"],[role="navigation"]').length,
    controlsTotal: controls.length,
    controlsWithoutAccessibleName: unnamed.length,
    controlsWithoutAccessibleNameSamples: unnamed.slice(0, 5).map((el) => el.outerHTML.slice(0, 120)),
    imagesTotal: imgs.length,
    imagesWithoutAlt: imgsNoAlt.length,
    formFieldsTotal: fields.length,
    formFieldsWithoutLabel: fieldsNoLabel.length,
    headingCount: headings.length,
    headingLevelSkips: headingSkips,
  };
});

// 4) Keyboard reachability probe (real Tab key presses)
const seen = [];
for (let i = 0; i < 25; i++) {
  await page.keyboard.press('Tab');
  const info = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return null;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return {
      tag: el.tagName.toLowerCase(),
      visible: r.width > 0 && r.height > 0,
      hasFocusRing: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth || '0') > 0,
    };
  });
  if (info) seen.push(info);
}
const focusFile = join(OUT, 'ui-audit-keyboard-focus.png');
await page.screenshot({ path: focusFile });
const focusPng = readFileSync(focusFile);
report.screenshots.push({ name: 'keyboard-focus', path: focusFile, bytes: focusPng.byteLength, sha256: sha256(focusPng) });
report.keyboard = {
  tabPresses: 25,
  focusedElements: seen.length,
  distinctTags: [...new Set(seen.map((s) => s.tag))],
  focusedButInvisible: seen.filter((s) => !s.visible).length,
  withVisibleFocusRing: seen.filter((s) => s.hasFocusRing).length,
};

await browser.close();

// 5) Deterministic pass/fail checks — these decide the audit verdict
const a = report.accessibility;
report.checks = {
  httpOk: report.httpObservation.status === 200,
  htmlDelivered: /text\/html/i.test(report.httpObservation.contentType || ''),
  renders: report.viewports.every((v) => v.visibleText > 50 && v.elementCount > 50),
  noPageErrors: report.pageErrors.length === 0,
  langDeclared: !!a.lang,
  titlePresent: (a.title || '').length > 0,
  viewportMetaPresent: a.hasViewportMeta,
  landmarksPresent: a.landmarks > 0,
  allControlsNamed: a.controlsWithoutAccessibleName === 0,
  allImagesHaveAlt: a.imagesWithoutAlt === 0,
  allFieldsLabelled: a.formFieldsWithoutLabel === 0,
  noHeadingLevelSkips: a.headingLevelSkips === 0,
  noHorizontalOverflowMobile:
    (report.viewports.find((v) => v.name === 'mobile-390')?.horizontalOverflowPx ?? 999) === 0,
  keyboardReachable: report.keyboard.focusedElements > 0,
};
report.passedChecks = Object.values(report.checks).filter(Boolean).length;
report.totalChecks = Object.keys(report.checks).length;
report.failedChecks = Object.entries(report.checks).filter(([, v]) => !v).map(([k]) => k);
report.durationMs = Date.now() - started;
report.finishedAt = new Date().toISOString();

const reportPath = join(OUT, 'ui-audit-approval-report.json');
writeFileSync(reportPath, JSON.stringify(report, null, 2));
console.log(JSON.stringify({
  reportPath,
  reportSha256: sha256(readFileSync(reportPath)),
  passedChecks: report.passedChecks,
  totalChecks: report.totalChecks,
  failedChecks: report.failedChecks,
  durationMs: report.durationMs,
}, null, 2));
