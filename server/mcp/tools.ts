import { z } from 'zod'
import type { Permission } from '#shared/permissions'
import type { CurrentUser } from '#shared/types/auth'
import { formatValue } from '#shared/fields/engine'
import { FIELD_OBJECTS, type FieldDef, type FieldObject, type FieldValues } from '#shared/fields/types'
import { createFieldInput, fieldOrderInput, fieldPatch, statusInput, statusPatch } from '#shared/schemas/fields'
import { admitInput, changeStatusInput, patientsQuery, updatePatientInput, updateStayInput } from '#shared/schemas/patients'
import { reportPatch, runReportInput, saveReportInput } from '#shared/schemas/reports'
import { auditQuery } from '#shared/schemas/audit'
import { addStaffInput } from '#shared/schemas/auth'
import { securityInput } from '#shared/schemas/settings'
import { localizationInput, preferencesInput } from '#shared/schemas/preferences'
import { drugInput, drugPatch, openingInput } from '#shared/schemas/stock'
import { addBedsInput, archiveInput, createRoomInput, layoutInput, orderInput, roomPatch, wardInput } from '#shared/schemas/ward'
import type { Db } from '../db/client'
import { addStaff, listStaff } from '../services/accounts'
import { listStations, revokeStation } from '../services/stations'
import { journalForDay } from '../services/administrations'
import { listAudit } from '../services/audit'
import { AppError } from '../services/errors'
import { getBoard } from '../services/board'
import { createField, fieldUsage, listFieldDefs, reorderFields, setFieldArchived, updateField } from '../services/fields'
import { admit, changeStatus, findByHistory, freeBeds, getPatient, listPatients, transfer, updatePatient, updateStay } from '../services/patients'
import { archiveReport, listReports, reportCatalog, runReport, saveReport, updateReport } from '../services/reports'
import { createStatus, listStatuses, reorderStatuses, setStatusArchived, statusUsage, updateStatus } from '../services/statuses'
import { securityOverview, setSecurity } from '../services/settings'
import { getLocalization, localeInfo, setLocalization, setPreferences } from '../services/preferences'
import { createDrug, getDrug, listStock, setOpeningStock, updateDrug } from '../services/stock'
import { applyTemplate, templateDetail, TEMPLATES } from '../services/templates'
import { addBeds, createRoom, getWard, renameWard, wardInfo, reorderRooms, saveLayout, setBedArchived, setBedInUse, setRoomArchived, suggestLayout, updateRoom } from '../services/ward'

/**
 * OpenWard's MCP tools: the same services, schemas and permissions as the REST API, so an
 * agent can set a ward up from nothing and work with its data exactly as far as its key allows.
 * Not here, on purpose: anything signed with a nurse's PIN (write-offs, deliveries, corrections),
 * passwords, PINs and keys, administrators, and permanent deletion. Those need a person in the
 * app. Staff can be added, but without passwords: an administrator gives those out.
 */
export interface Tool {
  name: string
  title: string
  description: string
  can?: Permission
  input: z.ZodType
  /** Only reads; changes nothing. */
  readOnly?: boolean
  run: (ctx: { db: Db; user: CurrentUser }, args: never) => Promise<unknown>
}

const id = z.object({ id: z.string().describe('The record’s id, e.g. pat_…, rom_…, bed_…') })
const none = z.object({})
/**
 * Field values as people read them ("ALL IC-BFM 2009", "24 кг", "10 років"), next to the raw
 * values (option keys, numbers): an agent reporting to a nurse shouldn't have to decode them.
 * Computed fields (age, body surface) appear here only; archived fields don't (their values stay in the raw ones).
 */
function readable(defs: FieldDef[], object: FieldObject, values: FieldValues): Record<string, string> {
  const out: Record<string, string> = {}
  for (const d of defs.filter((x) => x.object === object && !x.archived)) {
    const text = formatValue(d, values)
    if (text !== '—') out[d.key] = text
  }
  return out
}

const tool = <S extends z.ZodType>(t: Omit<Tool, 'input' | 'run'> & { input: S; run: (ctx: { db: Db; user: CurrentUser }, args: z.output<S>) => Promise<unknown> }): Tool => t as unknown as Tool

