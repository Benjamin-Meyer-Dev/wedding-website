import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Camera, ChevronDown } from 'lucide-react'
import Lightbox from '../components/Lightbox.jsx'
import { retryImage } from '../lib/RetryImage.js'
import './Story.css'

// Milestone photos live in src/assets/story, named after the milestone. Keyed by
// filename minus the extension, so either .jpg or .jpeg works and dropping a new
// photo into that folder is all it takes - no code change. A name with no
// matching file falls back to the themed camera tile, so the build never breaks
// on a photo that hasn't been added yet.
const PHOTOS = Object.fromEntries(
  Object.entries(import.meta.glob('../assets/story/*.{jpg,jpeg}', { eager: true, import: 'default' }))
    .map(([path, url]) => [path.split('/').pop().replace(/\.jpe?g$/i, ''), url])
)
const photo = (name) => PHOTOS[name] ?? ''

// Each large milestone photo also has a 960px-wide `Name-sm.jpg` beside it,
// and srcset lets the browser take that one whenever it's sharp enough: phones
// (a ~285px-wide photo on a 3x screen wants ~860px - which is why this isn't
// 720) and 1x desktops (724px at most). About half the download and a third
// less decoded bitmap. The full file still serves high-density desktops. A photo with no -sm copy just uses its
// one file, so adding a photo needs nothing extra (making a -sm copy is an
// optional saving, not a requirement).
const SMALL_W = 960
// Upper bound on the photo's on-screen width at each Story.css breakpoint:
// one column beside the line on phones; half the row less the gap above that,
// topping out at the 1520px column's half.
const PHOTO_DISPLAY_WIDTHS =
  '(max-width: 700px) calc(100vw - 108px), (max-width: 1200px) calc(50vw - 56px), (max-width: 1584px) calc(50vw - 68px), 724px'
const photoSrcSet = (name, fullW) => {
  const sm = PHOTOS[`${name}-sm`]
  return sm && fullW ? `${sm} ${SMALL_W}w, ${PHOTOS[name]} ${fullW}w` : undefined
}

// Pixel size of each milestone photo, so its box is reserved before the file
// arrives. Without it every photo landed at 0px tall and pushed the page
// down as it loaded (the column grows by thousands of px on a cold load), each
// time re-running the Favourites measure. A photo missing from this table
// still works - it just lays out the old way, once it has loaded.
const PHOTO_SIZES = {
  'First Met': [750, 578],
  'Prom': [750, 497],
  'Helicopter Ride': [1080, 720],
  'Mexico': [1600, 1066],
  'Uncle And Aunt': [1200, 1600],
  'Egypt': [1600, 1200],
  'Alberta': [1200, 1600],
  'Disney': [1200, 1600],
  'Proposal': [1200, 1599],
  'Stag & Doe': [1200, 1600],
  'Wedding': [1068, 1600],
}

// One entry per year, 2017 through 2027. Each milestone shows its one-line
// `text` large, then its date below with its small `title` beside it. The
// `title` is the photo's alt text too. `file` names the milestone's photo in
// src/assets/story.
const STORY = [
  { date: '2017', title: 'First photo together', text: 'And just like that, it was us.', file: 'First Met' },
  { date: '2018', title: "Biz's Prom", text: 'A night to remember.', file: 'Prom' },
  { date: '2019', title: 'Celebrating our two-year anniversary', text: 'Taking life to new heights.', file: 'Helicopter Ride' },
  { date: '2020', title: 'Mexico, our first trip abroad', text: 'Our first big adventure.', file: 'Mexico' },
  { date: '2021', title: 'Kathleen, our first niece, joins the family', text: 'Promoted to Auntie & Uncle.', file: 'Uncle And Aunt' },
  { date: '2022', title: 'An unforgettable trip to Egypt', text: 'A whole new world to explore.', file: 'Egypt' },
  { date: '2023', title: 'A not-so-relaxing vacation in Alberta', text: 'Making memories out west.', file: 'Alberta' },
  { date: '2024', title: 'Disney with our chosen family', text: 'A little bit of magic.', file: 'Disney' },
  { date: '2025', title: 'Finally, the proposal', text: 'The easiest yes.', file: 'Proposal' },
  { date: '2026', title: 'The best Stag and Doe we could have asked for', text: 'One last party before the big day.', file: 'Stag & Doe' },
  // An engagement photo stands in until there's one from the day: replace
  // Wedding.jpg (and Wedding-sm.jpg, and its size above) to swap it.
  { date: '2027', title: 'We finally get to say I do', text: 'The beginning of forever.', file: 'Wedding' },
]

// The collage at the foot of the page is whatever sits in src/assets/gallery -
// drop in as many photos as you like, in any mix of shapes, and the spill
// arranges them on its own. Sorted by filename (numerically, so 2.jpg lands
// before 10.jpg) to give the composition a stable order between builds. The
// first of them is the photo on top of the stack (see shuffledQueue).
const GALLERY_FILES = Object.entries(
  import.meta.glob('../assets/gallery/*.{jpg,jpeg,png,webp}', { eager: true, import: 'default' })
).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
const GALLERY = GALLERY_FILES.map(([, url]) => url)

// Each photo's [width, height], read from the file at build time by the
// image-size plugin in vite.config.js. The spill's layout depends on every
// photo's shape at once, so without these each lazy photo arriving would
// reshuffle the whole spread; with them it is settled before any has loaded,
// and every print's box is reserved too. null for a file it can't read, which
// is then measured once it loads.
const GALLERY_DIMS = import.meta.glob('../assets/gallery/*.{jpg,jpeg,png,webp}', { eager: true, import: 'default', query: '?size' })
const GALLERY_SIZES = GALLERY_FILES.map(([path]) => GALLERY_DIMS[path] ?? null)

