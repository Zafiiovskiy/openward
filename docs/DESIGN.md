# OpenWard: design

Status: first version in development. The screens are designed (see `design-system/` and the design canvases); the code is being built step by step.

OpenWard is a small, open-source tool for one hospital ward. It shows which beds are taken and by whom, lets nurses write off the drugs they give in a few clicks instead of a paper journal, and totals the ward's drug movement at month end. It runs as one container on a server inside the hospital.

## 1. Background

OpenWard started from conversations with staff of a paediatric ward in a Ukrainian hospital. What they asked for:

- **Bed board.** Doctors see which beds are occupied and by whom.
- **Drug write-offs.** Today a nurse writes every ampoule and tablet into a paper journal by hand: surname, history number, drug, quantity, date, signature. In OpenWard she clicks the occupied bed, the patient details are already there, and she picks the drug and quantity.
- **Month-end report.** The program totals the month's drug movement and shows what is left in the ward's stock, instead of copying journals into a table by hand.
- **Later:** a patient profile and reminders for treatment stages.

Constraints:

- **Patient data stays inside the hospital.** No cloud hosting of patient data.
- **Very simple interface.** "A drawn bed, click, a small window."
- **Nurses work from the central PC** at the nurse station, not at the bedside.
- **The hospital's medical information system stays.** OpenWard sits next to it (in Ukraine, for example Helsi) and doesn't depend on it. Integration may come later.
- **No treatment data for now.** The write-off record is not a clinical medication chart.

## 2. Hardware and hosting

A suggested setup for one ward. Any small x86 machine that runs Docker will do.

| Item | Example | Why |
|---|---|---|
| Server | Mini PC with 16 GB RAM, 500 GB SSD (e.g. Beelink Mini S13) | Low power, runs for hours on a UPS |
| UPS | 1200VA line-interactive (e.g. APC Back-UPS 1200VA) | Power cuts and voltage swings |
| Backup NAS | 2-bay NAS with mirrored drives and Btrfs snapshots (e.g. Synology DS223j) | Copies the database continuously; snapshots the server can't delete |

## 3. Stack

One container, one URL, one data folder.

| Layer | Choice |
|---|---|
| App | Nuxt 4 on Node 24 in SPA mode (no server rendering): Vue UI plus Nitro as a regular long-running Node server, in one build |
| Database | SQLite (better-sqlite3) with Kysely; table types in `server/db/schema.ts` |
| Validation | zod. The same schemas validate forms, the REST API and MCP tools |
| UI | Tailwind v4 themed from `design-system/project/tokens.json`, Reka UI for accessible dialogs and menus, Lucide icons, IBM Plex Sans self-hosted |
| Backups | Litestream inside the container, streaming every change to a NAS |
| Agents | MCP endpoint at `/mcp` (`@modelcontextprotocol/sdk`, streamable HTTP) |
| Licence | MIT |

```
docker run -d --name openward --restart unless-stopped \
  -p 3000:3000 -v /srv/openward:/data ghcr.io/<owner>/openward:latest
```

- The container starts with `litestream replicate -exec "node .output/server/index.mjs"`.
- Everything lives in `/data`: database, uploads, certificates.
- First visit shows a setup screen: create the admin, then wards, rooms, beds and users.
- HTTPS on the hospital network: a real subdomain pointing at the server's local IP, with a Let's Encrypt certificate obtained through a DNS challenge. Plain HTTP only on a developer's machine.
- Updates (`docker/update.sh`, [UPDATES.md](UPDATES.md)): the server pulls a new release at night, copies the database, tries the upgrade on a second copy, switches, and goes back to the previous version on the same database if `/api/health` doesn't answer. Migrations only add, so the previous version runs on the upgraded database. Later, an "Update" button for the sysadmin (`--check` and `data/updates/status` are there for it).

**Why SQLite:** one ward makes a few thousand writes a day. A single file means nothing to install, and tests get a fresh database in milliseconds. Kysely keeps queries portable if a move to Postgres is ever needed.

