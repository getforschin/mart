import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { summarize } from './suite.mjs';

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const fmt = (v) => (v === undefined ? '(not shown by app)' : typeof v === 'object' ? JSON.stringify(v) : String(v));

export function printConsole(run) {
  const sum = summarize(run);
  const out = [];
  for (const r of run.results) {
    const bad = r.checks.filter((c) => c.status !== 'PASS');
    out.push(`\n${bad.length ? '✗' : '✓'} ${r.id}  ${r.title ?? ''}  (${r.checks.length - bad.length}/${r.checks.length} checks ok)`);
    for (const c of bad) {
      out.push(`    ${c.status.padEnd(11)} ${c.desc}\n                expected: ${fmt(c.expected)}   actual: ${fmt(c.actual)}   [${(c.reqs ?? []).join(', ')}]`);
    }
    for (const n of r.notes) out.push(`    note: ${n}`);
  }
  out.push('\nRequirement coverage');
  for (const r of sum.reqRows) out.push(`  ${r.id.padEnd(8)} ${r.state.padEnd(38)} ${r.rule}`);
  out.push(`\nTOTAL  pass=${sum.pass}  fail=${sum.fail}  error=${sum.error}  gaps=${sum.gap}`);
  return { text: out.join('\n'), sum };
}

export function writeReports(run, dir) {
  const sum = summarize(run);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'latest.json'), JSON.stringify({ ...run, summary: sum }, null, 2));
  const color = { PASS: '#1a7f37', FAIL: '#cf222e', ERROR: '#cf222e', NOT_EXPOSED: '#9a6700', GAP: '#9a6700', 'NOT TESTED': '#6e7781' };
  const rows = sum.reqRows
    .map(
      (r) =>
        `<tr><td>${esc(r.id)}</td><td>${esc(r.area ?? '')}</td><td>${esc(r.rule)}</td><td style="color:${color[r.state.split(' ')[0]] ?? '#000'};font-weight:600">${esc(r.state)}</td><td>${esc(r.scenarios.join(', '))}</td></tr>`,
    )
    .join('');
  const details = run.results
    .map((r) => {
      const lines = r.checks
        .map(
          (c) =>
            `<tr><td style="color:${color[c.status]};font-weight:600">${c.status}</td><td>${esc(c.desc)}</td><td>${esc(fmt(c.expected))}</td><td>${esc(fmt(c.actual))}</td><td>${esc((c.reqs ?? []).join(', '))}</td></tr>`,
        )
        .join('');
      const notes = r.notes.map((n) => `<li>${esc(n)}</li>`).join('');
      return `<h3>${esc(r.id)} — ${esc(r.title ?? '')}</h3><table><tr><th>Result</th><th>Check</th><th>Expected</th><th>Actual</th><th>Requirements</th></tr>${lines}</table><ul>${notes}</ul>`;
    })
    .join('');
  const html = `<!doctype html><meta charset="utf-8"><title>Mart QA report</title>
<style>body{font:14px system-ui;margin:24px}table{border-collapse:collapse;margin:8px 0 16px}td,th{border:1px solid #d0d7de;padding:4px 8px;text-align:left}th{background:#f6f8fa}</style>
<h1>Mart QA report</h1><p>Run ${esc(run.runId)} · ${esc(run.finishedAt)} · pass ${sum.pass} · fail ${sum.fail} · error ${sum.error} · gaps ${sum.gap}</p>
<h2>Requirements</h2><table><tr><th>ID</th><th>Area</th><th>Rule</th><th>State</th><th>Scenarios</th></tr>${rows}</table>
<h2>Scenario details</h2>${details}`;
  writeFileSync(join(dir, 'latest.html'), html);
  return join(dir, 'latest.html');
}