// The collage always holds at least GALLERY_COUNT prints. The photos in the
// folder come first, and themed camera tiles stand in for the rest, so the
// section reads as the full wall it will be rather than a sparse handful. The
// stand-ins take the mix of shapes real photos come in - portraits, squares,
// wide landscapes - so the composition previews the real thing instead of a
// grid of identical boxes. Each photo dropped into the folder takes a tile's
// place; past GALLERY_COUNT photos there are no tiles at all.
const GALLERY_COUNT = 50
const PLACEHOLDER_RATIOS = [0.75, 1.33, 1, 0.67, 1.5, 0.56, 0.8, 1.78]
const BLANKS = Math.max(0, GALLERY_COUNT - GALLERY.length)
// Tiles only ever go after the photos, so a photo's index is the same here as
// in the lightbox, which is given the photos alone (see Favourites).
const GALLERY_CELLS = [...GALLERY, ...Array(BLANKS).fill('')]
const GALLERY_CELL_SIZES = [...GALLERY_SIZES, ...Array(BLANKS).fill(null)]

/* ================================================================
   Favourites: a stack of prints that spills across the table
   ================================================================ */

// How far the stage keeps scrolling past the point where it pins, as a multiple
// of the pinned height. This is the entire length of the spill and the one
// number to turn if it should feel quicker or slower.
const SPILL_TRAVEL = 1.9

// On a portrait screen - a phone - one screenful of table left every print
// about 48px across. There the table is made as tall as it takes for an
// ordinary print to come out MIN_PRINT across (a square one; a landscape print
// is a little wider and a portrait one a little narrower, at the same area),
// and the spread runs on down the page past the bottom of the screen. This is
// the number to turn for bigger or smaller prints on a phone - the table's
// height, and so how far there is to scroll, follows from it.
const MIN_PRINT = 104
// On that tall table, how long the stage stays pinned while the stack opens
// onto the first screenful, as a multiple of the pinned height. The rest of the
// spread lands as the page carries on scrolling.
const TALL_TRAVEL = 1
// Below the first screenful, a print lands when its spot has scrolled up to
// LAND_AT of the way down the screen, and leaves the stack FLIGHT screen
// heights of scrolling before that.
const LAND_AT = 0.62
const FLIGHT = 0.55

// A print counts as landed - and answers a hover - once no part of it is more
// than SETTLED_PX from where it comes to rest. Its flight eases out, so it
// spends a long stretch of scrolling creeping the last few px: waiting for it
// to arrive exactly left prints that looked settled ignoring the mouse, and
// always the ones at the bottom of the pile, which set off last.
const SETTLED_PX = 4

// The title starts out sitting TITLE_GAP px above the top of the stack, not
// up at the top of the table with a screenful of empty table between it and
// the photos. It flies up to its place over the first TITLE_RISE of the pinned
// stretch, ahead of the prints, which are still spreading out under it.
const TITLE_GAP = 22
const TITLE_RISE = 0.4

// Deterministic pseudo-random (mulberry32), seeded per photo. The pile and the
// spread land in exactly the same places on every visit and every build, so the
// collage has a fixed composition rather than reshuffling itself each load.
function seeded(seed) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// How big the stack is next to a spread print. It shrinks to 1 as the prints
// travel, which reads as the view pulling back to take in the whole table.
// The most it can be: `measure` takes less if the biggest print, scaled up,
// would no longer fit on the table.
const STACK_SCALE = 1.45

// How much of the table the spread may use, leaving a margin around it.
const SPREAD_X = 99
const SPREAD_Y = 99

// How far the prints lie askew once they've landed. Feature prints take a
// little over half of it (see compose).
const MAX_TILT = 18

// How tall a print `w` wide stands. The photo scales with the print; the white
// mount around it is the same few pixels whatever size it's printed at, so the
// border is carried through rather than folded into one aspect ratio - a few
// pixels out is enough to put the corner of one print over its neighbour.
function slotHeight(w, ratio, pad) {
  return (w - pad) / ratio + pad
}

// How much of the table each print is given, relative to the rest. Most get an
// ordinary share give or take a quarter, so even they aren't all one size, and
// one in every FEATURE_EVERY is a feature print given two to three times the
// room. Which print in each run is seeded: the features fall at uneven
// intervals but never back to back, and they're the same prints every visit.
const FEATURE_EVERY = 4
function weigh(count) {
  return Array.from({ length: count }, (_, i) => {
    const run = Math.floor(i / FEATURE_EVERY)
    const pick = run * FEATURE_EVERY + Math.floor(seeded(run * 7349 + 3)() * (FEATURE_EVERY - 1))
    const r = seeded(i * 92821 + 17)
    return i === pick ? 2.2 + r() * 0.8 : 0.75 + r() * 0.5
  })
}
const isFeature = (weight) => weight > 2

// The print on top of the stack is the one everyone sees first, so it gets the
// biggest share of all - above even the largest feature (3) - rather than
// whatever `weigh` dealt it, which could be one of the smallest, sitting on a
// feature print that showed round all its edges. Its size in the stack follows
// from its size in the spread, so this makes it the biggest print in both.
const TOP_WEIGHT = 4.5

// No two prints overlap once they've landed: there is always at least PRINT_GAP
// px of table between them (less on a very small table, where that would be a
// big share of a print).
const PRINT_GAP = 12
// About how much of the table the prints end up covering. `spread` makes them as
// big as will fit, so this doesn't set their size; it's what `measure` goes by
// to work out how tall a phone's table has to be for prints of MIN_PRINT.
const COVER = 0.6
// How `spread` finds that size. It starts with prints covering START_COVER of
// the table and grows them by GROWTH (in area) at a time. After each step it
// takes up to PART_STEPS passes to push apart the prints that now touch; if
// they're still jammed, the one most squeezed hops to the emptiest spot on the
// table and it tries again, up to HOPS times. Once even that doesn't clear
// them, the last size that did is the one used.
const START_COVER = 0.3
const GROWTH = 1.02
const PART_STEPS = 60
const HOPS = 8
// How finely the table is searched for that emptiest spot, along its long side.
const HOP_GRID = 24
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

