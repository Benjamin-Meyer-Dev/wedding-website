import { ShoppingBag, ArrowUpRight, Clock, Truck, Mail, ListChecks } from 'lucide-react'
import amazonLogo from '../assets/registry/Amazon.jpg'
import './Registry.css'

// ---- Registries ----
// Each entry is one registry hosted on an outside site (Amazon, a honeymoon
// fund, a store). That site keeps the list and tracks what has been bought, so
// this page is only a set of links and stores nothing on our side.
//
// TODO(couple): paste each registry's public share link into `url`. Until one
// is set, its card shows "Coming Soon" instead of a dead link. Add or
// remove entries freely; the cards centre themselves and all come out the same
// size, the thank-you note included (one or two registries beside it read best).
//   label  small uppercase line above the heading, usually the store's name
//   name   the card's heading
//   note   a sentence under the heading (optional)
//   cta    the button text
//   image  a photo for the top of the card (optional; without one, a tinted
//          panel shows `Icon`). It fills the panel and is cropped to fit.
//   imageBg  for a logo on a flat colour: shows the image whole instead of
//          cropping it, on this colour (match the image's own background)
//   imageScale  with imageBg: enlarges (above 1) or shrinks (below 1) the logo
//          so its mark looks the same size as the other cards' (default 1)
const REGISTRIES = [
  {
    key: 'amazon',
    Icon: ShoppingBag,
    label: 'Amazon',
    name: 'A Bit of Everything',
    note: 'Items big and small, for every room and every occasion.',
    url: 'https://www.amazon.ca/wedding/guest-view/3O2BRVDRTY165',
    cta: 'View Registry',
    image: amazonLogo,
    imageBg: '#ae947d',
    // its mark only fills ~60% of the image
    imageScale: 1.3,
  },
]

// ---- Gift details ----
// The strip under the cards. Phones give each one a single line, title and text
// together: keep the pair under ~55 characters.
// TODO(couple): confirm the Amazon registry has your shipping address on it
// (without one, guests have to ask you where to send things).
const DETAILS = [
  { Icon: Truck, title: 'Sending a gift?', text: 'Amazon can ship it right to us.' },
  { Icon: Mail, title: 'Bringing a card?', text: 'We’ll have a box at the reception.' },
  { Icon: ListChecks, title: 'What’s still available?', text: 'The list is always up to date.' },
]

