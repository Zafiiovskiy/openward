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
- **UI:** reuse `app/components/ui/*`. Colours and type come from tokens via Tailwind classes (`bg-paper`, `text-muted`, `bg-bp`, …); never hard-code hex values.
- **One pattern per behaviour.** The same kind of interaction looks and behaves the same everywhere. Before building UI, use the existing piece; if none fits, extend it or add a new shared one, never a one-off copy.

  | Need | Use | Behaviour |
  |---|---|---|
  | Any pop-up | `UiDialog` (sizes sm, md, lg) | Title and close on top, actions bottom right, Cancel before the primary action |
  | A form in a pop-up | `UiFormDialog` | Submits on Enter and the primary button; form-level error as `UiAlert` at the top of the body |
  | "Are you sure?" | `await useConfirm().confirm({...})` | One sentence saying what happens and whether it can be undone; `danger` for destructive actions |
  | A PIN or signature | `UiPinStep` (built on `UiPinInput`) | Who is signing, then the code cells; submits on the last digit; a wrong PIN clears and refocuses |
  | Steps in a dialog | Same dialog, swap the body | "Назад" bottom left, Cancel and the step's primary action bottom right (see `AppSwitchUser`, `WardWriteOff`) |
  | A form field | `UiField` + `UiInput` / `UiSelect` / `UiStepper` / `UiPinInput` | Label above; help, then warning, then error under the control |
  | Form state and validation | `useForm(schema, …)` with the shared zod schema | The same schema validates in the browser and on the server |
  | Pick one of several | `UiChoiceCards`, or `UiOptionCard` in `UiCardGrid` | Even cards, one line per field |
  | Switch views or filters | `UiSegmented` | |
  | Rows of records | `UiDataTable` | Typed columns, cell slots, grouping, row links, its own sideways scroll |
  | Row actions | `UiMenu` ("…") | Destructive items in red and confirmed with `useConfirm` |
  | A value to copy once | `UiCopyField` | |
  | Search | `UiSearchInput` | |
  | Empty list or page | `UiEmptyState` | Says what to do next |

- **Feedback is always in the same place.** A problem with one field: under that field (`UiField` error). A problem with the whole form or action: `UiAlert` at the top of the form, dialog or page. Something finished: a toast (`useToast().success`), only for success, with the same verb as the button ("Списати 2 ампули" → "Списано 2 ампули"). Never show errors as toasts, and never several messages for one problem.
- **Even, responsive layouts:**
  - Cards and tiles in a set are all the same width and height. Lay them out with `UiCardGrid` (columns fill the width at a minimum card width, every row as tall as the tallest card) and use `UiOptionCard` / `UiChoiceCards` rather than hand-made grids.
  - Every line inside a card is one line (`truncate`); a description may take two (`line-clamp-2` with a two-line minimum height). The full text goes in `title` and the aria-label.
  - People appear as surname and first name (`displayName`) on cards, lists and the sidebar; the full name with patronymic belongs on the person's own page.
  - Flex and grid children that hold text get `min-w-0`. Nothing scrolls sideways except a table inside its own scroll box.
  - Check every new screen at 1440, about 1024, 768 and 390 px wide before calling it done.
- **Copy:** Ukrainian, sentence case, the verbs nurses use (Прийняти, Перевести, Виписати, Списати). Bed states always have words, not colour alone.
- **Accessibility:** real buttons and links, 44px targets, visible focus, aria-labels that read like a sentence.