// Where every print comes to rest, as offsets from the middle of a tw x th
// table, and how wide it is. Each print's area follows its weight. Everything is
// seeded and every loop is counted, so it comes out the same every time.
//
// `seat`, if given, is a print to start at { i, y } rather than wherever the
// scatter would deal it: the tall table uses it to keep the top of the stack
// in the first screenful (see `measure`).
function spread(ratios, weights, tilts, pad, tw, th, seat) {
  const n = ratios.length
  if (!n) return []
  const hw = tw / 2
  const hh = th / 2
  const unit = (tw * th) / weights.reduce((a, b) => a + b, 0)
  const gap = Math.min(PRINT_GAP, 0.1 * Math.sqrt(unit))

  // Each print as the turned rectangle it really is, mount included: half its
  // width and height (a, b), half its upright bounding box (bx, by), and half
  // its diagonal.
  const prints = tilts.map((tilt) => {
    const rad = (tilt * Math.PI) / 180
    return { cos: Math.cos(rad), sin: Math.sin(rad), w: 0, a: 0, b: 0, bx: 0, by: 0, diag: 0 }
  })
  const resize = (cover) => {
    prints.forEach((p, i) => {
      const set = (w) => {
        p.w = w
        p.a = w / 2
        p.b = slotHeight(w, ratios[i], pad) / 2
        p.bx = p.a * p.cos + p.b * Math.abs(p.sin)
        p.by = p.a * Math.abs(p.sin) + p.b * p.cos
      }
      set(Math.sqrt(unit * cover * weights[i] * ratios[i]))
      // Never bigger than the table itself - only a gallery of one or two
      // photos gets anywhere near that.
      const shrink = Math.min(1, (hw * 0.9) / p.bx, (hh * 0.9) / p.by)
      if (shrink < 1) set(p.w * shrink)
      p.diag = Math.sqrt(p.a * p.a + p.b * p.b)
    })
  }

  // The start: an even scatter over the table - a sunflower spiral, stretched
  // out to a rectangle so the corners get their share - with the prints dealt
  // onto it in a seeded order.
  const r = seeded(n * 104729 + 7)
  const deal = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[deal[i], deal[j]] = [deal[j], deal[i]]
  }
  const turn = r() * Math.PI * 2
  const x = new Array(n)
  const y = new Array(n)
  for (let k = 0; k < n; k++) {
    const reach = Math.sqrt((k + 0.5) / n)
    const cx = Math.cos(turn + k * GOLDEN_ANGLE)
    const cy = Math.sin(turn + k * GOLDEN_ANGLE)
    const stretch = reach / Math.max(Math.abs(cx), Math.abs(cy))
    x[deal[k]] = cx * stretch * hw
    y[deal[k]] = cy * stretch * hh
  }
  if (seat) {
    x[seat.i] = 0
    y[seat.i] = seat.y
  }

  // One pass: slide anything hanging off the table back onto it, then push
  // apart any two prints closer than the gap, the smaller one giving way more.
  // True if there was nothing to push. `squeeze` adds up how hard each print
  // was pushed.
  const squeeze = new Array(n)
  const part = () => {
    let clear = true
    squeeze.fill(0)
    for (let i = 0; i < n; i++) {
      const lx = hw - prints[i].bx
      const ly = hh - prints[i].by
      x[i] = Math.max(-lx, Math.min(lx, x[i]))
      y[i] = Math.max(-ly, Math.min(ly, y[i]))
    }
    for (let i = 0; i < n; i++) {
      const p = prints[i]
      for (let j = i + 1; j < n; j++) {
        const q = prints[j]
        const dx = x[j] - x[i]
        const dy = y[j] - y[i]
        // Most pairs are too far apart to touch whichever way they're turned.
        if (dx * dx + dy * dy >= (p.diag + q.diag + gap) ** 2) continue
        // How far apart the two turned rectangles are: look along each of
        // their four sides' directions and take the one showing the most
        // daylight. That's also the shortest way to part them.
        let apart = -Infinity
        let ux = 1
        let uy = 0
        for (let k = 0; k < 4; k++) {
          const side = k < 2 ? p : q
          const ax = k % 2 ? -side.sin : side.cos
          const ay = k % 2 ? side.cos : side.sin
          const d = dx * ax + dy * ay
          const room = Math.abs(d)
            - p.a * Math.abs(ax * p.cos + ay * p.sin) - p.b * Math.abs(ay * p.cos - ax * p.sin)
            - q.a * Math.abs(ax * q.cos + ay * q.sin) - q.b * Math.abs(ay * q.cos - ax * q.sin)
          if (room > apart) {
            apart = room
            ux = d < 0 ? -ax : ax
            uy = d < 0 ? -ay : ay
          }
        }
        // Half a pixel short of the gap is near enough, and saves chasing it.
        const push = gap - apart
        if (push <= 0.5) continue
        clear = false
        squeeze[i] += push
        squeeze[j] += push
        const give = (q.a * q.b) / (p.a * p.b + q.a * q.b)
        x[i] -= ux * push * give
        y[i] -= uy * push * give
        x[j] += ux * push * (1 - give)
        y[j] += uy * push * (1 - give)
      }
    }
    return clear
  }

  // Lift the print that's most squeezed for its size and put it down in the
  // emptiest spot on the table, clear of where it was: two big prints wedged
  // side by side across a phone would otherwise each find their own spot the
  // emptiest and stay stuck. Never the seated one.
  const cols = Math.max(6, Math.round(HOP_GRID * Math.min(1, tw / th)))
  const rows = Math.max(6, Math.round(HOP_GRID * Math.min(1, th / tw)))
  const hop = () => {
    let who = -1
    let worst = 0
    for (let i = 0; i < n; i++) {
      const tight = squeeze[i] / prints[i].diag
      if (tight > worst && i !== seat?.i) {
        worst = tight
        who = i
      }
    }
    if (who < 0) return
    const p = prints[who]
    let room = -Infinity
    let toX = x[who]
    let toY = y[who]
    for (let u = 0; u < cols; u++) {
      for (let v = 0; v < rows; v++) {
        const px = ((u / (cols - 1)) * 2 - 1) * (hw - p.bx)
        const py = ((v / (rows - 1)) * 2 - 1) * (hh - p.by)
        if (Math.abs(px - x[who]) < p.a * 2 && Math.abs(py - y[who]) < p.b * 2) continue
        let nearest = Infinity
        for (let j = 0; j < n && nearest > room; j++) {
          if (j === who) continue
          const q = prints[j]
          nearest = Math.min(nearest, Math.max(Math.abs(px - x[j]) - p.bx - q.bx, Math.abs(py - y[j]) - p.by - q.by))
        }
        if (nearest > room) {
          room = nearest
          toX = px
          toY = py
        }
      }
    }
    x[who] = toX
    y[who] = toY
  }

  const settles = () => {
    for (let h = 0; h <= HOPS; h++) {
      if (h) hop()
      for (let k = 0; k < PART_STEPS; k++) if (part()) return true
    }
    return false
  }

  // Only a size that settled clear is ever kept, which is what guarantees no
  // print lands on another. Should even the first size jam, go down from there
  // until one doesn't.
  let spots = null
  let cover = START_COVER
  while (cover < 1 && cover > 0.01) {
    resize(cover)
    if (settles()) {
      spots = prints.map((p, i) => ({ x: x[i], y: y[i], w: p.w }))
      cover *= GROWTH
    } else if (spots) break
    else cover *= 0.8
  }
  return spots ?? prints.map((p, i) => ({ x: x[i], y: y[i], w: p.w }))
}