**Not chosen:** PocketBase. Simpler to start, but business logic and MCP tools would live in its limited hooks.

## 4. Access

One URL, three ways in:

```
/         UI for nurses and doctors    session cookie
/api/...  REST (the web app, apps)     session cookie, or Bearer ows_… (an app's session), or Bearer ow_… (API key)
/mcp      Claude Code, Claude Desktop  Bearer ow_… (API keys only)
```

A native app (a phone, a ward tablet) signs in like the web app and gets its session as a token instead of a cookie, with the same idle lock, expiry and PIN limits: see [CLIENTS.md](CLIENTS.md).

- Staff log in with username and password. On the shared nurse-station PC they switch user with a short PIN.
- API tokens are created on the admin page, stored hashed, and carry scopes, for example `stock:read`, `administrations:write`, `patients:read`, `schema:write`.
- Every API and MCP call is written to the audit log: who, which token, what was read or changed.

**Patient data and Claude.** Anything Claude reads through the API or MCP is sent to Anthropic. Fields marked `personal` are only returned to tokens with `patients:read`, which is not given to tokens used with Claude. Claude works with stock, reports and anonymised beds.

## 5. Data model

### Core objects

```
Ward ──< Room ──< Bed
Patient ──< Admission (one stay) >── Bed (current)
Admission ──< Administration >── Drug
Administration ──1:1── StockMovement (write_off)
Drug ──< StockMovement (received, write_off, return, correction)
```

Only ids, foreign keys and identifiers are columns (plus the times and quantities the journal and stock are built on). Everything else is a custom field, set up per clinic from a template and changed in Settings › Поля.

| Object | Core columns | Custom field examples |
|---|---|---|
| Ward, Room, Bed | id, parent, name, sort order, active, layout | isolation room, oxygen, bed type |
| Patient | id, history number, surname, first name | patronymic, date of birth, age (computed), parent's phone, allergies |
| Admission | id, patient, bed, status, admitted at, discharged at | planned discharge, diagnosis, protocol, block day, weight, central line |
| Drug | id, name, unit, minimum stock, controlled, active | dosage and form, source |
| Administration | id, admission, bed (copied), drug, quantity, unit, given at, recorded at, given by, recorded by, corrects | batch, source of the dose, comment |
| StockMovement | id, drug, quantity, type, administration, user, time | batch, supplier, comment |

- **Patient vs Admission.** Diagnosis, protocol and treatment block belong to the stay, not the person.
- **Administration is the write-off.** Saving one creates its stock movement in the same transaction.
- **The journal is append-only.** Administrations and stock movements are never edited or deleted. A mistake gets a correction entry that points to the original and states a reason.
- **`given_at` and `recorded_at` are separate,** because nurses often record at the end of a shift.
- **Signature:** the logged-in user, confirmed with their PIN.
- **Month-end report:** a sum over the stock ledger, laid out like the Word table the head nurse submits today.
- **Stock may go below zero.** A write-off is never refused for an empty shelf: the dose was given, and the journal records what happened. A negative balance shows the drug as out, and a recount puts the books right.
- **A drug's unit can be changed after it has history.** It is a correction of how the drug is written down, not a new drug; past quantities keep their numbers.

### IDs and types

- Prefixed, time-sortable IDs: `pat_…`, `adm_…`, `bed_…`, `drg_…` (UUIDv7 or ULID underneath).
- Branded TypeScript types (`PatientId`, `BedId`) so one can't be passed for another.
- Custom field values are `Record<string, FieldValue>`, checked at runtime by the compiled zod schema.

## 6. Custom fields

Admins and agents add fields to patient, admission, bed, room, drug and stock movement records, without migrations.

