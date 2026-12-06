import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Camera, ChevronDown } from 'lucide-react'
import './Story.css'

// Milestone photos live in src/assets, named after the milestone. Keyed by
// filename minus the extension, so either .jpg or .jpeg works and dropping a new
// photo into that folder is all it takes - no code change. A name with no
// matching file falls back to the themed camera tile, so the build never breaks
// on a photo that hasn't been added yet.
const PHOTOS = Object.fromEntries(
  Object.entries(import.meta.glob('../assets/*.{jpg,jpeg}', { eager: true, import: 'default' }))
    .map(([path, url]) => [path.split('/').pop().replace(/\.jpe?g$/i, ''), url])
)
const photo = (name) => PHOTOS[name] ?? ''

// Each large milestone photo also has a 960px-wide `Name-sm.jpeg` beside it,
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
  'Started Dating': [1200, 1600],
  'Prom': [750, 497],
  'Helicopter Ride': [1080, 720],
  'Mexico': [1600, 1066],
  'Uncle And Aunt': [1200, 1600],
  'Egypt': [1600, 1200],
  'Alberta': [1200, 1600],
  'Disney': [1200, 1600],
  'Proposal': [1200, 1599],
  'Stag & Doe': [1200, 1600],
}

// One entry per year, 2016 through 2027. `title` is optional - a year with none
// still renders as a dated slot on the timeline, ready to fill in. Add a `text`
// field to any entry to show a description under its title. The photo's file
// name is the title, unless the entry gives a different one as `file`.
const STORY = [
  { date: '2016', title: 'First Met', text: 'Where it all started.', photo: photo('First Met') },
  { date: '2017', title: 'Started Dating', text: 'And just like that, it was us.', photo: photo('Started Dating') },
  { date: '2018', title: 'Prom', text: 'A night to remember.', photo: photo('Prom') },
  { date: '2019', title: 'Helicopter Ride', text: 'Taking life to new heights.', photo: photo('Helicopter Ride') },
  { date: '2020', title: 'Mexico', text: 'Our first big adventure.', photo: photo('Mexico') },
  { date: '2021', title: 'Uncle and Aunt', text: 'Promoted to Auntie & Uncle.', file: 'Uncle And Aunt', photo: photo('Uncle And Aunt') },
  { date: '2022', title: 'Egypt', text: 'A whole new world to explore.', photo: photo('Egypt') },
  { date: '2023', title: 'Alberta', text: 'Making memories out west.', photo: photo('Alberta') },
  { date: '2024', title: 'Disney', text: 'A little bit of magic.', photo: photo('Disney') },
  { date: '2025', title: 'Proposal', text: 'The easiest yes.', photo: photo('Proposal') },
  { date: '2026', title: 'Stag & Doe', text: 'One big celebration before the big day.', photo: photo('Stag & Doe') },
  // A Wedding.jpg dropped into src/assets shows up here on its own.
  { date: '2027', title: 'Wedding', text: 'The beginning of forever.', photo: photo('Wedding') },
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

// Until the folder has anything in it, stand in a full wall of themed tiles, so
// the section reads as the collage it will be rather than a sparse handful. The
// stand-ins take the mix of shapes real photos come in - portraits, squares,
// wide landscapes - so the composition previews the real thing instead of a
// grid of identical boxes. The moment a photo lands in the folder the whole
// fallback drops out.
const PLACEHOLDER_COUNT = 40
const PLACEHOLDER_RATIOS = [0.75, 1.33, 1, 0.67, 1.5, 0.56, 0.8, 1.78]
const GALLERY_CELLS = GALLERY.length ? GALLERY : Array.from({ length: PLACEHOLDER_COUNT }, () => '')
const GALLERY_CELL_SIZES = GALLERY.length ? GALLERY_SIZES : GALLERY_CELLS.map(() => null)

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

// How much of the table the pile may cover, leaving a margin around it.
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

// How much of the table the prints would cover laid edge to edge. The heap
// settles into a rounded shape that leaves the table's corners bare, so even a
// share under 1 has the prints crowding into each other - enough to read as a
// pile while their edges and corners do the overlapping, not their faces. At 1
// the middle was so packed that a few prints were buried down to half.
const COVER = 0.9
// How far one print may slide over another, as a share of the smaller one's
// size - so a big print can't swallow a small one, and no single neighbour
// hides more than this of anything. More is allowed in the middle of the pile
// than out at its edge, which is what makes the middle read as the heap and
// the outside as the prints that skidded off it.
const OVERLAP_MID = 0.14
const OVERLAP_EDGE = 0.05
// The settle: how many passes it takes, and how hard each one draws the prints
// back in toward the middle.
const SETTLE_STEPS = 160
const GRAVITY = 0.025
// How far past its bounding box's edges a print's settling ellipse reaches.
const ELLIPSE_REACH = 1.12
// The settle keeps any two prints from overlapping too far, but a print can
// still be buried by three or four neighbours each taking their allowance from
// a different side. So, last of all: a print showing less than VISIBLE_MIN of
// its face nudges the prints lying on top of it away, for up to UNCOVER_STEPS
// passes. Checked on a VISIBLE_GRID x VISIBLE_GRID grid of points over the
// print.
const VISIBLE_MIN = 0.8
const UNCOVER_STEPS = 60
const VISIBLE_GRID = 7
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

// Where every print comes to rest, as offsets from the middle of a tw x th
// table, and how wide it is. Each print's area follows its weight, scaled so
// the prints add up to COVER of the table. Then they settle: every pass pulls
// them all a little toward the middle and pushes apart any two that overlap by
// more than they're allowed to, the lighter print giving way more. A fixed
// number of passes from a seeded start, so it comes out the same every time.
//
// `rankFor(x, y)` is called once the prints have settled, with their
// positions, and gives back each print's turn to leave the stack - which is
// also how high it lies in the pile (lower turn, higher up), and the uncover
// pass needs to know which print is on top. On a tall table the turns follow
// where the prints settled, which is why it can't be fixed before they have.
// It's returned alongside the spots as `order`.
//
// `seat`, if given, is a print to start at { i, y } rather than wherever the
// scatter would deal it: the tall table uses it to keep the top of the stack
// in the first screenful (see `measure`).
//
// While settling, a print counts as the ellipse inside its tilted bounding box.
// That's what lets corners cross where the middles of the edges may not, which
// is how real prints overlap in a pile - and as circles, the prints settle
// into a heap where boxes would stack back up into rows.
function heap(ratios, weights, tilts, rankFor, pad, tw, th, seat) {
  const n = ratios.length
  if (!n) return { spots: [], order: [] }
  const hw = tw / 2
  const hh = th / 2
  const unit = (COVER * tw * th) / weights.reduce((a, b) => a + b, 0)
  const prints = ratios.map((ratio, i) => {
    const rad = (Math.abs(tilts[i]) * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    // Half the tilted bounding box of a print `w` wide.
    const box = (w) => {
      const h = slotHeight(w, ratio, pad)
      return [(w * cos + h * sin) / 2, (w * sin + h * cos) / 2]
    }
    let w = Math.sqrt(unit * weights[i] * ratio)
    let [bx, by] = box(w)
    // Never bigger than the table itself - only a gallery of one or two
    // photos gets anywhere near that.
    const shrink = Math.min(1, (hw * 0.9) / bx, (hh * 0.9) / by)
    if (shrink < 1) {
      w *= shrink
      ;[bx, by] = box(w)
    }
    // The ellipse is drawn a little outside the box's edges, toward its
    // corners: a tilted print's corner reaches well past the inscribed one, and
    // it's the corners that bury the print underneath.
    const ex = bx * ELLIPSE_REACH
    const ey = by * ELLIPSE_REACH
    return { w, bx, by, ex, ey, reach: Math.max(ex, ey), mass: bx * by }
  })

  // The start: an even scatter over the table - a sunflower spiral, squashed to
  // the table's shape - with the prints dealt onto it in a seeded order.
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
    const i = deal[k]
    const reach = Math.sqrt((k + 0.5) / n)
    x[i] = Math.cos(turn + k * GOLDEN_ANGLE) * reach * (hw - prints[i].bx)
    y[i] = Math.sin(turn + k * GOLDEN_ANGLE) * reach * (hh - prints[i].by)
  }
  if (seat) {
    x[seat.i] = 0
    y[seat.i] = seat.y
  }

  // The pull toward the middle is weaker across the table's long side, so the
  // heap spreads into the table's own shape - wide on a monitor, tall on a
  // phone - instead of balling up into a circle in the middle of it.
  const short = Math.min(hw, hh)
  const gx = GRAVITY * (short / hw) ** 2
  const gy = GRAVITY * (short / hh) ** 2
  for (let step = 0; step < SETTLE_STEPS; step++) {
    for (let i = 0; i < n; i++) {
      x[i] -= x[i] * gx
      y[i] -= y[i] * gy
    }
    for (let i = 0; i < n; i++) {
      const a = prints[i]
      for (let j = i + 1; j < n; j++) {
        const b = prints[j]
        const dx = x[j] - x[i]
        const dy = y[j] - y[i]
        // Most pairs are nowhere near each other: out of reach of even their
        // ellipses' long axes, they can't need parting. (sqrt rather than
        // Math.hypot throughout - this loop runs some seventy thousand times,
        // and hypot is several times slower.)
        const d2 = dx * dx + dy * dy
        if (d2 >= (a.reach + b.reach) ** 2) continue
        const d = Math.sqrt(d2)
        // Two prints dead on top of each other get parted sideways.
        const ux = d > 1e-6 ? dx / d : 1
        const uy = d > 1e-6 ? dy / d : 0
        // Each ellipse's radius along the line between the two centres.
        const ra = (a.ex * a.ey) / Math.sqrt((a.ey * ux) ** 2 + (a.ex * uy) ** 2)
        const rb = (b.ex * b.ey) / Math.sqrt((b.ey * ux) ** 2 + (b.ex * uy) ** 2)
        const mx = (x[i] + x[j]) / 2 / hw
        const my = (y[i] + y[j]) / 2 / hh
        const out = Math.min(1, Math.sqrt(mx * mx + my * my))
        const allow = (OVERLAP_MID + (OVERLAP_EDGE - OVERLAP_MID) * out) * 2 * Math.min(ra, rb)
        const push = ra + rb - allow - d
        if (push <= 0) continue
        const give = b.mass / (a.mass + b.mass)
        x[i] -= ux * push * give
        y[i] -= uy * push * give
        x[j] += ux * push * (1 - give)
        y[j] += uy * push * (1 - give)
      }
    }
    keepOnTable()
  }

  const order = rankFor(x, y)

  // The uncover pass, against each print's true outline this time: its
  // rectangle, turned by its tilt.
  const outline = prints.map((p, i) => {
    const rad = (tilts[i] * Math.PI) / 180
    return { hw: p.w / 2, hh: slotHeight(p.w, ratios[i], pad) / 2, cos: Math.cos(rad), sin: Math.sin(rad) }
  })
  const covers = (j, px, py) => {
    const o = outline[j]
    const dx = px - x[j]
    const dy = py - y[j]
    return Math.abs(dx * o.cos + dy * o.sin) <= o.hw && Math.abs(dy * o.cos - dx * o.sin) <= o.hh
  }
  // Half of each print's diagonal: two prints further apart than the sum of
  // theirs can't touch, which rules out most pairs before any sampling.
  const span = outline.map((o) => Math.hypot(o.hw, o.hh))
  const samples = VISIBLE_GRID * VISIBLE_GRID
  const hits = new Array(n)
  const above = []
  for (let step = 0; step < UNCOVER_STEPS; step++) {
    let buried = false
    for (let i = 0; i < n; i++) {
      const o = outline[i]
      above.length = 0
      for (let j = 0; j < n; j++) {
        if (order[j] < order[i] && (x[j] - x[i]) ** 2 + (y[j] - y[i]) ** 2 < (span[i] + span[j]) ** 2) above.push(j)
      }
      if (!above.length) continue
      hits.fill(0)
      let seen = 0
      for (let u = 0; u < VISIBLE_GRID; u++) {
        for (let v = 0; v < VISIBLE_GRID; v++) {
          const lx = ((u + 0.5) / VISIBLE_GRID - 0.5) * 2 * o.hw
          const ly = ((v + 0.5) / VISIBLE_GRID - 0.5) * 2 * o.hh
          const px = x[i] + lx * o.cos - ly * o.sin
          const py = y[i] + lx * o.sin + ly * o.cos
          let hidden = false
          for (const j of above) {
            if (covers(j, px, py)) {
              hits[j]++
              hidden = true
            }
          }
          if (!hidden) seen++
        }
      }
      const short = VISIBLE_MIN - seen / samples
      if (short <= 0) continue
      buried = true
      // Each print on top moves off in proportion to how much it's hiding,
      // and the buried one edges the other way.
      for (let j = 0; j < n; j++) {
        if (!hits[j]) continue
        const dx = x[j] - x[i]
        const dy = y[j] - y[i]
        const d = Math.hypot(dx, dy)
        const ux = d > 1e-6 ? dx / d : 1
        const uy = d > 1e-6 ? dy / d : 0
        const nudge = 2.5 * short * Math.min(o.hw, o.hh) * (hits[j] / samples)
        x[j] += ux * nudge
        y[j] += uy * nudge
        x[i] -= ux * nudge * 0.5
        y[i] -= uy * nudge * 0.5
      }
    }
    keepOnTable()
    if (!buried) break
  }
  return { spots: prints.map((p, i) => ({ x: x[i], y: y[i], w: p.w })), order }

  // Nothing slides off the edge of the table.
  function keepOnTable() {
    for (let i = 0; i < n; i++) {
      const lx = hw - prints[i].bx
      const ly = hh - prints[i].by
      x[i] = Math.max(-lx, Math.min(lx, x[i]))
      y[i] = Math.max(-ly, Math.min(ly, y[i]))
    }
  }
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
function compose(count, queue) {
  const weights = weigh(count).map((w, i) => (queue[i] === 0 ? TOP_WEIGHT : w))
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
      // the stack on top of the pile instead of in its place. Checked before
      // the skip below, which can stop a hair short of e = 1.
      const landed = local >= 1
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
    places.current = compose(photos.length, queue)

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
    // The last settled pile, and what it was settled for.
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
      // MIN_PRINT across (see `heap` for how the prints share it out). Only a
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

      // The pile depends only on the table's size and the photos' shapes, and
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
        const rankFor = !tall ? () => queue : (x, y) => {
          const first = []
          const rest = []
          for (let i = 0; i < count; i++) (i === top || th / 2 + y[i] < view ? first : rest).push(i)
          first.sort((a, b) => queue[a] - queue[b])
          rest.sort((a, b) => y[a] - y[b])
          wave = first.length
          const rank = new Array(count)
          first.concat(rest).forEach((i, k) => { rank[i] = k })
          return rank
        }
        const { spots, order } = heap(
          ratios,
          weights,
          places.current.map((q) => q.rot),
          rankFor,
          pad, (tw * SPREAD_X) / 100, (th * SPREAD_Y) / 100,
          tall && top >= 0 ? { i: top, y: (view - th) / 2 } : null,
        )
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
        // stays above the ones that leave after it once they've all landed -
        // which is what the uncover pass in `heap` assumed.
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
  }, [photos.length, sizes, queue, paint])

  // Freeze the page behind the lightbox. The scene keeps its scroll position -
  // `overflow: hidden` only stops the scrolling, and `scrollbar-gutter: stable`
  // means losing the scrollbar doesn't shift the layout underneath.
  useEffect(() => {
    if (open < 0) return
    const scene = stageRef.current?.closest('.scene')
    if (!scene) return
    const previous = scene.style.overflowY
    scene.style.overflowY = 'hidden'
    return () => { scene.style.overflowY = previous }
  }, [open])

  const step = useCallback((d) => {
    setOpen((i) => (i < 0 ? i : (i + d + photos.length) % photos.length))
  }, [photos.length])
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
                <button
                  type="button"
                  className="story-fav-print"
                  onClick={() => setOpen(i)}
                  aria-label={`Open photo ${i + 1} of ${photos.length}`}
                >
                  {src
                    /* width/height only set the box's proportions before the
                       file arrives - CSS sizes it - so the stack is a pile of
                       prints from the first frame, not a pile of empty mounts. */
                    ? <img src={src} width={sizes[i]?.[0]} height={sizes[i]?.[1]} alt="" loading="lazy" draggable={false} />
                    : (
                      /* The stand-in sits INSIDE the mount rather than replacing
                         it, so an empty wall previews the real one - white
                         border and all - instead of a flat card. */
                      <span
                        className={`story-fav-blank tone-${i % 3}`}
                        style={{ '--fav-ratio': PLACEHOLDER_RATIOS[i % PLACEHOLDER_RATIOS.length] }}
                      >
                        <Camera aria-hidden="true" />
                      </span>
                    )}
                </button>
              </div>
            ))}
          </div>
          <span className="story-fav-cue" ref={cueRef} aria-hidden="true">
            Keep scrolling
            <ChevronDown />
          </span>
        </div>
      </div>
      {open >= 0 && photos[open] && (
        <Lightbox
          photos={photos}
          index={open}
          onClose={close}
          onStep={step}
          printFor={printFor}
        />
      )}
    </section>
  )
}