// The order the prints leave the stack in. A seeded Fisher-Yates shuffle, so
// every print still gets its own evenly spaced turn - the pile empties at a
// steady rate rather than in clumps - but which one goes next has nothing to do
// with where it lands. Keyed off the index alone, the spread filled in like
// text on a page, left to right and top to bottom; dealt at random it opens out
// from all over at once.
//
// Except the first turn, which always goes to the first photo in the folder:
// the top of the stack is the one everyone sees first, and the biggest print
// of all (TOP_WEIGHT), so it's chosen rather than dealt. Naming a photo 01 is
// how to choose it. It trades turns with whichever print the shuffle had
// dealt the first one to, so the rest of the deal is untouched.
function shuffledQueue(count) {
  const queue = Array.from({ length: count }, (_, i) => i)
  const r = seeded(count * 7919 + 31)
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    const swap = queue[i]
    queue[i] = queue[j]
    queue[j] = swap
  }
  const first = queue.indexOf(0)
  if (first > 0) {
    queue[first] = queue[0]
    queue[0] = 0
  }
  return queue
}

// The fixed, seeded part of each print's composition: where it sits in the
// stack, how big a share of the table it gets, and how far it ends up tilted.
// Sizes, landing spots and turns are settled in `measure`, which is the only
// place that knows how big the table is and what shape each photo is.
//
// A stand-in tile among real photos is never a feature print: the big prints
// are there to show photos off, and a big empty tile reads as a hole in the
// spread. (A wall of nothing but tiles keeps them, as a preview of the real one.)
function compose(photos, queue) {
  const count = photos.length
  const anyPhoto = photos.some(Boolean)
  const weights = weigh(count).map((w, i) => {
    if (queue[i] === 0) return TOP_WEIGHT
    return anyPhoto && !photos[i] && isFeature(w) ? 1 : w
  })
  return Array.from({ length: count }, (_, i) => {
    const r = seeded(i * 48271 + 101)
    return {
      // The stack: near-centred, with just enough scatter that it reads as a
      // pile of separate prints and not one thick card.
      from: { x: 50 + (r() - 0.5) * 3, y: 50 + (r() - 0.5) * 2.4, rot: (r() - 0.5) * 10 },
      // Feature prints lie straighter: a big print at a steep angle looks
      // dropped rather than laid down.
      rot: (r() - 0.5) * 2 * MAX_TILT * (isFeature(weights[i]) ? 0.6 : 1),
      weight: weights[i],
    }
  })
}

