import type { Translation } from '../types'
import type { localization as uk } from '../uk/localization'

export const localization: Translation<typeof uk> = {
  title: 'Language',
  intro: 'The language OpenWard speaks to everyone who has not chosen their own, and on the sign-in page. Anyone can choose their own language in their account.',
  defaultLabel: 'Default language',
  options: {
    uk: 'For everyone who has not chosen another',
    en: 'For English-speaking staff and visitors',
  },
  ownChoice: 'You read in another language because you chose it for yourself. Change it in your account (your name at the bottom of the menu).',
  saved: 'Ward language saved',
  data: 'Names you set yourselves (rooms, fields, statuses, drugs) stay as they were written.',
}