```ts
// shared/fields/types.ts
type FieldDef = {
  key: string                    // snake_case, never changes
  object: 'patient' | 'admission' | 'drug'
  label: string
  help: string | null
  type: 'text' | 'longtext' | 'number' | 'boolean' | 'date' | 'select' | 'multiselect' | 'computed'
  options: { value: string; label: string; archived?: boolean }[]
  rules: { min?; max?; integer?; unit?; maxLength?; notFuture? }
  required: boolean
  requiredWhen: Condition | null
  visibleWhen: Condition | null
  compute: { fn: 'age_years' | 'bsa_m2' | 'days_since'; from: string[] } | null
  section: string                // block on the record's page
  showInList: boolean            // column in the patients list, or line under a drug's name
  askOnAdmit: boolean            // in the admission dialog (required fields always are)
  personal: boolean              // never sent to AI-tool tokens or written to logs
  archived: boolean
}
```

### Stay statuses

A stay moves through statuses the clinic configures, like a booking's: each has a label, a colour, how the bed looks on the board (normal, isolation, hatched), the statuses that may follow it, and whether it ends the stay (discharge, transfer out). Exactly one is the starting status. Changing status is checked against the allowed next steps; an ending status closes the stay and frees the bed.

### Templates

A clinic starts from a template (chosen at first setup, or applied later in Settings): fields and statuses for a kind of ward. Applying adds only what is missing, matched by key. Templates are data in `server/services/templates.ts`; a new specialty is a new entry, not new code.

### Conditions

A small JSON language, never code, evaluated the same way in the browser and on the server:

```json
{ "all": [
  { "field": "diagnosis", "in": ["ALL", "AML"] },
  { "field": "drug.is_opioid", "eq": true }
] }
```

- Operators: `eq neq in notIn gt gte lt lte empty notEmpty`, combined with `all`, `any`, `not`.
- A path may reach one related object (`drug.`, `admission.`, `bed.`, `patient.`) and no further.
- A hidden field is not required, and its value is cleared on save.

### Storage and changes

- Each table has a `fields` JSON column; definitions live in `field_defs`, statuses in `statuses`. No EAV table.
- A field nobody filled in is stored as null, so a "no" is always someone's answer.
- Fields marked `indexed` get an expression index on `json_extract(fields, '$.key')`.
- Keys and types never change. To change a type, create a new field and archive the old one.
- Options are archived, not deleted.
- Tighter rules apply to new writes. Existing records that fail are flagged "needs update".
- Every definition change is audited.

### One engine

```
shared/fields/    compile(defs) → zod schema + isVisible() + isRequired()
server/services/  all business logic
server/api/       thin Nitro routes  ┐ same zod input schemas,
server/mcp/       thin MCP tools     ┘ so REST and MCP can't drift
```

MCP tools for configuration: `describe_object`, `create_field`, `update_field`, `archive_field`, `preview_field_change` (dry run: how many records would fail or lose a value), `set_layout` (field order per object and context, such as the admission form or the bed card).

Errors are structured for people and agents:

```json
{ "field": "protocol", "code": "required_when", "because": "diagnosis = ALL" }
```

### Reports