// Only the button is the link; the rest of the card is plain content. Without
// a url the button is a greyed "coming soon" label instead.
function RegistryCard({ registry: r, i }) {
  const { Icon } = r
  const live = Boolean(r.url)

  return (
    <div
      className={`reg-card glass rev-fade${live ? '' : ' is-pending'}`}
      style={{ '--rd': `${160 + i * 90}ms` }}
    >
      <div
        className={`reg-card-art tone-${i % 3}`}
        style={r.imageBg ? { background: r.imageBg } : undefined}
        aria-hidden="true"
      >
        {r.image
          ? <span
              className={`reg-card-photo${r.imageBg ? ' reg-card-photo--contain' : ''}`}
              style={{ backgroundImage: `url(${r.image})`, '--logo-scale': r.imageScale }}
            />
          : <Icon className="reg-card-art-icon" />}
      </div>
      <div className="reg-card-body">
        <span className="reg-card-label">{r.label}</span>
        <h2 className="reg-card-name">{r.name}</h2>
        {r.note && <p className="reg-card-note">{r.note}</p>}
        <div className="reg-card-foot">
          {live ? (
            <a className="reg-card-cta" href={r.url} target="_blank" rel="noopener noreferrer">
              {r.cta} <ArrowUpRight aria-hidden="true" />
              <span className="reg-sr">(opens in a new tab)</span>
            </a>
          ) : (
            <span className="reg-card-cta reg-card-cta--pending">
              <Clock aria-hidden="true" /> Coming Soon
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

// The outline of the note's paper, a page torn out of a ring-bound notebook:
// cut clean along the top, right and bottom, ragged down the left where it came
// off the rings, with a scrap left hanging at the bottom corner. A clip-path
// whose nudges are in px, so the tear is as fine on a phone as on a desktop,
// and seeded, so it is the same page on every visit. (The punched holes are a
// mask, in Registry.css.)
const TORN_PAGE = (() => {
  let seed = 11
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const STEPS = 64
  let drift = 2
  const tear = Array.from({ length: STEPS }, (_, k) => {
    drift += (rand() * 5 - drift) * 0.5
    const up = 97 - ((k + 0.15 + rand() * 0.7) / STEPS) * 96
    return `${(drift + rand() * 0.9).toFixed(2)}px ${up.toFixed(2)}%`
  })
  return `polygon(${[
    '3px 1px', '34% 0', '71% 0.8px', 'calc(100% - 5px) 0', 'calc(100% - 1.5px) 1.5px', '100% 5px',
    'calc(100% - 0.8px) 42%', '100% 78%', 'calc(100% - 0.6px) calc(100% - 6px)',
    '66% calc(100% - 5px)', '30% calc(100% - 5.8px)', '37px calc(100% - 5px)',
    '32px calc(100% - 6.5px)', '27px calc(100% - 3px)', '19px calc(100% - 2.4px)', '13px 100%', '8px calc(100% - 4px)',
    ...tear,
  ].join(',')})`
})()

// The flower at the foot of the note, drawn in the same pen: five full petals
// around a small centre, on a stem with two leaves. The petals are one shape
// turned about the centre, each at a slightly different angle and size (and the
// drawing is uneven to begin with), so it looks sketched rather than stamped.
const PETALS = [[-2, 1.02], [70, 0.97], [141, 1.03], [215, 0.98], [287, 1.04]]

function Doodle() {
  return (
    <svg
      className="reg-letter-doodle" viewBox="-29 -28 58 88" fill="none" stroke="currentColor"
      strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    >
      {PETALS.map(([turn, size]) => (
        <g key={turn} transform={`rotate(${turn}) scale(${size})`}>
          <path d="M0 -3C-5 -6 -10.5 -13 -7.6 -20C-5.8 -24.2 -2 -24.4 0.4 -25.6C3.4 -24.2 7 -23 8.2 -18.6C9.6 -12.6 4.6 -6 0 -3Z" />
          <path d="M0.1 -7.5C-0.4 -10.5 0.6 -13 0.3 -16" strokeWidth="0.8" />
        </g>
      ))}
      <circle r="2.7" />
      {/* the stem comes out between the two lower petals */}
      <path d="M0.2 8C1.4 20 3.6 34 -5 57" />
      <path d="M1.6 33C7 24 15 21 22.5 21.5C20 30 11.5 35.5 1.6 33ZM1.6 33C8 30.5 13 27 17 24.4" />
      <path d="M-0.4 43C-6 34 -13.5 32 -20.5 33.5C-17.5 41 -9.5 45.5 -0.4 43ZM-0.4 43C-6 41 -11 38.4 -15.4 35.8" />
    </svg>
  )
}

// The thank-you note: the same size as the registries' cards, but handwritten on
// a page from a notebook (see "Thank-you note" in Registry.css). The letter's
// last word is a span so that, on phones, it can hold the flower's place.
function ThankYou({ i }) {
  return (
    <article className="reg-letter rev-fade" style={{ '--rd': `${160 + i * 90}ms`, '--torn-page': TORN_PAGE }}>
      <div className="reg-letter-page">
        <h2 className="reg-letter-to">Dear Family &amp; Friends,</h2>
        <p className="reg-letter-text">
          Having you with us is the greatest gift. If you choose to give something
          more, thank you. It means so much as we start our life{' '}
          <span className="reg-letter-end">together.</span>
        </p>
        <p className="reg-letter-from">
          <span className="reg-letter-love">With love,</span>{' '}
          <span className="reg-letter-names">Elizabeth &amp; Benjamin</span>
        </p>
      </div>
      <Doodle />
    </article>
  )
}

export default function Registry() {
  return (
    <section className="scene registry">
      {/* the registries, plus the note */}
      <div className="registry-inner" style={{ '--reg-count': REGISTRIES.length + 1 }}>
        <header className="page-head registry-head">
          <h1 className="page-title rev" style={{ '--rd': '70ms' }}>Gifts &amp; Good Wishes</h1>
          <p className="page-sub rev" style={{ '--rd': '110ms' }}>
            Our registry, and a little thank-you from us.
          </p>
        </header>

        <div className="reg-cards">
          {REGISTRIES.map((r, i) => <RegistryCard key={r.key} registry={r} i={i} />)}
          <ThankYou i={REGISTRIES.length} />
        </div>

        <ul className="reg-details glass rev-fade" style={{ '--rd': `${240 + REGISTRIES.length * 90}ms` }}>
          {DETAILS.map(({ Icon, title, text }) => (
            <li className="reg-detail" key={title}>
              <Icon aria-hidden="true" />
              <p>
                <strong className="reg-detail-title">{title}</strong>{' '}
                <span className="reg-detail-text">{text}</span>
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
