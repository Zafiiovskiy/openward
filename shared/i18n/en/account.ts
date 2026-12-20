import type { Translation } from '../types'
import type { account as uk } from '../uk/account'

export const account: Translation<typeof uk> = {
  title: 'My account',
  open: '{name}, {role}. My account',
  switchUser: 'Switch user',
  nouns: { avatar: 'Photo' },
  avatar: {
    title: 'Photo',
    help: 'Shown in the menu, in the list of people at the station and next to your signature. We crop it to a circle and compress it to a few kilobytes.',
    choose: 'Choose a photo',
    change: 'Change photo',
    remove: 'Remove photo',
    removeConfirm: 'Remove your photo? Your initials will show instead.',
    alt: 'Photo: {name}',
    saved: 'Photo saved',
    removed: 'Photo removed',
    unreadable: 'This file could not be opened. Choose a JPEG, PNG or WebP photo.',
    tooBig: 'The file is too big: up to 30 MB.',
  },
  crop: {
    title: 'Crop the photo',
    help: 'Drag the photo so the face is inside the circle. The arrow keys move it too.',
    area: 'Photo to crop. Drag it or move it with the arrow keys.',
    zoom: 'Zoom',
    save: 'Save photo',
  },
  name: {
    title: 'Name',
    help: 'How you appear on beds, in the write-off journal and on signatures.',
    lastName: 'Surname',
    firstName: 'First name',
    patronymic: 'Patronymic',
    login: 'Login',
    role: 'Role',
    saved: 'Name saved',
  },
  language: {
    title: 'Language',
    help: 'Only for you, on any computer. An administrator sets the default for everyone in Settings.',
    label: 'Interface language',
    ward: 'Same as the ward',
    wardNow: 'Now: {language}',
    own: 'Always {language}',
  },
  validation: {
    required: 'Fill this in',
    tooLong: 'No longer than 60 characters',
    oneWord: 'One word, no spaces (join a double surname with a hyphen)',
    image: 'This is not a WebP, PNG or JPEG photo.',
    imageTooBig: 'The photo is too big: up to 200 KB after compression.',
  },
}
