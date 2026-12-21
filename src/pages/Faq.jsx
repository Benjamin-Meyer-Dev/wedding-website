import { useState } from 'react'
import { Shirt, Martini, Baby, Car, Clock, BedDouble, UserPlus, Bus } from 'lucide-react'
import './Faq.css'

// Every card in the deck is the same height: the height of the longest answer
// (parking, today), or Faq.css's per-tier floor if that's taller. So a longer
// answer here grows the WHOLE deck rather than clipping - keep them short.
// Ordered to follow the day: ceremony and who's invited, then the reception
// and where to stay, then getting there and back to the hotel.
const FAQS = [
  { icon: 'time', q: 'When should I arrive?', a: 'Church doors open at 1:30 PM. The ceremony will begin at 2:00 PM sharp, so please be seated before then.' },
  { icon: 'wear', q: 'What is the dress code?', a: 'We’d love for you to dress in church-friendly cocktail attire. Our wonderful wedding party will be dressed in blue on our special day!' },
  { icon: 'kids', q: 'Are kids invited?', a: 'As much as we love your little ones, we’ve decided to keep our wedding an adults-only celebration. Thanks for understanding!' },
  { icon: 'plusOne', q: 'Can I bring a plus-one?', a: 'To help us keep things intimate, we’re only able to accommodate the guests named on your invitation. Thank you for understanding!' },
  { icon: 'bar', q: 'Will there be an open bar?', a: 'Yes! Cocktails, wine, and a full bar until last call at 12:30 AM.' },
  { icon: 'hotel', q: 'Is there a hotel block?', a: 'Yes! We have a hotel block at the Delta Hotels Waterloo. See the Travel page for the link.' },
  { icon: 'parking', q: 'Is there parking, or should we arrange a ride?', a: 'Both the church and Rebel Creek have parking. Please make your own way to the reception, and don\'t leave your car at the church overnight. Your car can stay at Rebel Creek overnight while our shuttle takes you to the Delta Hotels Waterloo. See the Travel page for details.' },
  // TODO(couple): the shuttle's departure time and pickup spot are deliberately
  // left out rather than guessed — same rule as the blank hotel fields in
  // Travel.jsx. Add them here (and to the Travel page, which has no shuttle
  // section yet even though two answers point guests at it) once they're set.
  { icon: 'shuttle', q: 'How do we get back to the hotel?', a: 'Our shuttle will run from Rebel Creek to the Delta Hotels Waterloo at the end of the night, leaving approximately every half hour. There\'s no need to rush off the dance floor. Just hop on whichever shuttle suits you when you\'re ready to call it a night.' },
]

// One Lucide line icon per question topic.
const ICONS = { wear: Shirt, bar: Martini, kids: Baby, parking: Car, time: Clock, hotel: BedDouble, plusOne: UserPlus, shuttle: Bus }

function Icon({ name }) {
  const C = ICONS[name]
  return C ? <C aria-hidden="true" /> : null
}

export default function Faq() {
  // Only one card may be flipped at a time — track its index (null = none).
  // Flipping a different card flips the current one back.
  const [flipped, setFlipped] = useState(null)
  const toggle = (i) => setFlipped((cur) => (cur === i ? null : i))

  return (
    <section className="scene faq">
      <div className="faq-inner">
        <header className="page-head faq-head">
          <h1 className="page-title rev" style={{ '--rd': '70ms' }}>Flip for Answers</h1>
          <p className="page-sub rev" style={{ '--rd': '110ms' }}>
            Everything from the dress code to the drive home.
          </p>
        </header>

        <ul className="faq-grid">
          {FAQS.map((f, i) => (
            <li className="faq-cell rev-fade" style={{ '--rd': `${200 + i * 50}ms` }} key={i}>
              <div
                className={`faq-card${flipped === i ? ' is-flipped' : ''}`}
                role="button"
                tabIndex={0}
                aria-pressed={flipped === i}
                aria-label={`${flipped === i ? 'Hide answer' : 'Reveal answer'} for ${f.q}`}
                onClick={() => toggle(i)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(i) }
                }}
              >
                <div className="faq-card-inner">
                  <div className="faq-face faq-front">
                    <span className="faq-num" aria-hidden="true"><Icon name={f.icon} /></span>
                    <span className="faq-q">{f.q}</span>
                  </div>
                  <div className="faq-face faq-back">
                    <span className="faq-a">{f.a}</span>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