function Favourites({ photos, sizes }) {
  const stageRef = useRef(null)
  const pinRef = useRef(null)
  const tableRef = useRef(null)
  const titleRef = useRef(null)
  const cueRef = useRef(null)
  const slots = useRef([])
  const places = useRef([])
  // The stack's scale at the start of the spill - STACK_SCALE, or less where
  // that would leave the biggest print hanging off the table (`measure`).
  const stackScale = useRef(STACK_SCALE)
  // How much scrolling the cue takes to fade out (`measure`).
  const cueSpan = useRef(1)
  // How far down the title sits at the start, so that it rests just above the
  // stack, and how much scrolling it takes to rise from there (`measure`).
  // `at` is what paint last wrote, so an unchanged frame is skipped.
  const title = useRef({ drop: 0, span: 1, at: null })
  const [open, setOpen] = useState(-1)
  // The photos without the stand-in tiles, which all come after them: what
  // the lightbox shows and steps through.
  const shown = useMemo(() => photos.filter(Boolean), [photos])

  // The shuffled order the stack deals itself out in on a table that fits the
  // screen, and the order the first screenful goes in on a tall one.
  const queue = useMemo(() => shuffledQueue(photos.length), [photos.length])

  // Put every print where it goes `s` px of scrolling past the point where the
  // stage pins. Written straight to the elements rather than through state:
  // this runs on every scroll frame, and forty React re-renders a frame is not
  // a thing to ask for.
  const paint = useCallback((s) => {
    // The nudge to keep going. Gone by the time the stack has visibly opened -
    // once the prints are moving, the movement is its own invitation.
    if (cueRef.current) cueRef.current.style.opacity = `${Math.max(0, 1 - s / cueSpan.current)}`
    // The title, on its way up from the stack. Eased out like the prints, so
    // it leaves quickly and settles into place.
    const head = titleRef.current
    if (head) {
      const k = Math.min(1, Math.max(0, s / title.current.span))
      const at = (title.current.drop * (1 - k) ** 3).toFixed(1)
      if (at !== title.current.at) {
        title.current.at = at
        head.style.transform = `translate3d(0, ${at}px, 0)`
      }
    }
    const n = slots.current.length
    for (let i = 0; i < n; i++) {
      const el = slots.current[i]
      const place = places.current[i]
      if (!el || !place || !place.to || !place.fromPx || !place.toPx) continue
      // Each print travels between its own two scroll points, [t0, t1], set in
      // `measure`. They're staggered, so the stack peels apart print by print
      // instead of every one of them leaving at once.
      const local = Math.min(1, Math.max(0, (s - place.t0) / (place.t1 - place.t0)))
      const e = 1 - (1 - local) ** 3 // ease-out only - it settles, never overshoots
      // Hover only lifts a print once it has landed in the spread (Story.css).
      // Without the gate, a cursor left resting over a spread print kept its
      // hover z-index as scrolling back up carried it home, and it rejoined
      // the stack on top of the pile instead of in its place. Landed means
      // within SETTLED_PX of its spot: what's left of its flight is (1 - e) of
      // `reach`. Checked before the skip below, which can stop a hair short
      // of e = 1.
      const landed = (1 - e) * place.reach < SETTLED_PX
      if (landed !== place.landed) {
        place.landed = landed
        el.toggleAttribute('data-landed', landed)
      }
      // Most prints are stationary at either end of their stagger. Do not keep
      // sending the same transform back through style/compositing as another
      // print moves.
      if (place.lastE != null && Math.abs(place.lastE - e) < 0.0005) continue
      place.lastE = e
      const { from, to } = place
      const x = place.fromPx.x + (place.toPx.x - place.fromPx.x) * e
      const y = place.fromPx.y + (place.toPx.y - place.fromPx.y) * e
      el.style.transform =
        `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%)` +
        ` rotate(${(from.rot + (to.rot - from.rot) * e).toFixed(3)}deg)` +
        ` scale(${(stackScale.current + (1 - stackScale.current) * e).toFixed(4)})`
    }
  }, [])

  useLayoutEffect(() => {
    const stage = stageRef.current
    const pin = pinRef.current
    const table = tableRef.current
    const scene = stage?.closest('.scene')
    if (!stage || !pin || !table || !scene) return

    // The seeded half of the composition. Fixed for the life of the section;
    // `measure` fills in each print's size and landing spot on top of it.
    places.current = compose(photos, queue)

    let frame = 0
    let pending = 0
    // Geometry is cached between scroll frames and refreshed by the observer
    // whenever the viewport, content host or any print changes size.
    let stickyTop = 0
    let rangeStart = 0
    // False until measure() has found a scroll range to play the spill over;
    // until then the prints are shown spread.
    let live = false
    // What measure() last pushed the pin down by (--fav-pin-offset), so the
    // navbar clearance underneath it can be read back out of the pin's `top`.
    let pinOffset = 0
    // The last settled spread, and what it was settled for.
    let settled = { spots: [], order: [], wave: 0 }
    let settledFor = ''

    // Scroll frames must contain no layout reads: reading client rects and then
    // writing forty positions forced a synchronous layout on every frame. The
    // range is refreshed by measure() whenever the host or a photo resizes.
    const track = () => {
      paint(live ? scene.scrollTop - rangeStart : Infinity)
    }

    const measure = () => {
      // The pinned height comes from the scene's own measurement rather than a
      // vh unit: this page scrolls inside `.scene.story`, and on a phone that
      // and the viewport differ by the height of the browser chrome. The foot
      // gap is read from --scene-bottom rather than repeated as a number here,
      // so it tracks the one every scene ends on.
      const baseTop = (parseFloat(getComputedStyle(pin).top) || 0) - pinOffset
      const footGap = parseFloat(getComputedStyle(scene).getPropertyValue('--scene-bottom')) || 0
      const avail = scene.clientHeight - baseTop - footGap
      // The screenful the pin shows while it's pinned.
      const viewH = Math.min(1100, Math.max(320, avail))

      // The collage runs the full width of the scene rather than sitting inside
      // `.story-inner`'s 1520px column - on a wide monitor that column was the
      // single biggest thing holding the photos down. Measured off the scene
      // rather than set in `vw`, which would count the scrollbar and push the
      // page sideways.
      const host = stage.parentElement
      const bleed = Math.max(0, (scene.clientWidth - host.clientWidth) / 2)
      stage.style.width = `${host.clientWidth + bleed * 2}px`
      stage.style.marginLeft = `${-bleed}px`

      // The title and its gap, above the table: whatever of the pin the table
      // doesn't fill.
      const tw = table.clientWidth
      const chrome = pin.clientHeight - table.clientHeight
      const fit = viewH - chrome
      // How tall the table has to be for an ordinary print to come out
      // MIN_PRINT across (see `spread` for how the prints share it out). Only a
      // portrait table - a phone - grows to it; on a landscape screen the
      // spread stays one screenful, pinned, as it was designed.
      const weights = places.current.map((q) => q.weight)
      const need = (MIN_PRINT ** 2 * weights.reduce((a, b) => a + b, 0))
        / (COVER * tw * (SPREAD_X / 100) * (SPREAD_Y / 100))
      const tall = tw > 0 && tw < fit && need > fit
      // How far the table runs on below the bottom of the screen.
      const overhang = tall ? Math.ceil(need - fit) : 0

      // Past the 1100 cap - a tall portrait screen - the pinned collage would
      // rest against the navbar with the whole leftover height empty under
      // it. Split that leftover above and below so it rests centred. (Not on
      // a tall table, which carries on below the screen anyway.)
      pinOffset = tall ? 0 : Math.max(0, Math.round((avail - viewH) / 2))
      stickyTop = baseTop + pinOffset
      stage.style.setProperty('--fav-pin-h', `${viewH + overhang}px`)
      stage.style.setProperty('--fav-pin-offset', `${pinOffset}px`)
      stage.style.setProperty('--fav-overhang', `${overhang}px`)
      stage.style.height = `${Math.round(viewH * (1 + (tall ? TALL_TRAVEL : SPILL_TRAVEL)) + overhang)}px`

      const th = table.clientHeight
      if (!tw || !th) return
      // The part of the table on screen while the stage is pinned - all of it,
      // unless it's tall.
      const view = th - overhang

      // Shapes come from the photo's own proportions, never from the laid-out
      // slot. Measuring the element fed the width this function had just
      // written straight back into its next run, and because offsetWidth and
      // offsetHeight are whole pixels that loop never settled: it flipped
      // between two roundings for ever, and forty prints sat there buzzing.
      // A photo's shape comes from its build-time size (GALLERY_SIZES) until it
      // has loaded, then from the decoded image - which is the same thing,
      // except for a camera JPEG the browser rotates by its EXIF orientation.
      // A photo with neither stands in as a square until its `load` re-runs
      // this.
      const ratios = places.current.map((_, i) => {
        const img = slots.current[i]?.querySelector('img')
        if (!img) return PLACEHOLDER_RATIOS[i % PLACEHOLDER_RATIOS.length]
        if (img.naturalWidth && img.naturalHeight) return img.naturalWidth / img.naturalHeight
        return sizes[i] ? sizes[i][0] / sizes[i][1] : 1
      })
      // The white mount, taken from the stylesheet rather than repeated here.
      const mount = slots.current.find(Boolean)?.firstElementChild
      const pad = mount ? 2 * parseFloat(getComputedStyle(mount).paddingLeft) : 0

      // The spread depends only on the table's size and the photos' shapes, and
      // this runs again for plenty of other reasons - every photo arriving,
      // the timeline above growing - so it's only re-settled when one of those
      // has actually changed.
      // A tall table is laid out for its width alone. Its height follows from
      // the width, and the screen's height - which a phone's browser bar
      // changes as it comes and goes, and the title's font changes as it
      // loads - only moves where the first screenful ends. Re-settling for
      // that would reshuffle the whole spread under the reader's thumb, for
      // the sake of which few prints count as the first screenful's.
      const count = places.current.length
      const settleFor = `${tall ? `tall/${tw}/${Math.ceil(need)}` : `${tw}x${th}`}/${pad}/${ratios.join(',')}`
      if (settleFor !== settledFor) {
        settledFor = settleFor
        // The turns. On a table that fits the screen, the shuffled queue. On a
        // tall one, the stack sits in the first screenful, so the prints that
        // land there go first, in queue order - the "wave" - and the rest
        // follow top to bottom, each as the page scrolls down to its spot.
        // The top of the stack always goes in the wave: it's the print that
        // stays on show while the stack opens, so it is started off in the
        // middle of the first screenful (`seat`) and settles near there.
        const top = queue.indexOf(0)
        let wave = count
        const rankFor = !tall ? () => queue : (spots) => {
          const first = []
          const rest = []
          for (let i = 0; i < count; i++) (i === top || th / 2 + spots[i].y < view ? first : rest).push(i)
          first.sort((a, b) => queue[a] - queue[b])
          rest.sort((a, b) => spots[a].y - spots[b].y)
          wave = first.length
          const rank = new Array(count)
          first.concat(rest).forEach((i, k) => { rank[i] = k })
          return rank
        }
        const spots = spread(
          ratios,
          weights,
          places.current.map((q) => q.rot),
          pad, (tw * SPREAD_X) / 100, (th * SPREAD_Y) / 100,
          tall && top >= 0 ? { i: top, y: (view - th) / 2 } : null,
        )
        const order = rankFor(spots)
        settled = { spots, order, wave }
      }
      const { spots, order, wave } = settled

      // Scaled up for the stack, the biggest print must still fit on the
      // screenful the stack sits in.
      let widest = 0
      let tallest = 0
      spots.forEach((spot, i) => {
        widest = Math.max(widest, spot.w)
        tallest = Math.max(tallest, slotHeight(spot.w, ratios[i], pad))
      })
      stackScale.current = Math.max(1, Math.min(STACK_SCALE, (tw * 0.85) / widest, (view * 0.85) / tallest))

      for (let i = 0; i < count; i++) {
        const el = slots.current[i]
        const place = places.current[i]
        const spot = spots[i]
        if (!el || !place || !spot) continue
        el.style.width = `${spot.w}px`
        // A print that leaves the stack early sits near the top of it, and
        // stays above the ones that leave after it, so those pass under it on
        // their way out. Once they've all landed, none of them touch.
        el.style.setProperty('--z', `${10 + (count - order[i])}`)
        place.to = { rot: place.rot }
        // left/top stay fixed at the table centre, so both endpoints are kept
        // as pixel offsets from it. Scroll frames then change transform only,
        // and the movement stays on the compositor instead of relaying out all
        // forty prints. The stack is centred in the first screenful of the
        // table, which on a tall table is above its centre.
        place.fromPx = {
          x: ((place.from.x - 50) / 100) * tw,
          y: ((place.from.y - 50) / 100) * view - overhang / 2,
        }
        place.toPx = { x: spot.x, y: spot.y }
        // The furthest any part of the print moves over its whole flight: the
        // distance its centre travels, plus what the turn and the shrink from
        // the stack's scale swing its corners through. `paint` reads how much
        // of it is still to come.
        const corner = Math.hypot(spot.w, slotHeight(spot.w, ratios[i], pad)) / 2
        place.reach = Math.hypot(place.toPx.x - place.fromPx.x, place.toPx.y - place.fromPx.y)
          + ((Math.abs(place.rot - place.from.rot) * Math.PI) / 180 + (stackScale.current - 1)) * corner
        place.lastE = null
      }

      // Where the title rests before the spill: TITLE_GAP above the highest
      // corner of the stack - each print's turned box, scaled up as the stack
      // is - rather than at the top of the table. Both are measured from the
      // pin (sticky, so it's their offsetParent), and offsetTop ignores the
      // transform paint() puts on the title.
      const head = titleRef.current
      let stackTop = Infinity
      for (let i = 0; i < count; i++) {
        const place = places.current[i]
        const spot = spots[i]
        if (!place?.fromPx || !spot) continue
        const rad = (place.from.rot * Math.PI) / 180
        const h = slotHeight(spot.w, ratios[i], pad)
        const half = (stackScale.current * (spot.w * Math.abs(Math.sin(rad)) + h * Math.abs(Math.cos(rad)))) / 2
        stackTop = Math.min(stackTop, th / 2 + place.fromPx.y - half)
      }
      title.current.drop = head && Number.isFinite(stackTop)
        ? Math.max(0, table.offsetTop + stackTop - TITLE_GAP - (head.offsetTop + head.offsetHeight))
        : 0
      title.current.at = null

      // Refresh the cached scroll range after every geometry change. The host
      // is observed below, so lazy timeline photos above this section cannot
      // leave these values stale as they load.
      const box = stage.getBoundingClientRect()
      const sceneBox = scene.getBoundingClientRect()
      rangeStart = scene.scrollTop + box.top - sceneBox.top - stickyTop
      const reach = scene.scrollHeight - scene.clientHeight - rangeStart
      // How long the stage stays pinned, and how far past that a tall table
      // carries on scrolling before its foot reaches the bottom of the screen.
      const pinned = Math.min(box.height - pin.offsetHeight, reach)
      const end = Math.min(pinned + overhang, reach)
      live = pinned > 0
      cueSpan.current = Math.max(1, pinned * 0.18)
      title.current.span = Math.max(1, pinned * TITLE_RISE)

      // Each print's two scroll points, in its turn. The wave is staggered
      // over the pinned stretch: each print sets off a little after the last,
      // and takes 0.6 of it to land. Below the first screenful, a print lands
      // as its spot passes LAND_AT of the way down the screen - squeezed up a
      // touch so the last of them still lands before the page runs out - and
      // sets off FLIGHT of a screen's scrolling before that, from the stack
      // now scrolled away above, so it drops in from the top of the screen.
      const below = (i) => chrome + th / 2 + spots[i].y - LAND_AT * viewH
      let deepest = 0
      for (let i = 0; i < count; i++) if (order[i] >= wave) deepest = Math.max(deepest, below(i))
      const squeeze = deepest > 0 ? Math.min(1, (end - pinned) / deepest) : 0
      const turns = Array.from({ length: count }, (_, i) => i).sort((a, b) => order[a] - order[b])
      let last = -Infinity
      for (const i of turns) {
        const place = places.current[i]
        if (!place) continue
        let t0
        let t1
        if (order[i] < wave) {
          t0 = (wave > 1 ? order[i] / (wave - 1) : 0) * 0.34 * pinned
          t1 = t0 + 0.6 * pinned
        } else {
          t1 = pinned + Math.max(0, below(i)) * squeeze
          t0 = t1 - FLIGHT * viewH
        }
        // Never ahead of the print above it in the stack.
        place.t0 = Math.max(t0, last)
        place.t1 = Math.max(t1, place.t0 + 1)
        last = place.t0
      }
      track()
    }

    // Debounced: the observer fires for the scene resizing, for the prints
    // changing size, and again for the re-layout `measure` itself causes.
    const schedule = () => {
      if (pending) return
      pending = requestAnimationFrame(() => { pending = 0; measure() })
    }
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => { frame = 0; track() })
    }

    measure()
    scene.addEventListener('scroll', onScroll, { passive: true })
    // The scene, the section the stage sits in, and the column that holds the
    // whole page - but deliberately not the prints: their size is this effect's
    // own output, so observing it had every measure schedule the next one.
    //
    // The column is the one that matters, and it was the one missing. Half of
    // what `measure` works out is where the collage SITS in the page, and the
    // timeline above it grows by thousands of pixels as its lazy photos arrive
    // (4.6k to 9.5k on a cold load here). Neither of the other two can see
    // that: the scene's own box is a fixed 100% of the viewport, and
    // `stage.parentElement` is `.story-fav`, which is exactly as tall as the
    // stage this effect sizes itself - so it only ever reports this effect's
    // own output back to it. With nothing re-measuring, the range kept its
    // first-frame values, `track` fell through to its no-range fallback and
    // painted the end of the spill, and the prints sat permanently spread with
    // nothing left to scroll. It looked fine on a warm cache, where the photos
    // are already decoded before the first measure runs, and broke on exactly
    // the load that matters: a phone opening the page for the first time.
    const ro = new ResizeObserver(schedule)
    ro.observe(scene)
    ro.observe(stage.parentElement)
    const column = stage.closest('.story-inner')
    if (column && column !== stage.parentElement) ro.observe(column)
    // The other way the collage moves without any observed box changing: NavBar
    // re-measures itself when the display font lands, which shifts
    // --content-top, and with it both the pin's resting offset and the spacer
    // above the page.
    let alive = true
    if (document.fonts) document.fonts.ready.then(() => { if (alive) schedule() })
    // What the prints are observed for instead. They're lazy, so most of them
    // report their proportions long after the first measure has run.
    const loading = []
    for (const el of slots.current) {
      const img = el?.querySelector('img')
      if (!img || img.complete) continue
      img.addEventListener('load', schedule)
      img.addEventListener('error', schedule)
      loading.push(img)
    }
    return () => {
      alive = false
      if (frame) cancelAnimationFrame(frame)
      if (pending) cancelAnimationFrame(pending)
      scene.removeEventListener('scroll', onScroll)
      for (const img of loading) {
        img.removeEventListener('load', schedule)
        img.removeEventListener('error', schedule)
      }
      ro.disconnect()
    }
  }, [photos, sizes, queue, paint])

  const step = useCallback((d) => {
    setOpen((i) => (i < 0 ? i : (i + d + shown.length) % shown.length))
  }, [shown.length])
  const close = useCallback(() => setOpen(-1), [])
  // The lightbox lifts its photo off this print, and puts it back there.
  const printFor = useCallback((i) => slots.current[i]?.firstElementChild ?? null, [])

  return (
    <section className="story-fav">
      <div className="story-fav-stage" ref={stageRef}>
        <div className="story-fav-pin" ref={pinRef}>
          <h2 className="section-title story-fav-title rev-fade" ref={titleRef} style={{ '--rd': '120ms' }}>A Few of Our Favourites</h2>
          <div className="story-fav-table rev-fade" ref={tableRef} style={{ '--rd': '220ms' }}>
            {photos.map((src, i) => (
              <div
                className="story-fav-slot"
                key={i}
                ref={(el) => { slots.current[i] = el }}
                /* --z, how high it lies in the stack, is set by `measure`:
                   on a tall table it depends on where the print lands. */
              >
                {src ? (
                  <button
                    type="button"
                    className="story-fav-print"
                    onClick={() => setOpen(i)}
                    aria-label={`Open photo ${i + 1} of ${shown.length}`}
                  >
                    {/* width/height only set the box's proportions before the
                        file arrives - CSS sizes it - so the stack is a pile of
                        prints from the first frame, not a pile of empty mounts.
                        decoding="sync": a print is redrawn while it moves - Safari
                        redraws a layer at every new scale as the stack zooms out,
                        and a phone short on memory drops decoded photos and has
                        to decode them again. With the default (auto), a browser
                        may decode a big photo in the background when it redraws
                        it mid-scroll and paint that frame without it, so prints
                        flickered blank as they zoomed out. Sync keeps the photo
                        in the same frame as its print. */}
                    <img src={src} width={sizes[i]?.[0]} height={sizes[i]?.[1]} alt="" loading="lazy" decoding="sync" draggable={false} onError={retryImage} />
                  </button>
                ) : (
                  /* A stand-in has nothing to open, so it's a plain print, not
                     a button: no zoom cursor, no tab stop, nothing announced.
                     The tile sits INSIDE the mount rather than replacing it,
                     so it matches the photos around it - white border and all -
                     instead of a flat card. */
                  <span className="story-fav-print story-fav-print--blank" aria-hidden="true">
                    <span
                      className={`story-fav-blank tone-${i % 3}`}
                      style={{ '--fav-ratio': PLACEHOLDER_RATIOS[i % PLACEHOLDER_RATIOS.length] }}
                    >
                      <Camera />
                    </span>
                  </span>
                )}
              </div>
            ))}
          </div>
          <span className="story-fav-cue" ref={cueRef} aria-hidden="true">
            Keep scrolling
            <ChevronDown />
          </span>
        </div>
      </div>
      {open >= 0 && open < shown.length && (
        <Lightbox
          photos={shown}
          index={open}
          onClose={close}
          onStep={step}
          printFor={printFor}
        />
      )}
    </section>
  )
}

