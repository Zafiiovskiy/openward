import type { Migration } from 'kysely/migration'
import * as m0001 from './0001_init'
import * as m0002 from './0002_auth'
import * as m0003 from './0003_transfers'
import * as m0004 from './0004_fields_statuses'
import * as m0005 from './0005_reports'
import * as m0006 from './0006_ward_setup'
import * as m0007 from './0007_api_keys'
import * as m0008 from './0008_security'
import * as m0009 from './0009_preferences'
import * as m0010 from './0010_avatars'
import * as m0011 from './0011_stations'
import * as m0012 from './0012_writeoff_drafts'
import * as m0013 from './0013_session_client'

/** Migrations only ever add. Never edit one that has shipped; write the next. */
export const migrations: Record<string, Migration> = {
  '0001_init': m0001,
  '0002_auth': m0002,
  '0003_transfers': m0003,
  '0004_fields_statuses': m0004,
  '0005_reports': m0005,
  '0006_ward_setup': m0006,
  '0007_api_keys': m0007,
  '0008_security': m0008,
  '0009_preferences': m0009,
  '0010_avatars': m0010,
  '0011_stations': m0011,
  '0012_writeoff_drafts': m0012,
  '0013_session_client': m0013,
}
