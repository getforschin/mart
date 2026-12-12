// Target configuration + safety guard. The QA tool WRITES data (suppliers, products,
// purchases, sales, expenses), so it must never be pointed at a real shop by accident.

import { fileURLToPath } from 'node:url';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function loadConfig(env = process.env) {
  const cfg = {
    apiBase: (env.QA_API_BASE || 'http://localhost:3000').replace(/\/$/, ''),
    username: env.QA_USERNAME || 'admin',
    password: env.QA_PASSWORD || 'admin123',
    tenantId: env.QA_TENANT_ID || '00000000-0000-0000-0000-000000000001',
    facilityId: env.QA_FACILITY_ID || '00000000-0000-0000-0000-000000000002',
    adminUrl: (env.QA_ADMIN_URL || '').replace(/\/$/, ''),
    browserPath: env.QA_BROWSER || '/usr/bin/google-chrome',
    secondFacilityId: env.QA_SECOND_FACILITY_ID || '',
    // Comma separated hosts that are explicitly allowed to receive QA test data.
    allowedHosts: (env.QA_ALLOWED_HOSTS || '')
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean),
    reportDir: env.QA_REPORT_DIR || fileURLToPath(new URL('../reports/', import.meta.url)),
  };
  return cfg;
}

/** Throws when the target is not local and not explicitly allow-listed. */
export function assertSafeTarget(cfg) {
  const host = new URL(cfg.apiBase).hostname;
  if (LOCAL_HOSTS.has(host)) return;
  if (cfg.allowedHosts.includes(host)) return;
  throw new Error(
    `Refusing to run QA against "${host}". QA creates test suppliers, products, purchases, ` +
      `sales and expenses. Use a local/staging backend, or if this is a dedicated QA ` +
      `environment set QA_ALLOWED_HOSTS=${host}`,
  );
}
