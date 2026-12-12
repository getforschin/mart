import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { ApiClient } from './client.mjs';
import { runScenario } from './runner.mjs';
import { runUiScenarios } from './ui.mjs';
import { generateScenario } from './fuzz.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

function loadYamlDir(dir) {
  const out = [];
  for (const f of readdirSync(join(root, dir)).sort()) {
    if (!/\.ya?ml$/.test(f)) continue;
    const doc = yaml.load(readFileSync(join(root, dir, f), 'utf8'));
    out.push(...(Array.isArray(doc) ? doc : [doc]));
  }
  return out;
}

export const loadRequirements = () => loadYamlDir('requirements');
export const loadScenarios = () => loadYamlDir('scenarios');

/** Static validation: every scenario must reference known requirements. */
export function validate(requirements, scenarios) {
  const problems = [];
  const ids = new Set(requirements.map((r) => r.id));
  if (ids.size !== requirements.length) problems.push('duplicate requirement ids');
  for (const s of scenarios) {
    if (!s.id) problems.push('scenario without id');
    for (const r of s.reqs ?? []) if (!ids.has(r)) problems.push(`${s.id}: unknown requirement ${r}`);
    if (!Array.isArray(s.steps) || s.steps.length === 0) problems.push(`${s.id}: no steps`);
  }
  return problems;
}

export async function runSuite(cfg, { only, onProgress, fuzz } = {}) {
  const requirements = loadRequirements();
  let scenarios = loadScenarios();
  if (only) scenarios = scenarios.filter((s) => only.some((o) => s.id === o || (s.area ?? '') === o));
  if (fuzz?.count) {
    scenarios = fuzz.only ? [] : scenarios;
    for (let i = 0; i < fuzz.count; i += 1) scenarios.push(generateScenario(fuzz.seed, i, fuzz.steps ?? 14));
  }
  const problems = validate(requirements, scenarios);
  if (problems.length) throw new Error(`Invalid QA definitions:\n- ${problems.join('\n- ')}`);

  const api = new ApiClient(cfg);
  await api.login();
  const runId = Date.now().toString(36);
  const results = [];
  for (const sc of scenarios) {
    onProgress?.(`running ${sc.id} ${sc.title ?? ''}`);
    results.push(await runScenario(api, cfg, sc, runId));
  }
  if (cfg.adminUrl && !only) {
    onProgress?.('running UI-01 admin portal in a real browser');
    results.push(await runUiScenarios(api, cfg, runId));
  }
  return { runId, finishedAt: new Date().toISOString(), requirements, results };
}

/** Roll scenario checks up to requirement level. */
export function summarize({ requirements, results }) {
  const byReq = new Map(requirements.map((r) => [r.id, { ...r, pass: 0, fail: 0, error: 0, gap: 0, scenarios: new Set() }]));
  let pass = 0,
    fail = 0,
    error = 0,
    gap = 0;
  for (const res of results) {
    for (const c of res.checks) {
      if (c.status === 'PASS') pass++;
      else if (c.status === 'FAIL') fail++;
      else if (c.status === 'ERROR') error++;
      else gap++;
      for (const rid of c.reqs ?? []) {
        const r = byReq.get(rid);
        if (!r) continue;
        r.scenarios.add(res.id);
        if (c.status === 'PASS') r.pass++;
        else if (c.status === 'FAIL') r.fail++;
        else if (c.status === 'ERROR') r.error++;
        else r.gap++;
      }
    }
  }
  const reqRows = [...byReq.values()].map((r) => ({
    ...r,
    scenarios: [...r.scenarios],
    state:
      r.fail + r.error > 0
        ? 'FAIL'
        : r.gap > 0
          ? 'GAP'
          : r.pass > 0
            ? r.status === 'needs-decision'
              ? 'PASS (rule still needs owner decision)'
              : 'PASS'
            : 'NOT TESTED',
  }));
  return { pass, fail, error, gap, reqRows };
}
