import { Bloom, Bud, Leaf } from './SceneDecor.jsx'

// A taller magnolia branch for the side of a card, made of the very same
// pieces as the corner sprigs, in the same plain line. Purely decorative.
// `turn` is in degrees clockwise from how the piece sits on the sprig, where
// the bloom and bud point up and the leaf points up and to the right. The line
// is thinned by `size`, so it's one weight however large the piece is drawn.
const LINE = 2.4
const Place = ({ of: Piece, x, y, turn = 0, size }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`} strokeWidth={LINE / size}>
    <Piece />
  </g>
)

export default function MagnoliaBranch({ className = '' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 320 600"
      fill="none"
      stroke="currentColor"
      strokeWidth={LINE}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* the branch, and its three offshoots */}
      <path d="M306 612 C292 548 262 500 258 432 C254 360 282 316 270 246 C262 196 240 168 242 118" />
      <path d="M288 550 C258 546 212 524 176 492" />
      <path d="M267 336 C272 316 280 302 289 292" />
      <path d="M268 240 C256 222 236 211 216 208" />

      {/* outlines only, so nothing may overlap: every piece has its own space */}
      <Place of={Bloom} x={242} y={118} turn={-4} size={2.7} />
      <Place of={Bloom} x={176} y={492} turn={-50} size={2.7} />
      <Place of={Bud} x={216} y={208} turn={-72} size={2.5} />
      <Place of={Bud} x={289} y={292} turn={18} size={2.4} />
      <Place of={Leaf} x={265} y={222} turn={-2} size={2.1} />
      <Place of={Leaf} x={271} y={302} turn={-106} size={2.5} />
      <Place of={Leaf} x={258} y={420} turn={-102} size={2.5} />
      <Place of={Leaf} x={259} y={450} turn={0} size={2.5} />
    </svg>
  )
}
