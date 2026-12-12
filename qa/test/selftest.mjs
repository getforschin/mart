// Proves the harness works: it must pass against a correct system and catch every injected bug.
import { loadConfig } from '../src/config.mjs';
import { BUGS, startMock } from '../src/mock-server.mjs';
import { runSuite, summarize } from '../src/suite.mjs';

async function runAgainst(bug) {
  const srv = await startMock({ bug });
  try {
    const cfg = { ...loadConfig(), apiBase: `http://127.0.0.1:${srv.port}`, adminUrl: null };
    const run = await runSuite(cfg, { fuzz: { count: 12, seed: 7, steps: 14 } });
    return { run, sum: summarize(run) };
  } finally {
    await srv.close();
  }
}

let failed = 0;
const clean = await runAgainst(null);
const cleanOk = clean.sum.fail === 0 && clean.sum.error === 0;
console.log(`${cleanOk ? 'ok  ' : 'FAIL'} correct system passes   (pass=${clean.sum.pass} gaps=${clean.sum.gap})`);
if (!cleanOk) {
  failed++;
  for (const r of clean.run.results)
    for (const c of r.checks) if (c.status === 'FAIL' || c.status === 'ERROR') console.log('     ', r.id, c.desc, c.expected, c.actual);
}

for (const bug of BUGS) {
  const { sum, run } = await runAgainst(bug);
  const caught = sum.fail + sum.error > 0;
  const first = run.results.flatMap((r) => r.checks).find((c) => c.status === 'FAIL' || c.status === 'ERROR');
  console.log(`${caught ? 'ok  ' : 'FAIL'} catches bug "${bug}"${first ? `  -> ${first.desc}` : ' (NOT DETECTED)'}`);
  if (!caught) failed++;
}

console.log(failed ? `\n${failed} self-test problem(s)` : '\nself-test passed: harness detects all injected bugs');
process.exit(failed ? 1 : 0);
