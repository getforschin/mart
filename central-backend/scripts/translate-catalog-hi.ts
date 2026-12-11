/**
 * Batch translate product catalog fields to Hindi via Gemini Flash.
 *
 * Usage (from central-backend):
 *   GEMINI_API_KEY=... npx ts-node --transpile-only scripts/translate-catalog-hi.ts
 *   GEMINI_API_KEY=... npx ts-node --transpile-only scripts/translate-catalog-hi.ts --force --limit=20
 */
import 'reflect-metadata';
import dotenv from 'dotenv';
import { initializeDatabase } from '../src/core/database/data-source';
import { catalogLocaleService } from '../src/core/services/catalog-locale.service';

dotenv.config({ override: true });

const DEMO_TENANT = '00000000-0000-0000-0000-000000000001';

async function main(): Promise<void> {
  const force = process.argv.includes('--force');
  const limitArg = process.argv.find((a) => a.startsWith('--limit='));
  const limit = limitArg ? Number(limitArg.split('=')[1]) : 50;
  const tenantArg = process.argv.find((a) => a.startsWith('--tenant='));
  const tenantId = tenantArg?.split('=')[1]?.trim() || process.env.TENANT_ID || DEMO_TENANT;

  await initializeDatabase();
  const result = await catalogLocaleService.translateTenantCatalog(tenantId, { force, limit });
  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
