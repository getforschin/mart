# Mart QA — independent, requirements-based testing

This tool **never reads or imports app code**. It only:

1. reads plain-language rules from `requirements/*.yaml`,
2. plays business stories from `scenarios/*.yaml` through the public REST API,
3. compares what the app reports with
   - the **hand-calculated numbers** written in each scenario (`expect:`), and
   - an **independent reference ledger** (`src/ledger.mjs`) that re-does the bookkeeping,
   - plus always-true rules (stock history adds up, supplier ledger = supplier list, no negative stock/due).

## Run

```bash
# from the repo root
npm run qa:selftest                 # proves the harness catches bugs (no server needed)
npm run qa                          # runs everything against QA_API_BASE (default http://localhost:3000)
node qa/src/run.mjs --only SC-01    # one scenario
node qa/src/run.mjs --list          # requirements and coverage
node qa/src/run.mjs --validate      # check YAML only
```

Environment variables:

| Variable | Default |
|---|---|
| `QA_API_BASE` | `http://localhost:3000` |
| `QA_USERNAME` / `QA_PASSWORD` | `admin` / `admin123` |
| `QA_TENANT_ID` | demo tenant `00000000-…0001` |
| `QA_FACILITY_ID` | demo store `00000000-…0002` |
| `QA_ALLOWED_HOSTS` | empty — non-local hosts are **refused** unless listed |

Reports: `qa/reports/latest.html` and `latest.json`. Exit code is non-zero on any FAIL/ERROR.

## Safety

QA creates real rows (suppliers, products, purchases, sales, expenses) named `QA-<runid>-…`.
Run it against a local or staging backend with its own database, never the shop's live data.
Remote hosts are blocked unless you add them to `QA_ALLOWED_HOSTS`.
Numbers are measured as before/after differences, so a non-empty QA database is fine.

## Result words

- `PASS` — app agrees with the requirement.
- `FAIL` — app disagrees; expected vs actual are printed.
- `ERROR` — a step could not run (e.g. the API returned 500).
- `NOT_EXPOSED` / `GAP` — the app does not show this figure at all (e.g. profit based on cost of goods sold).
- `needs-decision` requirements — the rule is ambiguous; the owner must decide, then change it to `agreed`.

## Adding a rule or scenario

1. Add the rule to `requirements/*.yaml` with a new ID.
2. Write a scenario: setup (suppliers/items), steps, and the answer **you calculated by hand**.
3. Step kinds: `purchase`, `sale`, `return`, `pay_supplier`, `expense`, `dump`, `expect_error`.
   When an item has several batches in stock, a `sale`/`dump` must name the batch: `lot: "<cost>|<mrp>"`.
4. `npm run qa:validate`, then `npm run qa:selftest`.

Tip: never copy an expected number from the app — that defeats the purpose.

## Before every deploy (Phase 5)

```bash
QA_API_BASE=http://localhost:3000 QA_ADMIN_URL=http://localhost:5173 npm run qa:predeploy
```

Runs, in order: definitions valid, harness self-test (checker must catch 22 planted bugs, including the fully-returned-sale
double count), backend health, all requirement scenarios, admin-UI check, and N random shop days
(`QA_FUZZ_DAYS`, default 20; `QA_SEED`, default = day of year, so a new mix each day; a failing day prints its seed
so `--seed S --fuzz-only` replays it). Open `qa/reports/latest.html` for the report. Exit code is non-zero on any failure,
so it can gate a deploy script or CI. Point it at a local or staging backend only.