// How far a finger has to travel sideways, in px, before a drag counts as a
// swipe to the next photo rather than a tap to close. Short of it, the photo
// springs back to the middle.
const SWIPE_MIN = 40
// How far a press can wander before it's a drag rather than a tap. Which way
// it has gone by then decides it: sideways picks the photo up, anything else
// is left alone.
const DRAG_SLOP = 8

// Where a photo is right now - its slide offset and opacity, mid-animation or
// under a finger - so the next movement can start from exactly there.
function photoAt(el) {
  if (!el) return null
  const style = getComputedStyle(el)
  return { x: new DOMMatrixReadOnly(style.transform).m41, o: parseFloat(style.opacity) }
}

// Where a print lies on screen: its centre, how wide its mount shows, and how
// far it's turned. The size and turn come from the transform the spill wrote on
// its slot and the hover lift on the print itself, multiplied together. null
// when it's off screen (a tall table on a phone, stepped to a print far down
// it), because there's nothing on screen to fly to.
function printPose(print) {
  if (!print?.parentElement) return null
  const box = print.getBoundingClientRect()
  if (!box.width) return null
  const x = box.left + box.width / 2
  const y = box.top + box.height / 2
  if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return null
  const m = new DOMMatrixReadOnly(getComputedStyle(print.parentElement).transform)
    .multiply(new DOMMatrixReadOnly(getComputedStyle(print).transform))
  return { x, y, w: print.offsetWidth * Math.hypot(m.a, m.b), r: (Math.atan2(m.b, m.a) * 180) / Math.PI }
}

