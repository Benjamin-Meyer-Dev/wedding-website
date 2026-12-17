import { useLayoutEffect, useRef } from 'react'
import { Crown, Flower, Flower2, Gem, ShieldCheck, User } from 'lucide-react'
import './Party.css'

// Portraits live in src/assets/party, already cropped square on the face so the
// circle has nothing left to trim. Each person has a pair - `Name.jpg` at 144px
// and `Name-2x.jpg` at 288px - and the browser fetches only the one its pixel
// density calls for (see .party-photo--img in Party.css). Keyed by filename
// minus the extension, so adding someone is a matter of dropping the pair in.
const PHOTOS = Object.fromEntries(
  Object.entries(import.meta.glob('../assets/party/*.jpg', { eager: true, import: 'default' }))
    .map(([path, url]) => [path.split('/').pop().replace(/\.jpg$/i, ''), url])
)
const photo = (key) => (key && PHOTOS[key]) || ''

// Two sides of the aisle. Every person gets the same card; the lead (Maid of
// Honor / Best Man) is marked `lead: true` and picks up extra accents only —
// same size as everyone else. `BadgeIcon` puts a small icon badge on the
// photo (leads, flower girl, ring bearer). A `photo` naming a file that isn't
// there falls back to the placeholder icon, so the build never breaks on a
// portrait that hasn't been added yet. A card shared by two people takes a list
// of photos, and an empty entry is a blank circle until its photo is added; it
// can take a list of badges too, one per circle, in the same order.
const HER_SIDE = {
  key: 'her',
  label: 'Her Side',
  people: [
    { role: 'Maid of Honor', name: 'Emily Box', blurb: 'Sister, built-in best friend and full-time hotline for advice, gossip, life updates and lonely car rides.', photo: 'Emily', lead: true, BadgeIcon: Flower2 },
    { role: 'Bridesmaid', name: 'Sara Williams', blurb: 'Childhood bestie and trusted recipient of every insignificant life update.', photo: 'Sara' },
    { role: 'Bridesmaid', name: 'Evelyn Ysselstein', blurb: 'Sunset swims, paddle board partner, and a lifelong battle over who finishes the book first.', photo: 'Evelyn' },
    { role: 'Bridesmaid', name: 'Melissa Hannus', blurb: 'Loyal friend, adventure partner, and only slightly obsessed with her dog.', photo: 'Melissa' },
    { role: 'Bridesmaid', name: 'Cassidy Shortt', blurb: 'The reason my bookshelf is full and my coffee budget is empty.', photo: 'Cassidy' },
  ],
}

const HIS_SIDE = {
  key: 'his',
  label: 'His Side',
  people: [
    { role: 'Best Man', name: 'Colin Bakker', blurb: 'High school friend, climbing accomplice, and firm believer that studying for math tests was optional.', photo: 'Colin', lead: true, BadgeIcon: Crown },
    { role: 'Groomsman', name: 'Joshua Meyer', blurb: 'The brother who went to the Yukon to study moss and came back knowing how to cook Spam.', photo: 'Josh' },
    { role: 'Groomsman', name: 'Todd Box', blurb: 'Part inherited brother, part handyman, part outdoorsman, and somehow responsible for three kids.', photo: 'Todd' },
    { role: 'Groomsman', name: 'Connor Caddigan', blurb: 'High school friend, former Big Red pilot, and victim of a golf swing that has never met a fairway it couldn’t avoid.', photo: 'Connor' },
    { role: 'Groomsman', name: 'Holden Ryder', blurb: 'Ben’s personal breaking-news service, fantasy football consultant, and occasional financial advisor specializing in unnecessary gambling.', photo: 'Holden' },
  ],
}

// Neither side's: centred under the two columns, in a tone halfway between
// them (see .party-side--both). Cecilia and Eleanor's card is a placeholder for
// now - a card leaves out any role or blurb it doesn't have yet, and each empty
// photo entry is a blank circle until its portrait is added.
const BOTH_SIDES = {
  key: 'both',
  label: 'Both Sides',
  people: [
    { role: 'Flower Boy & Ring Bearer', name: 'Timothy and Kathleen Box', blurb: 'Scattering petals and delivering the rings, with great ceremony.', photo: ['Timothy', 'Kathleen'], BadgeIcon: [Flower, Gem] },
    // TODO(couple): the blurb is filler until the real one is written.
    { role: 'Ring Security', name: 'Cecilia Beechey and Eleanor Box', blurb: 'Standing guard over the rings, and taking the job very seriously.', photo: ['', ''], BadgeIcon: [ShieldCheck, ShieldCheck] },
  ],
}

