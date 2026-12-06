import { ShoppingBag, ArrowUpRight, Clock } from 'lucide-react'
import amazonLogo from '../assets/Amazon.jpg'
import walmartLogo from '../assets/Walmart.jpg'
import './Registry.css'

// ---- Registries ----
// Each entry is one registry hosted on an outside site (Amazon, a honeymoon
// fund, a store). That site keeps the list and tracks what has been bought, so
// this page is only a set of links and stores nothing on our side.
//
// TODO(couple): paste each registry's public share link into `url`. Until one
// is set, its card shows "Coming Soon" instead of a dead link. Add or
// remove entries freely; the cards centre themselves and all come out the same
// size (one to three read best).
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
    name: 'For Our First Home',
    note: 'Home and kitchen pieces for our first place together.',
    url: null,
    cta: 'View Registry',
    image: amazonLogo,
    imageBg: '#ae947d',
    // its mark fills ~60% of the image, the Walmart spark ~80%
    imageScale: 1.3,
  },
  {
    key: 'walmart',
    Icon: ShoppingBag,
    label: 'Walmart',
    name: 'The Everyday Essentials',
    note: 'Everyday essentials to help us settle in.',
    url: null,
    cta: 'View Registry',
    image: walmartLogo,
    imageBg: '#0253e3',
  },
]

// The whole card is the link, so a tap anywhere on it opens the registry.
// Without a url it renders as a plain block with the "coming soon" state.
function RegistryCard({ registry: r, i }) {
  const { Icon } = r
  const live = Boolean(r.url)
  const Tag = live ? 'a' : 'div'
  const linkProps = live ? { href: r.url, target: '_blank', rel: 'noopener noreferrer' } : {}

  return (
    <Tag
      className={`reg-card glass rev-fade${live ? '' : ' is-pending'}`}
      style={{ '--rd': `${160 + i * 90}ms` }}
      {...linkProps}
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
            <span className="reg-card-cta">
              {r.cta} <ArrowUpRight aria-hidden="true" />
              <span className="reg-sr">(opens in a new tab)</span>
            </span>
          ) : (
            <span className="reg-card-cta reg-card-cta--pending">
              <Clock aria-hidden="true" /> Coming Soon
            </span>
          )}
        </div>
      </div>
    </Tag>
  )
}

export default function Registry() {
  return (
    <section className="scene registry">
      <div className="registry-inner">
        <header className="page-head registry-head">
          <h1 className="page-title rev" style={{ '--rd': '70ms' }}>Gifts &amp; Good Wishes</h1>
          <p className="page-sub rev" style={{ '--rd': '110ms' }}>
            Having you with us is the greatest gift. If you would like to give
            something more, our registries are below.
          </p>
        </header>

        <div className="reg-cards" style={{ '--reg-count': REGISTRIES.length }}>
          {REGISTRIES.map((r, i) => <RegistryCard key={r.key} registry={r} i={i} />)}
        </div>

        <p className="reg-foot rev-fade" style={{ '--rd': `${240 + REGISTRIES.length * 90}ms` }}>
          Each store keeps its list up to date as gifts are bought, so you will
          always see what is still available.
        </p>
      </div>
    </section>
  )
}