// Rendered through a portal rather than in place: `.main` and the scene both
// clip their overflow, and `.story-inner`'s entrance animation makes it a
// containing block for anything fixed inside it.
//
// There are no buttons. With a mouse, a click on the photo closes it (the same
// gesture that opened it), and a click anywhere else steps through the photos:
// the previous one from the left half of the screen, the next from the right.
// The arrow keys step too, and Escape closes. On a touch screen a tap anywhere
// closes, and stepping is done by swiping sideways: the photo follows the
// finger, and when let go it either slides on to the next photo or springs
// back to the middle.
//
// Stepping slides: the photo on show leaves one way while the next comes in
// from the other, both starting from wherever they are at that moment. That's
// what lets a slide pick up from a drag, and a quick second press turn the
// first slide round mid-way instead of jumping.
//
// Opening lifts the photo off its print on the table: it grows out of the
// print's spot, straightening as it comes, while the backdrop fades in. Closing
// flies it back onto the print for the photo on show at the time, which might
// not be the one it was opened from. With no print on screen to use, it fades
// and scales in and out instead.
function Lightbox({ photos, index, onClose, onStep, printFor }) {
  const dialogRef = useRef(null)
  const stageRef = useRef(null)
  // The photo on show - the one a drag moves.
  const photoRef = useRef(null)
  const drag = useRef(null)
  const swiped = useRef(false)
  // Whether the last press was a finger (or pen) rather than a mouse. A tap
  // from one always closes.
  const touch = useRef(false)
  // The slide under way: which photo is leaving, which way, and where each of
  // the two starts from. Back to null the moment it lands - a photo at rest
  // carries no animation, which is what leaves it free to be dragged.
  const [slide, setSlide] = useState(null)
  // Opening and closing. `phase` runs start -> opening -> open -> closing.
  // `start` is only the first render: nothing has been painted yet, and the
  // photo has to be measured at rest before it can be sent back to the print
  // it starts from. `pose` puts the photo over its print (null fades it
  // instead), and `from` is where a close starts: wherever the photo had got
  // to when it was called.
  const [motion, setMotion] = useState({ phase: 'start', pose: null, from: null })
  const { phase } = motion

  // The offset, turn and scale that put the photo on show, as it sits at
  // rest, exactly over print `i`, as the custom properties lb-open and
  // lb-close read. The stage is measured rather than the photo: it is the
  // photo's own box, without whatever transform the photo is part-way through.
  // A photo that hasn't loaded yet has no size to scale from, so it fades.
  const poseFor = useCallback((i) => {
    const p = printPose(printFor(i))
    const photo = photoRef.current
    const stage = stageRef.current
    if (!p || !photo?.naturalWidth || !stage) return null
    const box = stage.getBoundingClientRect()
    return {
      '--zx': `${(p.x - box.left - box.width / 2).toFixed(1)}px`,
      '--zy': `${(p.y - box.top - box.height / 2).toFixed(1)}px`,
      '--zr': `${p.r.toFixed(2)}deg`,
      '--zs': (p.w / photo.offsetWidth).toFixed(4),
    }
  }, [printFor])

  // Measured before the first paint, so the photo's first frame is already on
  // the print. Runs once: `index` here is the photo it was opened on.
  useLayoutEffect(() => {
    setMotion({ phase: 'opening', pose: poseFor(index), from: null })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Focus moves into the dialog once, on open.
  useEffect(() => { dialogRef.current?.focus() }, [])

  // The print under the photo on show is hidden while the photo is up, so the
  // photo looks picked up off the table, not copied from it. On a fly-back it
  // comes back just before the photo lands, so the photo can fade off onto
  // the real print. The neighbours lying over its corners are then already
  // in place, rather than popping back over it once the photo has gone.
  // A layout effect, so the print is never shown or hidden a frame late.
  const lift = phase !== 'closing' ? 'up' : motion.pose ? 'landing' : null
  useLayoutEffect(() => {
    const print = printFor(index)
    if (!print || !lift) return
    print.dataset.lifted = lift
    return () => { delete print.dataset.lifted }
  }, [index, lift, printFor])

  const close = useCallback(() => {
    if (phase === 'closing') return
    drag.current = null
    // Start from wherever the photo is right now - mid-slide, mid-drag, or
    // still opening - including its turn and scale, not just its offset.
    const photo = photoRef.current
    let from = null
    if (photo) {
      const style = getComputedStyle(photo)
      from = { '--close-t': style.transform, '--close-o': style.opacity }
      photo.style.transform = ''
      delete photo.dataset.drag
    }
    setSlide(null)
    setMotion({ phase: 'closing', pose: poseFor(index), from })
  }, [phase, index, poseFor])

  // The close is finished when the photo's animation ends. This timer is a
  // backstop in case that event never arrives, so the lightbox can't stay
  // stuck on screen, frozen and ignoring input.
  useEffect(() => {
    if (phase !== 'closing') return
    const t = setTimeout(onClose, 1000)
    return () => clearTimeout(t)
  }, [phase, onClose])

  const go = useCallback((d) => {
    const count = photos.length
    if (count < 2 || phase === 'closing') return
    // Stepping before the opening has finished cuts it short. The photo
    // slides out from wherever it has got to.
    if (phase !== 'open') setMotion((m) => ({ ...m, phase: 'open' }))
    const current = photoRef.current
    const next = (index + d + count) % count
    // The photo coming in may still be on screen, leaving from a step a moment
    // ago in the other direction. If so it turns round from where it is rather
    // than starting again from the edge.
    const back = slide && slide.out === next
      ? photoAt(dialogRef.current?.querySelector('.story-lb-photo--out'))
      : null
    const from = photoAt(current) ?? { x: 0, o: 1 }
    // Let go of a dragged photo. Its slide-out starts from the same offset in
    // this same frame, so it doesn't move.
    if (current) {
      current.style.transform = ''
      delete current.dataset.drag
    }
    setSlide({ out: index, dir: d, from, back })
    onStep(d)
  }, [index, photos.length, slide, phase, onStep])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') close()
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close, go])

  // A drag that didn't make it to a swipe: back to the middle, eased by the
  // transition in Story.css that data-drag was holding off.
  const settle = () => {
    drag.current = null
    const el = photoRef.current
    if (!el || el.dataset.drag == null) return
    delete el.dataset.drag
    el.style.transform = ''
  }

  const onPointerDown = (e) => {
    touch.current = e.pointerType !== 'mouse'
    // Reset here, not only in onClick: a touch that moved usually gets no
    // click at all, which would leave the flag set to swallow the next tap.
    swiped.current = false
    // Drop any drag still held: a second finger means a pinch, not a swipe,
    // and a mouse let go outside the window never sent its pointerup.
    settle()
    if (phase === 'closing' || !e.isPrimary || e.button !== 0) return
    drag.current = { x: e.clientX, y: e.clientY, sideways: null, base: 0 }
  }
  const onPointerMove = (e) => {
    const d = drag.current
    if (!d || !e.isPrimary) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (d.sideways == null) {
      if (dx * dx + dy * dy < DRAG_SLOP * DRAG_SLOP) return
      // It moved, so whatever happens next, it wasn't a tap to close.
      swiped.current = true
      d.sideways = Math.abs(dx) > Math.abs(dy)
      if (!d.sideways) return
      // Picked up mid-slide (or mid-open): that animation ends here, and the
      // photo carries on from wherever it had got to.
      const el = photoRef.current
      if (!el) return
      d.base = photoAt(el).x
      el.dataset.drag = ''
      if (slide) setSlide(null)
      if (phase === 'opening') setMotion((m) => ({ ...m, phase: 'open' }))
    }
    if (!d.sideways) return
    const el = photoRef.current
    if (el) el.style.transform = `translateX(${(d.base + dx).toFixed(1)}px)`
  }
  const onPointerUp = (e) => {
    const d = drag.current
    if (!d || !e.isPrimary) return
    drag.current = null
    if (!d.sideways) return
    const dx = e.clientX - d.x
    if (Math.abs(dx) >= SWIPE_MIN) go(dx < 0 ? 1 : -1)
    else settle()
  }
  const onClick = (e) => {
    if (phase === 'closing') return
    if (swiped.current) { swiped.current = false; return }
    if (touch.current || e.target.closest('.story-lb-photo')) close()
    else go(e.clientX < window.innerWidth / 2 ? -1 : 1)
  }

  // The photo on show, plus the one leaving while a slide runs. Kept in index
  // order so a photo that changes role keeps its place among the DOM nodes: a
  // node React has to move gets its animation restarted, and can blank for a
  // frame while it's put back.
  const layers = [index]
  if (slide && slide.out !== index) layers.push(slide.out)
  layers.sort((a, b) => a - b)

  // What the photo on show is doing, if anything: a slide wins over the
  // opening it cut short; a close clears any slide.
  const showing = slide ? ' story-lb-photo--in'
    : phase === 'opening' || phase === 'closing'
      ? ` story-lb-photo--${phase}${motion.pose ? '' : ' is-fade'}`
      : ''

  return createPortal(
    <div
      className="story-lightbox"
      data-phase={phase}
      role="dialog"
      aria-modal="true"
      aria-label={`Photo ${index + 1} of ${photos.length}`}
      tabIndex={-1}
      ref={dialogRef}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={settle}
      onPointerLeave={settle}
    >
      <div className="story-lb-veil" aria-hidden="true" />
      <figure className="story-lb-frame">
        <div className="story-lb-stage" ref={stageRef}>
          {layers.map((i) => {
            const leaving = i !== index
            const start = leaving ? slide.from : slide?.back
            return (
              <img
                key={i}
                ref={leaving ? undefined : photoRef}
                className={`story-lb-photo${leaving ? ' story-lb-photo--out' : showing}`}
                src={photos[i]}
                alt=""
                aria-hidden={leaving || undefined}
                draggable={false}
                style={{
                  ...(slide && {
                    '--dir': slide.dir,
                    '--from': start ? `${start.x}px` : undefined,
                    '--from-o': start ? start.o : undefined,
                  }),
                  ...(!leaving && motion.pose),
                  ...(!leaving && motion.from),
                }}
                // The incoming photo landing ends the slide. The outgoing one
                // finishes at the same moment and goes with it. The opening and
                // closing animations end their phases the same way.
                onAnimationEnd={leaving ? undefined : (e) => {
                  const name = e.animationName
                  if (name === 'lb-in') setSlide(null)
                  else if (name === 'lb-open' || name === 'lb-open-fade') {
                    setMotion((m) => (m.phase === 'opening' ? { ...m, phase: 'open' } : m))
                  } else if (name === 'lb-close' || name === 'lb-close-fade') onClose()
                }}
              />
            )
          })}
        </div>
        {/* Pinned to the foot of the screen (Story.css), not under the photo,
            so it stays in one place while photos of different shapes slide
            past. */}
        <figcaption className="story-lb-count">{index + 1} / {photos.length}</figcaption>
      </figure>
    </div>,
    document.body
  )
}