A report is a source (what one row is: a write-off, a drug's movement, a stay), the columns to show, filters and grouping; the period is chosen when it runs and is not saved. Columns include the clinic's fields, so a new field is reportable at once. Write-offs are counted once, with their corrected quantity. Three reports are built in (write-offs with patient data, the monthly stock report, controlled drugs); others are saved per ward. Results open on their own page with refresh, Excel (.xlsx) and print.

## 7. Ward map

Three views of the same data:

- **Map:** the drawn floor plan, beds coloured by status.
- **Rooms:** rooms as cards laid out automatically, so the system works before anyone draws a map.
- **List:** the fastest view on the central PC.

### Coordinates

Local centimetres, origin at the top-left of the floor. Concepts borrowed from IMDF (levels, units, openings, fixtures) without its geographic coordinates. Exportable to GeoJSON later.

```ts
Ward { floorPlan: { width, height, grid: 10, underlay?: imageUrl } }
Room { shape: [[x, y], ...],                       // polygon
       openings: [{ edge: 2, offset: 120, width: 90, kind: 'door' | 'window' }],
       kind: 'ward_room' | 'corridor' | 'nurse_station' | 'other',
       style: { fill: string, label: { x, y } } }
Bed  { roomId, x, y, rotation: 0 | 90 | 180 | 270,  // relative to the room
       size: { w: 90, h: 200 }, headEdge: 'n' | 'e' | 's' | 'w' }
```

- Beds are positioned relative to their room, so moving a room carries its beds.
- The floor's evacuation plan can be photographed and placed underneath as a tracing image.
- The server checks that beds sit inside their room and warns about overlaps.
- The layout is data, so the API and MCP can edit it too.

### Editor

- Drag to draw a room; pull corners to make L-shapes.
- Click a wall to add a door or window.
- Drag beds from a palette; R rotates.
- Snap to a 10 cm grid; undo and redo.

### Rendering

SVG, not canvas. A ward has fewer than 200 shapes, so SVG stays sharp at any zoom, is styled with CSS, and handles clicks directly. Pan and zoom with a small library.

## 8. Dashboard

- Beds occupied out of total, with a mini map.
- Admissions and discharges today.
- Write-offs today, and by whom.
- Drugs below minimum stock.
- Month-to-date usage of the top drugs.
- Last successful backup, red after 26 hours.

## 9. Backups

The 3-2-1-1-0 rule, scaled to one ward:

| Copy | Where | How |
|---|---|---|
| Live | Server | SQLite file in `/data` |
| 2 | Synology DS223j, same network | Litestream streams changes; nightly read-only Btrfs snapshots kept 30 days |
| 3 | Encrypted USB disk in another building | Swapped weekly |

- The server writes to the Synology with an account that can only add files to one folder, so it can't delete the snapshots.
- Encryption keys: the sysadmin's password manager and a sealed printed copy in the hospital safe.
- Alert when a backup is missing. Test restore monthly.
- RPO: seconds. RTO: a few hours; nurses use the paper journal meanwhile.
- Still to write: a one-page backup policy for the hospital.

## 10. Developer tooling

- **Strict TypeScript** on top of Nuxt's generated config: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `verbatimModuleSyntax`.
- **`npm run check`:** typecheck, lint and tests, under about 30 seconds.
- **Vitest** with an in-memory SQLite per test.
- **`npm run seed`:** a realistic fake ward with rooms, beds, fake patients, drugs and a month of write-offs. No real data in fixtures, ever.
- **The dev server exposes `/mcp`,** so Claude Code can call the tools it builds.
- **Playwright** for the flows that must never break: a write-off and the monthly report.
- **Code rules:** writes go only through `services/`; migrations only add; only ids, foreign keys and identifiers are columns; `personal` fields never appear in logs.

## 11. Scope of the first version

In:

- Wards, rooms and beds, with the rooms view and the list view
- Admitting, moving and discharging a patient
- Writing off a drug from the bed
- Recording stock received
- The monthly report
- Users, PIN switching, API tokens, MCP
- Custom fields with conditions

Next:

- Map editor and map view
- Dashboard
- Treatment reminders, drug sources (foundations, parents), Helsi, QR codes on beds

## 12. Open questions

1. **Can the electronic journal replace the paper one?** The paper journal has a signature on every line, and opioid journals are often legally required on paper. If paper stays, the first version prints the journal in its current format.
2. **Test data in the online phase.** Proposed: made-up or initials-only patients until the system runs on the hospital server.
3. **"Flows":** forms and layouts only, or automations too? Automations are left out of the first version.
4. **Who edits custom fields:** admins (permission `fields.manage`) in Settings and through the API. Giving it to the head nurse is one extra permission.
5. **Licence:** MIT or AGPL.
6. **Labels in Ukrainian and English from the start.** Decided: yes. Each person picks their language on their account page (their name at the bottom of the menu), saved with their account; the ward sets the default in Settings › Мова. See `docs/I18N.md`.
