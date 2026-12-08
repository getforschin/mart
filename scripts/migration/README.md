# Migration scripts

| Script | npm alias | Role |
|--------|-----------|------|
| `validate-exports.py` | `migrate:validate` | Header/row checks on stock, customers, sales exports |
| `dry-run.sh` | `migrate:dry-run` | validate → stock → customers → sales → accept |
| `run-acceptance.sh` | `migrate:accept` | SQL totals (docker `mart-postgres` or `DATABASE_URL`) |
| `acceptance-checks.sql` | (used by accept) | Metrics query |
| `parallel-check.sh` | `migrate:parallel-check` | Exit criteria + issue/signoff templates |
| `cutover.sh` | `migrate:cutover` | Final stock+customer import (`--yes` to skip prompt) |
| `stabilize-check.sh` | `migrate:stabilize-check` | Daily stabilize checklist + phase-2 order |

Docs: [`docs/migration/`](../../docs/migration/).