export default function Story() {
  const ref = useRef(null)
  useEffect(() => { if (ref.current) ref.current.scrollTop = 0 }, [])

  return (
    <section className="scene story" ref={ref}>
      <div className="story-inner">
        <header className="page-head story-head">
          <h1 className="page-title rev" style={{ '--rd': '70ms' }}>Once Upon a Time</h1>
          <p className="page-sub rev" style={{ '--rd': '110ms' }}>
            The moments, big and small, that brought us to this day.
          </p>
        </header>

        <div className="story-timeline">
          {STORY.map((s, i) => {
            const file = s.file ?? s.title
            const size = PHOTO_SIZES[file]
            return (
            <article
              className={`story-item${i % 2 ? ' story-item--right' : ''} rev-fade`}
              style={{ '--rd': `${180 + i * 50}ms`, '--i': `${i}`, '--n': `${STORY.length}` }}
              key={i}
            >
              <figure className={`story-photo${s.photo ? '' : ` story-photo--empty tone-${i % 3}`}`}>
                {/* Deliberately not loading="lazy". This page scrolls inside
                    `.scene.story`, not the window, so the browser only starts a
                    lazy photo about a screen ahead - on a phone connection a
                    reader scrolling at an ordinary pace reached most of them
                    while they were still blank boxes (and Safari is stingier
                    still with lazy images in a nested scroller). There are only
                    ten, so they all start downloading on arrival instead, in
                    page order, and are there by the time they're scrolled to. */}
                {s.photo
                  ? <img
                      src={s.photo}
                      srcSet={photoSrcSet(file, size?.[0])}
                      sizes={PHOTO_DISPLAY_WIDTHS}
                      alt={s.title || s.date}
                      decoding="async"
                      draggable={false}
                      className={size ? 'is-sized' : undefined}
                      style={size ? { '--ar': size[0] / size[1] } : undefined}
                    />
                  : <Camera aria-hidden="true" />}
              </figure>
              <span className="story-dot" aria-hidden="true" />
              <div className="story-content">
                <span className="story-date">{s.date}</span>
                {s.title && <h2 className="story-title">{s.title}</h2>}
                {s.text && <p className="story-text">{s.text}</p>}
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
