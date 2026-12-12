#!/usr/bin/env node
import { assertSafeTarget, loadConfig } from './config.mjs';
import { printConsole, writeReports } from './report.mjs';
import { loadRequirements, loadScenarios, runSuite, validate } from './suite.mjs';

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const val = (f) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};

if (has('--validate') || has('--list')) {
  const reqs = loadRequirements();
  const scs = loadScenarios();
  const problems = validate(reqs, scs);
  if (has('--list')) {
    console.log(`${reqs.length} requirements, ${scs.length} scenarios`);
    const covered = new Set(scs.flatMap((s) => s.reqs ?? []));
    for (const r of reqs) console.log(`  ${r.id.padEnd(8)} ${covered.has(r.id) ? 'covered    ' : 'NOT COVERED'} [${r.status}] ${r.rule}`);
  }
  if (problems.length) {
    console.error('INVALID:\n- ' + problems.join('\n- '));
    process.exit(2);
  }
  console.log('definitions valid');
  process.exit(0);
}

const cfg = loadConfig();
try {
  assertSafeTarget(cfg);
} catch (e) {
  console.error(e.message);
  process.exit(2);
}

console.log(`QA target: ${cfg.apiBase}  tenant: ${cfg.tenantId}  facility: ${cfg.facilityId}`);
try {
  const only = val('--only')?.split(',');
  const fuzzCount = Number(val('--fuzz') ?? 0);
  const seed = Number(val('--seed') ?? Date.now() % 100000);
  const fuzz = fuzzCount > 0 ? { count: fuzzCount, seed, only: has('--fuzz-only'), steps: Number(val('--steps') ?? 14) } : undefined;
  if (fuzz) console.log(`Random shop days: ${fuzzCount} x ${fuzz.steps} steps, seed ${seed} (replay with --seed ${seed})`);
  const run = await runSuite(cfg, { only, fuzz, onProgress: (m) => console.log(m) });
  const { text, sum } = printConsole(run);
  console.log(text);
  const file = writeReports(run, cfg.reportDir);
  console.log(`\nReport: ${file}`);
  process.exit(sum.fail + sum.error > 0 ? 1 : 0);
} catch (e) {
  console.error('QA run could not complete:', e.message);
  process.exit(3);
}