export const TOOLS: Tool[] = [
  /* ---- the ward ---- */
  tool({ name: 'get_ward', title: 'Ward setup', can: 'settings.manage', readOnly: true, input: none, description: 'The ward and hospital names, rooms and beds with their floor-plan geometry (centimetres), archived ones included.', run: async ({ db }) => ({ ...(await getWard(db)), hospital: (await wardInfo(db)).hospital }) }),
  tool({ name: 'get_board', title: 'Bed board', can: 'beds.view', readOnly: true, input: none, description: 'Every room and bed now: who lies where, the stay status, free and closed beds.', run: ({ db }) => getBoard(db) }),
  tool({ name: 'list_free_beds', title: 'Free beds', can: 'patients.move', readOnly: true, input: none, description: 'Beds a patient can be admitted or transferred to now.', run: ({ db }) => freeBeds(db) }),
  tool({ name: 'rename_ward', title: 'Rename the ward', can: 'settings.manage', input: wardInput, description: 'Set the ward\'s name and the hospital\'s name (printed on the journal).', run: ({ db, user }, a) => renameWard(db, user, a.name, a.hospital) }),
  tool({ name: 'create_room', title: 'Add a room', can: 'settings.manage', input: createRoomInput, description: 'Add a room (ward_room or box) with N beds numbered from 1. A room with 0 beds (a nurses\' post, a treatment room, a toilet) is fine: it is drawn on the plan in Settings › План поверху and on the board\'s plan, never in the rooms view or the free beds. Returns the room id; its beds are in get_ward.', run: ({ db, user }, a) => createRoom(db, user, a) }),
  tool({ name: 'update_room', title: 'Change a room', can: 'settings.manage', input: id.extend(roomPatch.shape), description: 'Rename a room or change its kind (ward_room or box): send only what changes. Its shape, doors, windows and beds stay as they are, so a 0-bed room becomes a box by update_room, then add_beds. A bed\'s short code comes from the first word of the name with a digit (Палата 505 (мама+дитина) → 505-1).', run: ({ db, user }, { id: roomId, ...a }) => updateRoom(db, user, roomId, a) }),
  tool({ name: 'archive_room', title: 'Archive a room', can: 'settings.manage', input: id.extend(archiveInput.shape), description: 'Remove a room and its beds from the board and the floor plan (archived: true), or bring them back (false). Refused while a patient lies there. History stays, and so does its shape, so it comes back where it was. For a while only (a renovation), close its beds with set_bed_in_use instead: they stay on the board marked closed.', run: ({ db, user }, a) => setRoomArchived(db, user, a.id, a.archived) }),
  tool({ name: 'reorder_rooms', title: 'Order rooms', can: 'settings.manage', input: orderInput, description: 'Set the order of rooms on the board and in lists: the ids sent go first, in that order, every other room after them as it was.', run: ({ db, user }, a) => reorderRooms(db, user, a.ids) }),
  tool({ name: 'add_beds', title: 'Add beds', can: 'settings.manage', input: z.object({ roomId: z.string() }).extend(addBedsInput.shape), description: 'Add beds to a room, numbered after its highest number so far (archived beds included: numbers are never reused). If the room is on the floor plan, each new bed is placed there at once (at the end of the row; a full room grows and moves its neighbours along): move it with save_layout if it stands elsewhere. Returns the new beds: id, number, place.', run: ({ db, user }, a) => addBeds(db, user, a.roomId, a.count) }),
  tool({ name: 'set_bed_in_use', title: 'Close or open a bed', can: 'patients.move', input: id.extend({ inUse: z.boolean(), reason: z.string().nullish() }), description: 'Close a bed for a while (inUse: false: repair, renovation, cleaning) or open it again (true). It stays on the board and the plan, marked closed, and nobody can be admitted to it. Takes effect now (no dates); the reason is kept in Settings › Журнал дій. Refused for a bed with a patient. To take a bed away for good, archive_bed.', run: ({ db, user }, a) => setBedInUse(db, user, a.id, a.inUse, a.reason ?? null) }),
  tool({ name: 'archive_bed', title: 'Archive a bed', can: 'settings.manage', input: id.extend(archiveInput.shape), description: 'Remove a bed for good from the board and the plan (archived: true), or bring it back (false). Other beds keep their numbers; the number is not reused. History stays. Refused for a bed with a patient.', run: ({ db, user }, a) => setBedArchived(db, user, a.id, a.archived) }),
  tool({ name: 'suggest_layout', title: 'Suggest a floor plan', can: 'settings.manage', readOnly: true, input: none, description: 'A first layout (rooms in rows along a corridor, beds by the walls, rotation 0 or 180) in the shape save_layout takes. Not saved. A starting point only: when there is a drawing, build the layout from it instead (see save_layout).', run: ({ db }) => suggestLayout(db) }),
  tool({ name: 'save_layout', title: 'Save the floor plan', can: 'settings.manage', input: layoutInput, description: 'Save the floor plan. All in whole centimetres, origin at the top-left, x to the right (east), y down (south); north is the top of the drawing. floorPlan: the whole floor\'s width and height. rooms[].shape: x, y of the room\'s top-left corner on the floor, w, h, and openings on its walls (edge n/e/s/w; offset from the wall\'s west end on n and s, from its north end on e and w; width; door or window). Doors open into the room; the hinge is at the end met first going clockwise round the room (n: west end, e: north end, s: east end, w: south end); flip: true hangs it at the other end. beds[].place: x, y of the top-left corner of the bed\'s footprint, relative to its room\'s top-left corner; a bed is 90×200, or 200×90 when turned 90 or 270. rotation is where the head points, clockwise: 0 north (top), 90 east, 180 south, 270 west. Only the rooms and beds you list change, so send just what moved; shape or place null takes one off the plan. Several floors: there is one plan per ward, so draw each floor as its own block on it (side by side or one under the other) with a gap between. Refused: rooms that overlap, beds over each other or through walls, openings past the end of a wall, anything outside the floor.', run: ({ db, user }, a) => saveLayout(db, user, a) }),

  /* ---- people and security ---- */
  tool({ name: 'list_staff', title: 'Staff', can: 'settings.manage', readOnly: true, input: none, description: 'Everyone with an account: name, login, role, and whether they can sign in yet (hasPassword, hasPin).', run: ({ db }) => listStaff(db) }),
  tool({ name: 'add_staff', title: 'Add staff', can: 'settings.manage', input: addStaffInput, description: 'Add nurses, head nurses, doctors and heads of the ward (roles nurse, head_nurse, doctor, head_of_ward) by name; logins are made from names unless given. They get no password: tell the user an administrator gives each one a temporary password in Settings › Accounts. Names already on staff are skipped, so it is safe to repeat.', run: ({ db, user }, a) => addStaff(db, user, a) }),
  tool({ name: 'get_security', title: 'Security settings', can: 'settings.manage', readOnly: true, input: none, description: 'Minutes before an idle station locks (0: never) and PIN length (4 or 6), and how many people still have a PIN of the other length.', run: ({ db }) => securityOverview(db) }),
  tool({ name: 'list_stations', title: 'Station computers', can: 'settings.manage', readOnly: true, input: none, description: 'The ward computers that open straight to "Хто працює?" (sign in by PIN, no password): name, who added it, last used, revoked. A computer is made a station in its own browser, in Settings › Пости.', run: ({ db }) => listStations(db) }),
  tool({ name: 'revoke_station', title: 'Revoke a station', can: 'settings.manage', input: id, description: 'Make a station computer sign in with a password again (stn_… id from list_stations).', run: ({ db, user }, a) => revokeStation(db, user, a.id) }),
  tool({ name: 'set_security', title: 'Change security settings', can: 'settings.manage', input: securityInput, description: 'Set lockAfterMinutes (0–240, 0: never) and pinLength (4 or 6). A new length applies to new PINs; people are asked to choose a new one and keep the old meanwhile.', run: ({ db, user }, a) => setSecurity(db, user, a) }),
  tool({ name: 'get_localization', title: 'Default language', can: 'settings.manage', readOnly: true, input: none, description: 'The ward\'s default interface language (uk or en), used by everyone who has not chosen their own and on the sign-in page.', run: ({ db }) => getLocalization(db) }),
  tool({ name: 'set_localization', title: 'Change the default language', can: 'settings.manage', input: localizationInput, description: 'Set defaultLocale to uk or en. People who chose their own language keep it.', run: ({ db, user }, a) => setLocalization(db, user, a) }),
  tool({ name: 'get_preferences', title: 'Your language', readOnly: true, input: none, description: 'The language the key\'s person reads: their own choice (preference, null when they follow the ward), the ward\'s default, and the current one. Messages from tools are in the current language.', run: ({ db, user }) => localeInfo(db, user.id) }),
  tool({ name: 'set_preferences', title: 'Change your language', input: preferencesInput, description: 'Set locale to uk or en for the key\'s person, or null to follow the ward\'s default.', run: ({ db, user }, a) => setPreferences(db, user, a) }),
  tool({
    name: 'list_audit', title: 'Who did what', can: 'settings.manage', readOnly: true, input: auditQuery,
    description: 'One day (date YYYY-MM-DD) of the action log, newest first: who, what in words, which record, via which key. Filter by userId or kind (patients, stock, settings, people). Names patients, so the key needs patient data.',
    run: ({ db, user }, a) => {
      if (user.via && !user.via.patientData) throw new AppError(403, 'patient_data', 'The action log names patients: this key is not allowed patient data.')
      return listAudit(db, a)
    },
  }),

  /* ---- fields, statuses, templates ---- */
  tool({ name: 'list_fields', title: 'Custom fields', readOnly: true, input: z.object({ object: z.enum(FIELD_OBJECTS).optional() }), description: 'The clinic’s custom fields (patient, admission, drug): types, options (value is what you send, label what people read; archived options only still read on old records), rules, conditions, sections. A staff field’s options are the ward’s people: those whose role rules.roles allows can be chosen, everyone else is listed as archived so old values still read.', run: ({ db }, a) => listFieldDefs(db, a.object) }),
  tool({ name: 'get_field_usage', title: 'Field usage', can: 'fields.manage', readOnly: true, input: id, description: 'How many records hold a value for a field, and which fields depend on it.', run: ({ db }, a) => fieldUsage(db, a.id) }),
  tool({ name: 'create_field', title: 'Add a field', can: 'fields.manage', input: createFieldInput, description: 'Add a custom field. Key (snake_case) and type never change afterwards, and a key is never reused, even after archiving. Conditions: { field, eq|neq|in|notIn|gt|gte|lt|lte|empty|notEmpty } combined with all/any/not, compared with option values. A computed field: compute { fn, from } with from the keys of fields that already exist: bsa_m2 from [weight in kg, height in cm], age_years from [a date], days_since from [a date]. Options: { label, value? } (value made from the label when left out; it never changes). Returns the field.', run: ({ db, user }, a) => createField(db, user, a) }),
  tool({ name: 'update_field', title: 'Change a field', can: 'fields.manage', input: id.extend(fieldPatch.shape), description: 'Change a field’s label, help, options, rules, conditions, section or flags: send only what changes. Key and type never change. Options sent replace the list: ones left out are archived (values already stored still read; sending one again brings it back). Returns the field.', run: ({ db, user }, { id: fieldId, ...patch }) => updateField(db, user, fieldId, patch) }),
  tool({ name: 'archive_field', title: 'Archive a field', can: 'fields.manage', input: id.extend(archiveInput.shape), description: 'Hide a field from forms (values are kept) or bring it back. Check get_field_usage first.', run: ({ db, user }, a) => setFieldArchived(db, user, a.id, a.archived) }),
  tool({ name: 'reorder_fields', title: 'Order fields', can: 'fields.manage', input: fieldOrderInput, description: 'Set the order of one object’s fields: the ids sent go first, in that order, every other field after them as it was.', run: ({ db, user }, a) => reorderFields(db, user, a.object, a.ids) }),
  tool({ name: 'list_statuses', title: 'Stay statuses', readOnly: true, input: none, description: 'Stay statuses with the statuses allowed after each (next, by key; an archived key stays listed so restoring it restores the step, but it is not offered), which one starts a stay (initial, exactly one) and which end it (endsStay). Records are addressed by id, steps and changes by key.', run: ({ db }) => listStatuses(db) }),
  tool({ name: 'get_status_usage', title: 'Status usage', can: 'fields.manage', readOnly: true, input: id, description: 'Usage of a status: records, the stays whose present status it is (or, once ended, their last one); open, those still on the ward; dependents, the statuses whose next leads to it. Earlier steps of a stay are in the action log (list_audit), not counted here.', run: ({ db }, a) => statusUsage(db, a.id) }),
  tool({ name: 'create_status', title: 'Add a status', can: 'fields.manage', input: statusInput, description: 'Add a stay status: label; tone, the colour of its words (neutral grey, ballpoint blue, marigold yellow, danger red); look, how the bed shows on the board while the stay goes on (occupied, isolation: marked at a glance, leaving: about to be freed); endsStay (the bed is freed and the patient discharged; then nothing follows it); initial (every new stay starts in it; making one initial takes that from the old one, which the message says); next, the keys of statuses allowed after it, which must already exist (create in any order, then link with update_status). It can be reached only once its key is in another status’s next. New statuses go at the end of the order. Returns the status.', run: ({ db, user }, a) => createStatus(db, user, a) }),
  tool({ name: 'update_status', title: 'Change a status', can: 'fields.manage', input: id.extend(statusPatch.shape), description: 'Change a stay status: label, tone, bed look, whether it ends the stay, whether stays start in it, and next (the statuses allowed after it, by key). Send only what changes. To make a new status reachable, add its key to other statuses’ next. The initial status can’t be made to end the stay or stop being initial (make another initial instead); next sent to a status that ends the stay is not kept and comes back in ignored. Returns the status.', run: ({ db, user }, { id: statusId, ...patch }) => updateStatus(db, user, statusId, patch) }),
  tool({ name: 'archive_status', title: 'Archive a status', can: 'fields.manage', input: id.extend(archiveInput.shape), description: 'Archive a stay status (it can no longer be chosen, history keeps it) or bring it back. Refused while stays are in it and for the initial status. The message names the statuses that no longer offer it as a next step.', run: ({ db, user }, a) => setStatusArchived(db, user, a.id, a.archived) }),
  tool({ name: 'reorder_statuses', title: 'Order statuses', can: 'fields.manage', input: orderInput, description: 'Set the order stay statuses appear in (menus, settings): the ids sent go first, in that order, every other status after them as it was.', run: ({ db, user }, a) => reorderStatuses(db, user, a.ids) }),
  tool({ name: 'list_templates', title: 'Clinic templates', readOnly: true, input: none, description: 'Ready-made sets of fields and statuses for kinds of ward, each in full: every field (object, key, type, options, required, conditions) and status (next steps).', run: async () => TEMPLATES.map((t) => templateDetail(t.key)) }),
  tool({ name: 'apply_template', title: 'Apply a template', can: 'fields.manage', input: z.object({ template: z.string(), dryRun: z.boolean().optional() }), description: 'Add a template’s missing fields and statuses (matched by key; safe to apply twice). It may also add the new statuses to existing statuses’ next. With dryRun: true it only says what it would add and change.', run: ({ db, user }, a) => applyTemplate(db, user, a.template, { dryRun: a.dryRun }) }),

  /* ---- patients and stays ---- */
  tool({ name: 'list_patients', title: 'Patients', can: 'patients.view', readOnly: true, input: patientsQuery, description: 'Patients on the ward (status "in"), discharged ("out") or all, with their field values: raw (fields, stayFields) and as people read them (fieldsText, stayFieldsText), computed ones like age included.', run: async ({ db }, a) => {
      const defs = await listFieldDefs(db)
      return (await listPatients(db, a.status)).map((p) => ({ ...p, fieldsText: readable(defs, 'patient', p.fields), stayFieldsText: readable(defs, 'admission', p.stayFields) }))
    },
  }),
  tool({ name: 'get_patient', title: 'A patient', can: 'patients.view', readOnly: true, input: id, description: 'One patient: details, fields, current or last stay, its history, recent doses, changes.', run: async ({ db }, a) => {
      const [p, defs] = await Promise.all([getPatient(db, a.id), listFieldDefs(db)])
      return { ...p, fieldsText: readable(defs, 'patient', p.fields), ...(p.stay ? { stay: { ...p.stay, fieldsText: readable(defs, 'admission', p.stay.fields) } } : {}) }
    },
  }),
  tool({ name: 'find_patient_by_history', title: 'Find by history number', can: 'patients.move', readOnly: true, input: z.object({ historyNo: z.string() }), description: 'Is this history number on file, and is that patient on the ward now?', run: ({ db }, a) => findByHistory(db, a.historyNo) }),
  tool({ name: 'admit_patient', title: 'Admit a patient', can: 'patients.move', input: admitInput, description: 'Admit to a free bed in the starting status. fields: patient fields; stayFields: admission fields (see list_fields), by key, choices by option value. A key no field has is refused; a value for a field that is hidden by its condition, archived or computed is not stored and comes back in ignored. A known history number re-admits that patient. admittedAt (ISO time, optional): when a patient already on the ward came, while setting up.', run: ({ db, user }, a) => admit(db, user, a) }),
  tool({ name: 'transfer_patient', title: 'Transfer a patient', can: 'patients.move', input: z.object({ admissionId: z.string(), bedId: z.string() }), description: 'Move a stay to another free bed.', run: ({ db, user }, a) => transfer(db, user, a.admissionId, a.bedId) }),
  tool({ name: 'change_stay_status', title: 'Change a stay’s status', can: 'patients.move', input: z.object({ admissionId: z.string() }).extend(changeStatusInput.shape), description: 'Move a stay to an allowed next status by key (see list_statuses; a refusal lists the allowed ones); one that ends the stay discharges the patient. Returns the new status and its next steps. at (ISO time, optional): when it really happened, while setting up a ward; not before admission or in the future.', run: ({ db, user }, a) => changeStatus(db, user, a.admissionId, a.status, new Date(), a.at) }),
  tool({ name: 'update_patient', title: 'Change a patient', can: 'patients.edit', input: id.extend(updatePatientInput.shape), description: 'Change surname, first name and/or some patient fields: send only what changes. Returns the names and fields as saved, and in ignored any value not stored (field hidden by its condition, archived or computed). A field that becomes hidden is cleared. A key no field has is refused.', run: ({ db, user }, { id: patientId, ...a }) => updatePatient(db, user, patientId, a) }),
  tool({ name: 'update_stay', title: 'Change a stay', can: 'patients.edit', input: z.object({ admissionId: z.string() }).extend(updateStayInput.shape), description: 'Change some of an open stay’s fields: send only what changes. Returns the fields as saved and ignored values, as update_patient.', run: ({ db, user }, a) => updateStay(db, user, a.admissionId, { fields: a.fields }) }),

  /* ---- journal, stock, reports ---- */
  tool({ name: 'get_journal', title: 'Write-off journal', can: 'journal.view', readOnly: true, input: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }), description: 'The write-off journal for one day, corrections included.', run: ({ db }, a) => journalForDay(db, a.date) }),
  tool({ name: 'list_stock', title: 'Stock', can: 'stock.view', readOnly: true, input: none, description: 'Every active drug: stock, minimum, week’s use, days left, nearest expiry.', run: ({ db }) => listStock(db) }),
  tool({ name: 'get_drug', title: 'A drug', can: 'stock.view', readOnly: true, input: id.extend({ month: z.string().regex(/^\d{4}-\d{2}$/).optional() }), description: 'One drug: stock, batches on the shelf, a month’s movements, its fields raw (fields) and as people read them (fieldsText).', run: async ({ db }, a) => {
      const [d, defs] = await Promise.all([getDrug(db, a.id, a.month), listFieldDefs(db, 'drug')])
      return { ...d, fieldsText: readable(defs, 'drug', d.fields) }
    },
  }),
  tool({ name: 'create_drug', title: 'Add a drug', can: 'drugs.manage', input: drugInput, description: 'Add a drug: name, unit (амп., фл., табл., капс., шпр., пак.), minimum stock, drug fields (by key; see list_fields with object drug).', run: ({ db, user }, a) => createDrug(db, user, a) }),
  tool({ name: 'set_opening_stock', title: 'Opening stock', can: 'drugs.manage', input: openingInput, description: 'What is on the shelf when the ward starts using OpenWard: batches with quantity, expiry month (YYYY-MM) and batch number if known. Only for a drug with nothing recorded yet; afterwards stock changes by deliveries, write-offs and recounts, which nurses sign in the app.', run: ({ db, user }, a) => setOpeningStock(db, user, a) }),
  tool({ name: 'update_drug', title: 'Change a drug', can: 'drugs.manage', input: id.extend(drugPatch.shape), description: 'Change a drug: send only what changes (name, unit, minStock, and of its fields only the keys sent). Returns the drug as saved and any values not stored (ignored).', run: ({ db, user }, { id: drugId, ...a }) => updateDrug(db, user, drugId, a) }),
  tool({ name: 'report_catalog', title: 'Report columns', can: 'reports.run', readOnly: true, input: none, description: 'What reports can show: sources (administrations: one row per write-off; stock: one row per drug, opening, received, written off, corrections, closing; stays: one row per stay in the period) and their columns: key, label, kind (text, number, date, datetime), summable, and options for choice columns (filter by value, results show the label). Field columns are patient.<field key>, stay.<field key>, drug.<field key>.' , run: ({ db }) => reportCatalog(db) }),
  tool({ name: 'list_reports', title: 'Saved reports', can: 'reports.run', readOnly: true, input: none, description: 'Built-in (builtin:…, run or copy them) and saved reports (rpt_…) with their definitions.', run: ({ db }) => listReports(db) }),
  tool({ name: 'run_report', title: 'Run a report', can: 'reports.run', readOnly: true, input: runReportInput, description: 'Run a saved report by reportId, or a definition { source, columns, filters, groupBy }, for a period: from/to (YYYY-MM-DD) and, optionally, fromTime/toTime (HH:MM): the period starts on from at fromTime and ends on to at toTime, in the ward’s time zone (one stretch, not a window every day). Filters: { column, op, value } with the operators of field conditions (eq, neq, in, notIn, gt, gte, lt, lte, empty, notEmpty); choices by option value. An unknown column, grouping or filter, or a choice that isn’t an option, is refused. Returns rows (cells: labels for choices, numbers, ISO dates; datetimes are UTC instants, timeZone says the ward’s zone), count, totals of summable columns, and with groupBy one entry per group with its count and totals; rows: false leaves the rows out (for counts and sums). summary says in words what was run.', run: ({ db }, a) => runReport(db, a) }),
  tool({ name: 'create_report', title: 'Save a report', can: 'reports.run', input: saveReportInput, description: 'Save a report definition under a name of its own (names are unique), checked like run_report. To copy a built-in report, save its definition under a new name. Returns its id (rpt_…) and the report.', run: ({ db, user }, a) => saveReport(db, user, a) }),
  tool({ name: 'update_report', title: 'Change a report', can: 'reports.run', input: id.extend(reportPatch.shape), description: 'Change a saved report: send only what changes, its name and/or parts of its definition (columns, filters, groupBy); the rest stays, so renaming keeps its filters. Built-in reports don’t change: copy them with create_report. Returns the report.', run: ({ db, user }, { id: reportId, ...patch }) => updateReport(db, user, reportId, patch) }),
  tool({ name: 'archive_report', title: 'Remove a report', can: 'reports.run', input: id, description: 'Remove a saved report from the list (it is archived; the action log may still name it). Built-in reports stay.', run: ({ db, user }, a) => archiveReport(db, user, a.id) }),
]
