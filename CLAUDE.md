# OpenWard: notes for coding agents

Read `docs/DESIGN.md` (decisions) and `design-system/project/README.md` (visual rules) before larger changes.

## Commands
- `npm run dev`: dev server on :3000 (set `NUXT_DEMO=1` in `.env` for the invented ward)
- `npm run check`: typecheck, lint, tests. Must pass before you say you're done.
- `npm run tokens`: regenerate `app/assets/css/tokens.css` after changing `design-system/project/tokens.json`

## Rules
- **No real patient data** anywhere in the repo. Invented names only.
- **Layers:** `server/api/*` routes use `defineApi` (zod-validated input) and only call `server/services/*`. Services take a `Db` and contain all logic; test them with an in-memory database (`openDb(':memory:')`).
- **Typed end to end:** shared types live in `shared/`; ids are branded (`shared/ids.ts`, `newId('patient')`). Don't use `any`.
- **Migrations only add**, in `server/db/migrations/`, registered in its `index.ts`; update `server/db/schema.ts` to match.
- **Append-only:** `administrations` and `stock_movements` are never updated or deleted (database triggers enforce it). Corrections are new rows.
- **Custom fields:** anything that isn't joined, constrained, summed or part of the journal goes in a table's `fields` JSON column, not a new column.
- **UI:** reuse `app/components/ui/*` (DataTable, Dialog, Button, Segmented, SearchInput, Badge, EmptyState). Colours and type come from tokens via Tailwind classes (`bg-paper`, `text-muted`, `bg-bp`, …); never hard-code hex values.
- **Copy:** Ukrainian, sentence case, the verbs nurses use (Прийняти, Перевести, Виписати, Списати). Bed states always have words, not colour alone.
- **Accessibility:** real buttons and links, 44px targets, visible focus, aria-labels that read like a sentence.