function Photo({ name, tone, Badge }) {
  const src = photo(name)
  const src2x = photo(`${name}-2x`) || src
  return (
    <figure
      className={`party-photo tone-${tone}${src ? ' party-photo--img' : ''}`}
      style={src ? { '--photo': `url(${src})`, '--photo-2x': `url(${src2x})` } : undefined}
    >
      {!src && <User aria-hidden="true" />}
      {Badge && <span className="party-badge" aria-hidden="true"><Badge /></span>}
    </figure>
  )
}

function Person({ person, tone, delay }) {
  const photos = [].concat(person.photo)
  // A list gives each circle its own badge; a single badge goes on the last.
  const badgeFor = (i) => (Array.isArray(person.BadgeIcon)
    ? person.BadgeIcon[i]
    : i === photos.length - 1 ? person.BadgeIcon : null)
  return (
    <article
      className={`party-person${person.lead ? ' party-person--lead' : ''}${photos.length > 1 ? ' party-person--pair' : ''} rev-fade`}
      style={{ '--rd': `${delay}ms` }}
    >
      <div className={`party-photos${photos.length > 1 ? ' party-photos--pair' : ''}`}>
        {photos.map((name, i) => <Photo key={i} name={name} tone={(tone + i) % 3} Badge={badgeFor(i)} />)}
      </div>
      <div className="party-person-body">
        {person.role && <span className="party-role">{person.role}</span>}
        <h3 className="party-name">{person.name}</h3>
        {person.blurb && <p className="party-blurb">{person.blurb}</p>}
      </div>
    </article>
  )
}

function Side({ side, baseDelay }) {
  return (
    <section className={`party-side party-side--${side.key}`}>
      <h2 className="party-side-title rev" style={{ '--rd': `${baseDelay}ms` }}>{side.label}</h2>
      <div className="party-people">
        {side.people.map((p, i) => (
          <Person key={p.name} person={p} tone={i % 3} delay={baseDelay + 50 + i * 40} />
        ))}
      </div>
    </section>
  )
}

// Every card on the page shares one height, across BOTH sides. Each side is
// its own grid, so `grid-auto-rows: 1fr` alone only levels a column against
// itself - zoom in and one side's blurbs wrap sooner, leaving the two columns
// at different heights. This measures the tallest card's natural height and
// hands it to all of them as --party-card-h. Re-measured whenever the width
// changes (resize and browser zoom both do that) and once the web fonts land.
// A card with two circles is left out of the measuring: with less room for its
// words it can run taller on a phone, and it does so alone rather than
// stretching every other card on the page to match.
function useEqualCardHeights() {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    const measure = () => {
      root.style.removeProperty('--party-card-h')
      const cards = root.querySelectorAll('.party-person:not(.party-person--pair)')
      const tallest = Math.max(0, ...Array.from(cards, (c) => c.offsetHeight))
      if (tallest) root.style.setProperty('--party-card-h', `${tallest}px`)
    }
    measure()
    // Width only: setting the height grows the container, which would otherwise
    // re-fire the observer in a loop.
    let width = root.clientWidth
    const ro = new ResizeObserver(() => {
      if (root.clientWidth === width) return
      width = root.clientWidth
      measure()
    })
    ro.observe(root)
    document.fonts?.ready.then(measure)
    return () => ro.disconnect()
  }, [])
  return ref
}

export default function WeddingParty() {
  const sidesRef = useEqualCardHeights()
  return (
    <section className="scene party">
      <div className="party-inner">
        <header className="page-head party-head">
          <h1 className="page-title rev" style={{ '--rd': '70ms' }}>By Our Sides</h1>
          <p className="page-sub rev" style={{ '--rd': '110ms' }}>
            The family and friends standing with us on the big day.
          </p>
        </header>

        <div className="party-sides" ref={sidesRef}>
          <Side side={HER_SIDE} baseDelay={190} />
          <div className="party-divider" aria-hidden="true"><span className="party-amp">&amp;</span></div>
          <Side side={HIS_SIDE} baseDelay={220} />
          {/* its own full-width row under both columns (Party.css) */}
          <Side side={BOTH_SIDES} baseDelay={300} />
        </div>
      </div>
    </section>
  )
}
