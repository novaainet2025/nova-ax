import Database from "better-sqlite3";
const NCO = new Database("/Users/nova-ai/project/nco/db/nco.db", { readonly: true });
const T = "team_gov-evolution-memory";
const rows = NCO.prepare(`
  SELECT id, status, assigned_to, date(created_at) d, created_at, completed_at
  FROM tasks WHERE team_id = ? ORDER BY created_at`).all(T);
console.log("per-day status:");
const byDay = {};
for (const r of rows) { (byDay[r.d] ||= []).push(r.status); }
for (const [d, s] of Object.entries(byDay)) {
  const c = s.filter(x => x === "completed").length, f = s.filter(x => x === "failed").length;
  console.log(`  ${d}  n=${s.length}  completed=${c} failed=${f} other=${s.length-c-f}  [${s.join(",")}]`);
}
const split = cut => {
  const g = rows.filter(r => r.created_at < cut), h = rows.filter(r => r.created_at >= cut);
  const rate = a => { const c=a.filter(x=>x.status==="completed").length, f=a.filter(x=>x.status==="failed").length;
    return { completed:c, failed:f, terminal:c+f, pct: c+f? +(100*c/(c+f)).toFixed(1) : null }; };
  return { cut, baseline: rate(g), current: rate(h) };
};
for (const cut of ["2026-07-28 00:00:00","2026-07-29 00:00:00","2026-07-30 00:00:00"]) {
  console.log(JSON.stringify(split(cut)));
}
console.log("failed task ids:", rows.filter(r=>r.status==="failed").map(r=>`${r.id}@${r.created_at}/${r.assigned_to}`).join("  "));
