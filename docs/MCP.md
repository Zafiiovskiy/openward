# OpenWard over MCP

OpenWard has an MCP server at `/mcp` on the same address as the app. An AI agent (Claude Code, or the agent your team uses with DHIS2) connects with an API key and can then read and set up the ward through the same services, checks and permissions as the app.

## Connect

1. In OpenWard: **Налаштування › Ключі доступу › Створити ключ**. Choose only what the agent needs. The key is shown once.
2. Add the server to your MCP client.

Claude Code:

```bash
claude mcp add --transport http openward http://<openward-address>:3000/mcp --header "Authorization: Bearer ow_…"
```

Other clients (JSON config):

```json
{ "mcpServers": { "openward": { "type": "http", "url": "http://<openward-address>:3000/mcp", "headers": { "Authorization": "Bearer ow_…" } } } }
```

The transport is Streamable HTTP with JSON responses (stateless; no server-sent events). Protocol versions 2025-06-18, 2025-03-26 and 2024-11-05.

## How every tool behaves

The tools are the app's own actions: each calls the same service, with the same schema, as the screen and the REST route that do the same thing, so the answers and the checks are the same.

- **A change sends only what changes.** `update_field`, `update_status`, `update_room`, `update_drug`, `update_patient`, `update_stay`: what you leave out stays as it is. Field values change only for the keys you send.
- **Field values go by key, choices by option value** (`list_fields`). A key no field has is refused, so a typo never reads as saved. A value for a field that is hidden by its condition (a protocol when the diagnosis doesn't call for one), archived or computed is not stored; the reply lists it in `ignored`, with the reason. A field that becomes hidden is cleared.
- **Replies:** every change answers with a `message` in the key's person's language, the ids it made (`id`, `patientId`, `admissionId`) and, where there is one, the record as saved (`field`, `status`, `fields`). Reads give field values raw (`fields`) and as people read them (`fieldsText`, without archived fields).
- **Ids and keys.** A record is addressed by its id (`update_status`, `archive_field`, `reorder_rooms`); a step or a value by its key (`next`, `change_stay_status`, field values, conditions).
- **Order** (`reorder_rooms`, `reorder_fields`, `reorder_statuses`): the ids you send go first, in that order, and everything else follows as it was.
- **Errors** come as `{ errors: [{ field, code, message }] }`, every problem at once. `required_when` says `because` (the condition that made the field required); `option` lists the `allowed` options; a status change that isn't allowed names the statuses the stay can move to.

## What a key can and can't do

- A key acts as the person who made it, with only the permissions chosen for it, never more than that person has. If the person loses a permission or their account is turned off, so does the key.
- **Patients' data.** Anything an agent reads may leave the hospital (for example, to an AI provider). A key sees patients (names, the bed board, the journal, reports) only if it was made with **«Може бачити дані пацієнтів»**. Keep that for systems inside the hospital network; give cloud agents settings and stock only.
- **Never through a key:** signing doses given to patients and correcting them (the nurse who gave the dose signs with their PIN; an agent may only prepare them, `prepare_writeoffs`), passwords, PINs, keys and administrators, and deleting fields or statuses for good. A person does those in the app.
- **Deliveries and counts** can come from a key only if its person ticked «отримання на склад» or «перерахунок складу» when making it. They are recorded in that person's name, the Журнал дій names the key, and no PIN ever passes through it.
- **Staff** can be added through a key (`add_staff`), but without passwords: an administrator gives each person a temporary password in Settings › Облікові записи, so no password passes through an agent.
- Every change through a key is in the Журнал дій (Settings › Журнал дій, `list_audit`) under its owner, with the key's name.
- Keys expire (30 days, 90 days, a year, or never) and can be revoked at once. Wrong keys from one address are slowed down.

The same key works for the JSON API (`Authorization: Bearer ow_…`); see [API.md](API.md). `/mcp` takes API keys only: a browser's cookie or an app's session token (`ows_…`) is refused.

## Tools

Only the tools a key's permissions allow are listed to it.

| Tool | Permission | Kind | What it does |
|---|---|---|---|
| `get_ward` | settings.manage | читає | The ward and hospital names, rooms and beds with their floor-plan geometry (centimetres), archived ones included. |
| `get_ward_info` | будь-який ключ | читає | The ward's and the hospital's names, as printed on the journal and reports. |
| `get_board` | beds.view | читає | Every room and bed now: who lies where, the stay status and the statuses it may move to (next), free and closed beds. |
| `list_free_beds` | patients.move | читає | Beds a patient can be admitted or transferred to now. |
| `update_ward` | settings.manage | змінює | Change the ward's name and/or the hospital's name (printed on the journal): send only what changes; hospital: null clears it. |
| `create_room` | settings.manage | змінює | Add a room (ward_room or box) with N beds numbered from 1. Rooms with 0 beds (a post, a treatment room) are drawn on the plan only. |
| `update_room` | settings.manage | змінює | Rename a room or change its kind: send only what changes. Shape, doors and beds stay. Bed codes come from the first word with a digit in the name. |
| `archive_room` | settings.manage | змінює | Remove a room and its beds from the board and plan (archived: true) or bring them back. Refused while a patient lies there. History and shape stay. For a while only, close its beds instead. |
| `reorder_rooms` | settings.manage | змінює | Set the order of rooms: every room id, in order. |
| `add_beds` | settings.manage | змінює | Add beds to a room, numbered after the highest (numbers never reused). Placed on the plan at once if the room is on it. Returns the new beds (id, number, place). |
| `set_bed_in_use` | patients.move | змінює | Close a bed for a while (inUse: false: repair, renovation) or open it again. It stays on the board, marked closed. Now, no dates; the reason goes to the Журнал дій. Refused for a bed with a patient. |
| `archive_bed` | settings.manage | змінює | Remove a bed for good from the board and plan, or bring it back. Other beds keep their numbers. History stays. |
| `suggest_layout` | settings.manage | читає | A first layout (rooms along a corridor, beds by the walls) in the shape save_layout takes. Not saved; a starting point when there is no drawing. |
| `save_layout` | settings.manage | змінює | Save the floor plan, partly or whole: floor size, rooms (top-left on the floor, size, doors and windows), bed places (relative to the room; rotation is where the head points, clockwise from north). Only what you list changes; null takes it off the plan. One plan per ward: draw several floors as blocks side by side. See [the floor plan](#the-floor-plan). |
| `get_backup_status` | settings.manage | читає | Where copies of the database go (no password), when the copy last caught up and how far behind it is, the database's size and row counts, any problem. Proving a copy restores needs a person in Settings › Резервні копії. |
| `list_staff` | settings.manage | читає | Everyone with an account: name, login, role, whether the account is on, and whether they can sign in yet (hasPassword, hasPin). |
| `list_permissions` | будь-який ключ | читає | Every role with what it may do (permissions) and the extras a person with it can be given, and every permission: label, patientData (a key needs "may see patient data" for it), roleOnly, notForKeys, forKeys. Words in the reader's language. |
| `add_staff` | settings.manage | змінює | Add nurses, head nurses, doctors and heads of the ward (roles nurse, head_nurse, doctor, head_of_ward) by name; logins are made from names unless given. They get no password: tell the user an administrator gives each one a temporary password in Settings › Accounts. Names already on staff are skipped, so it is safe to repeat. |
| `get_security` | settings.manage | читає | Minutes before an idle station locks (0: never) and PIN length (4 or 6), and how many people still have a PIN of the other length. |
| `list_stations` | settings.manage | читає | The ward computers that open straight to "Хто працює?" (sign in by PIN, no password): name, who added it, last used, revoked. A computer is made a station in its own browser, in Settings › Пости. |
| `revoke_station` | settings.manage | змінює | Make a station computer sign in with a password again (stn_… id from list_stations). |
| `set_security` | settings.manage | змінює | Set lockAfterMinutes (0–240, 0: never) and pinLength (4 or 6). A new length applies to new PINs; people are asked to choose a new one and keep the old meanwhile. |
| `get_localization` | settings.manage | читає | The ward's default interface language (uk or en), used by everyone who has not chosen their own and on the sign-in page. |
| `set_localization` | settings.manage | змінює | Set defaultLocale to uk or en. People who chose their own language keep it. |
| `get_preferences` | будь-який ключ | читає | The language the key's person reads: their own choice (preference, null when they follow the ward), the ward's default, and the current one. Messages from tools are in the current language. |
| `set_preferences` | будь-який ключ | змінює | Set locale to uk or en for the key's person, or null to follow the ward's default. |
| `list_audit` | settings.manage | читає | One day (date YYYY-MM-DD) of the action log, newest first: who, what in words, which record, via which key. Filter by userId or kind (patients, stock, settings, people). Names patients, so the key needs patient data. |
| `list_fields` | будь-який ключ | читає | The clinic’s custom fields (patient, admission, drug; object for one of them): types, options, rules, conditions, sections. |
| `get_field_usage` | fields.manage | читає | How many records hold a value for a field, and which fields depend on it. |
| `create_field` | fields.manage | змінює | Add a custom field. Key (snake_case) and type never change afterwards, and a key is never reused, even after archiving. Conditions: { field, eq\|neq\|in\|notIn\|gt\|gte\|lt\|lte\|empty\|notEmpty } combined with all/any/not. |
| `update_field` | fields.manage | змінює | Change a field’s label, help, options, rules, conditions, section or flags. Send only what changes; the rest stays as it is. Options sent replace the list: ones left out are archived. |
| `archive_field` | fields.manage | змінює | Hide a field from forms (values are kept) or bring it back. Check get_field_usage first. |
| `reorder_fields` | fields.manage | змінює | Set the order of one object’s fields by their ids. |
| `list_statuses` | будь-який ключ | читає | Stay statuses with the statuses allowed after each, which one starts a stay and which end it. |
| `get_status_usage` | fields.manage | читає | How many stays had a status, how many have it now, which statuses lead to it. |
| `create_status` | fields.manage | змінює | Add a stay status: label, tone, bed look, whether it ends the stay, which statuses may follow (next). It can be reached only once its key is in another status’s next (update_status). |
| `update_status` | fields.manage | змінює | Change a stay status: label, tone, bed look, whether it ends the stay, whether stays start in it, and next (the statuses allowed after it, by key). Send only what changes. To make a new status reachable, add its key to other statuses’ next. |
| `archive_status` | fields.manage | змінює | Archive a stay status or bring it back. Refused while stays are in it. |
| `reorder_statuses` | fields.manage | змінює | Set the order stay statuses appear in (menus, settings) by their ids, e.g. a new status next to the ones it belongs with. |
| `list_templates` | будь-який ключ | читає | Ready-made sets of fields and statuses for kinds of ward: key, name, description; with full: true each in full. |
| `get_template` | будь-який ключ | читає | One template in full: every field (object, key, type, options, required, conditions) and status (next steps) it brings. |
| `apply_template` | fields.manage | змінює | Add a template’s missing fields and statuses (matched by key; safe to apply twice). It may also add the new statuses to existing statuses’ next. With dryRun: true it only says what it would add and change. |
| `list_patients` | patients.view | читає | Patients on the ward (status "in"), discharged ("out") or all, with their field values: raw (fields, stayFields) and as people read them (fieldsText, stayFieldsText), computed ones like age included. |
| `get_patient` | patients.view | читає | One patient: details, fields, current or last stay, its history, recent doses, changes. |
| `find_patients` | patients.view | читає | The patients a name (any case, either order), history number or bed (`q`) means, with their stay. |
| `admit_patient` | patients.move | змінює | Admit to a free bed in the starting status. fields: patient fields; stayFields: admission fields (see list_fields). A known history number re-admits that patient. admittedAt (ISO time, optional): when a patient already on the ward came, while setting up. |
| `transfer_options` | patients.move | читає | Where a stay can move: free beds, and beds to swap with. |
| `transfer_patient` | patients.move | змінює | Move a stay to another bed; `swap: true` changes places with the one there; warns about isolation in a shared room. |
| `change_stay_status` | patients.move | змінює | Move a stay to an allowed next status (see list_statuses); one that ends the stay discharges the patient. at (ISO time, optional): when it really happened, while setting up a ward; not before admission or in the future. |
| `update_patient` | patients.edit | змінює | Change surname, first name and/or some patient fields. |
| `update_stay` | patients.edit | змінює | Change some of an open stay’s fields. |
| `prepare_writeoffs` | administrations.prepare | змінює | Doses already given, written down for the nurse who gave them to sign in «На підпис»; checked as journal lines. |
| `list_signers` | administrations.prepare | читає | The people who can sign write-offs, by id, for a draft's `givenBy`. |
| `list_writeoff_drafts` | journal.view | читає | Write-offs waiting to be signed (`mine: "true"`: the key's person's). |
| `discard_writeoff_drafts` | administrations.prepare | змінює | Discard prepared write-offs that were wrong. |
| `get_journal` | journal.view | читає | The write-off journal for one day, each correction under its line, with `canCorrect`. |
| `write_off_options` | administrations.prepare | читає | The drugs a write-off for a stay can name, with stock, and the stay's recent ones. |
| `list_stock` | stock.view | читає | Every active drug: stock, minimum, week’s use, days left, nearest expiry. |
| `get_drug` | stock.view | читає | One drug: stock, batches on the shelf, a month’s movements. |
| `find_drugs` | stock.view | читає | Which of the ward's drugs a typed, dictated or photographed name means: same, other strength, or similar; typos, Latin or Cyrillic, мл/ml don't matter. |
| `create_drug` | drugs.manage | змінює | Add a drug: name, unit (амп., фл., табл., капс., шпр., пак.), minimum stock, drug fields. |
| `archive_drug` | drugs.manage | змінює | Take a drug off the list (or bring it back); refused while any is on the shelf. |
| `receive_delivery` | stock.receive | змінює | A whole delivery note (invoice, source, lines with batch and expiry), signed by the key. |
| `recount_stock` | stock.recount | змінює | A count of the shelf: corrects what differs, lists what matches; signed by the key. |
| `set_opening_stock` | drugs.manage | змінює | What is on the shelf when the ward starts using OpenWard: batches with quantity, expiry month (YYYY-MM) and batch number if known. Only for a drug with nothing recorded yet; afterwards stock changes by deliveries, write-offs and recounts, which nurses sign in the app. |
| `update_drug` | drugs.manage | змінює | Change a drug. |
| `report_catalog` | reports.run | читає | What reports can show: sources (write-offs, stock per drug, stays) and their columns, with options for choice columns. |
| `list_reports` | reports.run | читає | Built-in (`builtin:…`) and saved (`rpt_…`) reports with their definitions; `archived: "true"`: the archived ones. |
| `run_report` | reports.run | читає | Run a saved report by `reportId`, or a definition, for a period: rows, `count`, `totals`, `groups` (count and sums per group), `summary`, `timeZone`. `rows: false` for counts and sums only. Unknown columns, groupings, filters and choices are refused. |
| `create_report` | reports.run | змінює | Save a report under a name of its own (names are unique); copies a built-in one too. |
| `update_report` | reports.run | змінює | Change a saved report: only what changes, its name and/or parts of its definition. Built-in reports don't change. |
| `archive_report` | reports.run | змінює | Take a saved report off the list (`archived: true`) or bring it back (`false`). |

## The floor plan

All sizes are whole centimetres. The origin is the top-left corner of the floor; x runs right (east), y runs down (south), so north is the top of the drawing.

- `floorPlan`: the whole floor's `width` and `height`.
- A room's `shape`: `x`, `y` of its top-left corner on the floor, `w`, `h`, and `openings`. An opening is on one wall (`edge` `n`, `e`, `s` or `w`), `offset` from that wall's west end (north and south walls) or north end (east and west walls), with a `width`, and is a `door` or a `window`. Doors open into the room. The hinge is at the end you reach first going clockwise round the room (north wall: west end, east wall: north end, south wall: east end, west wall: south end); `flip: true` hangs it at the other end.
- A bed's `place`: `x`, `y` of the top-left corner of its footprint, relative to its room's top-left corner. A bed is 90 × 200, or 200 × 90 turned 90 or 270. `rotation` is where the head points, clockwise: 0 north, 90 east, 180 south, 270 west.
- `save_layout` changes only the rooms and beds it lists, so send just what moved. `shape: null` or `place: null` takes one off the plan. `add_beds` places new beds by itself when the room is on the plan.
- A ward has one plan. For a ward on several floors, draw each floor as its own block on the plan, side by side or one under the other, with a gap between.
- Refused: rooms that overlap, beds over each other or through a wall, an opening that runs past the end of its wall, anything outside the floor.

The rooms view and the free beds skip rooms with no beds; the board's plan and Settings › План поверху draw them.

## Reports for recurring jobs

A report answers in one call what would otherwise take a call per day or per patient: a month of write-offs, the stock movement per drug, the stays of a period with their fields. An agent then turns the rows into whatever the job needs (a Word table for the hospital's main stock, a CSV for Excel, a message), or carries the numbers to another system.

1. `report_catalog`: the sources and their columns, with `defaultColumns` for each source (a good first report). Field columns are `patient.<key>`, `stay.<key>`, `drug.<key>`; choice columns list their options.
2. `run_report` with a definition: `{ source, columns, filters, groupBy }` and a period. Filters use the operators of field conditions; choices go by option value, results show labels. `groupBy` sorts by a column and adds `groups`, one per value with its row count and sums; with `rows: false` only the counts and sums come back.
3. `create_report` to keep one under a name; then every week or month: `run_report { reportId, from, to }`. `update_report` changes only what you send.

Examples:

- Monthly report for the main stock: `run_report { reportId: "builtin:monthly_stock", from: "2026-11-01", to: "2026-11-30" }`: one row per drug, opening + received − written off + corrections = closing.
- Doses per child for two weeks, totals only: source `administrations`, columns `["dose.quantity"]`, `groupBy: "patient.name"`, `rows: false`.
- Write-offs signed per nurse in December: the same with `groupBy: "dose.signer"`.
- A night: `from: "2026-12-19", fromTime: "20:00", to: "2026-12-20", toTime: "08:00"` (one stretch of time, not a window every day).
- Stays on the ward or discharged in December, with the diagnosis: source `stays`, columns `["patient.name", "stay.status", "stay.diagnosis", "stay.endedAt"]`.

Datetimes in rows are UTC instants; `timeZone` says the ward's zone, in which the period was read.

## Deliveries and counts from a photo or dictation

A nurse photographs the invoice, or says what arrived, and the agent enters it. The one rule: **find before you write**. People write one drug many ways (Гепарин, Геприн 100мл, Heparin 5000 IU/ml), and the ward's list must hold each drug once.

1. For each line, `find_drugs { name, detail }`. `same`: use that drug's id. `other_strength`: the same name with another strength; ask whether it is the same drug or one of its own. Nothing: a new drug, after asking: `create_drug` (refused if it matches one the ward has; `allowSimilar: true` only when it really is another drug).
2. `receive_delivery { document, source, lines: [{ drugId, quantity, batch, expiresOn }] }`: all lines or none. The reply gives each drug's stock after it.
3. A count: `recount_stock { counts: [{ drugId, actual, reason }] }`: what differs is corrected, what matches is listed.

## Example: set a new ward up

Give an agent what you know about the ward (a list of rooms, staff, drugs on the shelf, the patients in their beds, what the ward records about them) and a key with settings, fields, drugs and patient data. It can then:

1. `update_ward` with the ward's and hospital's names; `set_security` if the defaults (lock after 10 minutes, 4-digit PINs) don't fit.
2. `create_room` for each room (name, `ward_room` or `box`, number of beds).
3. `save_layout` from a drawing of the floor (see [the floor plan](#the-floor-plan)), or `suggest_layout`, adjust if needed, `save_layout`. Rooms without beds (a post, a treatment room) can be added with `beds: 0` so the plan shows them.
4. `list_templates` with `full: true` (each template in full), `apply_template` with `dryRun: true` to see what it would add, then for real; then `create_field` for anything else the ward records. A field of type `staff` offers the ward's people (e.g. the attending doctor, `rules.roles: ["doctor"]`).
5. `list_statuses`, then `create_status` / `update_status` for the ward's steps (add a new status's key to other statuses' `next`), and `reorder_statuses`.
6. `add_staff` with everyone's name and role. An administrator then gives out the passwords.
7. `create_drug` for each drug, then `set_opening_stock` with what is on the shelf. From then on deliveries are received in the app, signed with a PIN.
8. `admit_patient` for each patient already in a bed, with `admittedAt` when they came, and `change_stay_status` with `at` for a status they are already in.
9. `list_audit` to check what was done.
