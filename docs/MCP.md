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

## What a key can and can't do

- A key acts as the person who made it, with only the permissions chosen for it, never more than that person has. If the person loses a permission or their account is turned off, so does the key.
- **Patients' data.** Anything an agent reads may leave the hospital (for example, to an AI provider). A key sees patients (names, the bed board, the journal, reports) only if it was made with **«Може бачити дані пацієнтів»**. Keep that for systems inside the hospital network; give cloud agents settings and stock only.
- **Never through a key:** write-offs, deliveries and corrections (they are signed with a nurse's PIN), accounts and keys, and deleting fields or statuses for good. A person does those in the app.
- Every change through a key is in the audit log under its owner, with the key's name.
- Keys expire (30 days, 90 days, a year, or never) and can be revoked at once. Wrong keys from one address are slowed down.

The same key works for the JSON API (`Authorization: Bearer ow_…`); see [API.md](API.md).

## Tools

Only the tools a key's permissions allow are listed to it.

| Tool | Permission | Kind | What it does |
|---|---|---|---|
| `get_ward` | settings.manage | читає | Rooms and beds with their floor-plan geometry (centimetres), archived ones included. |
| `get_board` | beds.view | читає | Every room and bed now: who lies where, the stay status, free and closed beds. |
| `list_free_beds` | patients.move | читає | Beds a patient can be admitted or transferred to now. |
| `rename_ward` | settings.manage | змінює | Set the ward's name and the hospital's name (printed on the journal). |
| `create_room` | settings.manage | змінює | Add a room (ward_room or box) with N beds numbered from 1. |
| `update_room` | settings.manage | змінює | Rename a room or change its kind. |
| `archive_room` | settings.manage | змінює | Remove a room and its beds from the board (archived: true) or bring them back. Refused while a patient lies there. History stays. |
| `reorder_rooms` | settings.manage | змінює | Set the order of rooms by their ids. |
| `add_beds` | settings.manage | змінює | Add beds to a room, numbered after the last one. |
| `set_bed_in_use` | patients.move | змінює | Close a bed for a while (inUse: false, e.g. repair) or open it again. Refused for a bed with a patient. |
| `archive_bed` | settings.manage | змінює | Remove a bed from the board and plan, or bring it back. History stays. |
| `suggest_layout` | settings.manage | читає | A first layout (rooms along a corridor, beds by the walls) in the shape save_layout takes. Not saved. |
| `save_layout` | settings.manage | змінює | Save floor size, room rectangles with doors/windows, and bed places (cm, bed 90×200, rotation 0/90/180/270). Beds through walls are refused; overlaps come back as warnings. |
| `list_fields` | будь-який ключ | читає | The clinic’s custom fields (patient, admission, drug): types, options, rules, conditions, sections. |
| `get_field_usage` | fields.manage | читає | How many records hold a value for a field, and which fields depend on it. |
| `create_field` | fields.manage | змінює | Add a custom field. Key (snake_case) and type never change afterwards. Conditions: { field, eq\|neq\|in\|notIn\|gt\|gte\|lt\|lte\|empty\|notEmpty } combined with all/any/not. |
| `update_field` | fields.manage | змінює | Change a field’s label, options, rules, conditions or section. Removed options are archived. |
| `archive_field` | fields.manage | змінює | Hide a field from forms (values are kept) or bring it back. Check get_field_usage first. |
| `reorder_fields` | fields.manage | змінює | Set the order of one object’s fields by their ids. |
| `list_statuses` | будь-який ключ | читає | Stay statuses with the statuses allowed after each, which one starts a stay and which end it. |
| `get_status_usage` | fields.manage | читає | How many stays had a status, how many have it now, which statuses lead to it. |
| `create_status` | fields.manage | змінює | Add a stay status: label, tone, bed look, whether it ends the stay, which statuses may follow. |
| `update_status` | fields.manage | змінює | Change a stay status. |
| `archive_status` | fields.manage | змінює | Archive a stay status or bring it back. Refused while stays are in it. |
| `list_templates` | будь-який ключ | читає | Ready-made sets of fields and statuses for kinds of ward. |
| `apply_template` | fields.manage | змінює | Add a template’s missing fields and statuses. Safe to apply twice. |
| `list_patients` | patients.view | читає | Patients on the ward (status "in"), discharged ("out") or all, with their field values. |
| `get_patient` | patients.view | читає | One patient: details, fields, current or last stay, its history, recent doses, changes. |
| `find_patient_by_history` | patients.move | читає | Is this history number on file, and is that patient on the ward now? |
| `admit_patient` | patients.move | змінює | Admit to a free bed in the starting status. fields: patient fields; stayFields: admission fields (see list_fields). A known history number re-admits that patient. |
| `transfer_patient` | patients.move | змінює | Move a stay to another free bed. |
| `change_stay_status` | patients.move | змінює | Move a stay to an allowed next status (see list_statuses); one that ends the stay discharges the patient. |
| `update_patient` | patients.edit | змінює | Change surname, first name and/or some patient fields. |
| `update_stay` | patients.edit | змінює | Change some of an open stay’s fields. |
| `get_journal` | journal.view | читає | The write-off journal for one day, corrections included. |
| `list_stock` | stock.view | читає | Every active drug: stock, minimum, week’s use, days left, nearest expiry. |
| `get_drug` | stock.view | читає | One drug: stock, batches on the shelf, a month’s movements. |
| `create_drug` | drugs.manage | змінює | Add a drug: name, unit (амп., фл., табл., капс., шпр., пак.), minimum stock, controlled, drug fields. |
| `update_drug` | drugs.manage | змінює | Change a drug. |
| `report_catalog` | reports.run | читає | What reports can show: sources (administrations, stock, stays) and their columns. |
| `list_reports` | reports.run | читає | Built-in and saved report definitions. |
| `run_report` | reports.run | читає | Run a report definition for a period (from/to YYYY-MM-DD): rows, totals, summary. |
| `save_report` | reports.run | змінює | Save a report definition (give id to change a saved one). |

## Example: set a new ward up

1. `create_room` for each room (name, `ward_room` or `box`, number of beds).
2. `suggest_layout`, adjust if needed, `save_layout`.
3. `list_templates` and `apply_template`, or `create_field` for each field the ward records.
4. `list_statuses`, then `create_status` / `update_status` for the ward's steps.
5. `create_drug` for each drug on the shelf. Deliveries are then received in the app, signed with a PIN.