export default function Story() {
  const ref = useRef(null)
  useEffect(() => { if (ref.current) ref.current.scrollTop = 0 }, [])
  // Milestones whose photo still failed after every retry. They show the
  // themed camera tile, like a year with no photo yet, rather than the
  // browser's broken image (an empty card with the alt text in its corner).
  const [failed, setFailed] = useState(() => new Set())
  const giveUp = (i) => setFailed((prev) => new Set(prev).add(i))

  return (
    <section className="scene story" ref={ref}>
      <div className="story-inner">
        <header className="page-head story-head">
          <h1 className="page-title rev" style={{ '--rd': '70ms' }}>Once Upon a Time</h1>
          <p className="page-sub rev" style={{ '--rd': '110ms' }}>
            A favourite memory from each year together.
          </p>
        </header>

        <div className="story-timeline">
          {STORY.map((s, i) => {
            const src = photo(s.file)
            const size = PHOTO_SIZES[s.file]
            const shown = src && !failed.has(i)
            return (
            <article
              className={`story-item${i % 2 ? ' story-item--right' : ''} rev-fade`}
              style={{ '--rd': `${180 + i * 50}ms`, '--i': `${i}`, '--n': `${STORY.length}` }}
              key={i}
            >
              <figure className={`story-photo${shown ? '' : ` story-photo--empty tone-${i % 3}`}`}>
                {/* Deliberately not loading="lazy". This page scrolls inside
                    `.scene.story`, not the window, so the browser only starts a
                    lazy photo about a screen ahead - on a phone connection a
                    reader scrolling at an ordinary pace reached most of them
                    while they were still blank boxes (and Safari is stingier
                    still with lazy images in a nested scroller). There are only
                    ten, so they all start downloading on arrival instead, in
                    page order, and are there by the time they're scrolled to. */}
                {shown
                  ? <img
                      src={src}
                      srcSet={photoSrcSet(s.file, size?.[0])}
                      sizes={PHOTO_DISPLAY_WIDTHS}
                      alt={s.title || s.date}
                      decoding="async"
                      draggable={false}
                      onError={(e) => retryImage(e, () => giveUp(i))}
                      className={size ? 'is-sized' : undefined}
                      style={size ? { '--ar': size[0] / size[1] } : undefined}
                    />
                  : <Camera aria-hidden="true" />}
              </figure>
              <div className="story-content">
                {s.text && <p className="story-text">{s.text}</p>}
                {/* The dot rides inside the year so it sits level with it,
                    wherever the text block lands and however the title beside
                    it wraps (see .story-dot). */}
                <span className="story-date">
                  <span className="story-year"><span className="story-dot" aria-hidden="true" />{s.date}</span>
                  {s.title && <>
                    <span className="story-sep" aria-hidden="true">·</span>
                    <span className="story-title">{s.title}</span>
                  </>}
                </span>
              </div>
            </article>
            )
          })}
        </div>

        <Favourites photos={GALLERY_CELLS} sizes={GALLERY_CELL_SIZES} />
      </div>
    </section>
  )
}
