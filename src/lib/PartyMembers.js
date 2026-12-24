// Who gets the wedding party's RSVP toggle, where both answers accept (see
// Rsvp.jsx): Her Side and His Side on the Wedding Party page, plus the groom.
// Not the Special Assignments there, and nobody else in a member's household:
// they, and Elizabeth, get the usual accept / decline.
//
// Full names, as in the `guests` table: a first name alone would also catch
// any other guest who shares it. Someone who might be listed under a nickname
// is here under both. Keep in step with src/pages/WeddingParty.jsx.
const MEMBERS = [
  'Benjamin Meyer', 'Ben Meyer',

  'Emily Box',
  'Sara Williams',
  'Evelyn Ysselstein',
  'Melissa Hannus',
  'Cassidy Shortt',

  'Colin Bakker',
  'Joshua Meyer', 'Josh Meyer',
  'Todd Box',
  'Connor Caddigan',
  'Holden Ryder',
]

// Letters only, so stray spaces, capitals and accents never break a match.
const key = (name) => name.normalize('NFD').toLowerCase().replace(/[^a-z]/g, '')

const KEYS = new Set(MEMBERS.map(key))

export const isPartyMember = (guest) => KEYS.has(key(`${guest.first_name ?? ''}${guest.last_name ?? ''}`))
