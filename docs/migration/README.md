# Legacy → Mart migration kit

Operationalize the cutover from the live legacy retail system into Mart.

```mermaid
flowchart LR
  oldSys[LegacySystem]
  exports[Excel_CSV_Exports]
  validate[migrate_validate]
  importScripts[Import_Scripts]
  api[Postgres_API]
  pos[POS_SQLite]
  oldSys --> exports --> validate --> importScripts --> api
  api -->|sync_pull| pos
```

## Documents (phases)

| Doc | Phase |
|-----|-------|
| [00-feature-inventory.md](00-feature-inventory.md) | Must / Nice / Drop + export list |
| [01-column-map.md](01-column-map.md) | Legacy columns → Mart fields |
| [02-dry-run.md](02-dry-run.md) | Import order + acceptance |
| [03-parallel-run.md](03-parallel-run.md) | Training week |
| [04-cutover.md](04-cutover.md) | Go-live night |
| [05-stabilize.md](05-stabilize.md) | 2-week watch + phase 2 |
| [DRY_RUN_STATUS.md](DRY_RUN_STATUS.md) | Latest validation + Railway baseline |

## npm commands

| Command | Purpose |
|---------|---------|
| `npm run migrate:validate -- --stock … --customers … --sales …` | Check export headers/rows |
| `npm run migrate:dry-run -- …` | Validate + import stock→customers→sales |
| `npm run migrate:accept` | SQL acceptance totals |
| `npm run migrate:parallel-check` | Parallel-run exit checklist |
| `npm run migrate:cutover -- …` | Final stock+customer import helper |
| `npm run migrate:stabilize-check` | Stabilize checklist |

Underlying importers remain:

- `npm run import:stock` / `import:stock:railway-api`
- `python3 scripts/push-customers-to-railway.py`
- `npm run import:sales` / `import:sales:railway-api`
