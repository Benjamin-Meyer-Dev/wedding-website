// Shared storybook decoration: drifting magnolia sprigs in the corners.
// Purely decorative.

// The pieces of a magnolia, each drawn from its base at 0,0 so it can be placed
// anywhere on a branch. Shared with MagnoliaBranch.jsx, so the two always match.

// open bloom: five broad petals around the magnolia's signature central cone
export const Bloom = () => (
  <>
    <path d="M0 0 C-4 -11 -3 -19 0 -24 C3 -19 4 -11 0 0Z" />
    <path d="M0 0 C-11 -5 -18 -11 -22 -16 C-15 -9 -8 -3 0 0Z" />
    <path d="M0 0 C11 -5 18 -11 22 -16 C15 -9 8 -3 0 0Z" />
    <path d="M0 0 C-9 4 -15 10 -18 16 C-10 12 -4 6 0 0Z" />
    <path d="M0 0 C9 4 15 10 18 16 C10 12 4 6 0 0Z" />
    <path d="M0 -7 C-3 -7 -3 1 0 1 C3 1 3 -7 0 -7Z" />
  </>
)
// closed bud
export const Bud = () => <path d="M0 0 C-6 -5 -5 -14 2 -15 C9 -11 7 -2 0 0Z" />
export const Leaf = () => <path d="M0 0 C11 -1 19 -8 22 -18 C10 -17 2 -10 0 0Z" />

// A magnolia branch in the same minimal line-art style as before: a gently
// curved branch, one open bloom, a closed bud on an offshoot, and a single
// leaf. Same 120x120 footprint, so the corner placement / rotation / scale are
// unchanged.
const Sprig = ({ className }) => (
  <span className={`decor-sprig ${className}`} aria-hidden="true">
    <svg viewBox="0 0 120 120" fill="none" stroke="currentColor" strokeWidth="1.4"
         strokeLinecap="round" strokeLinejoin="round">
      {/* branch + offshoot to the bud */}
      <path d="M64 118 C60 96 66 82 60 64 C56 50 61 38 58 26" />
      <path d="M61 66 C69 62 75 56 80 52" />
      <g transform="translate(58 26)"><Bloom /></g>
      <g transform="translate(80 52)"><Bud /></g>
      <g transform="translate(62 92)"><Leaf /></g>
    </svg>
  </span>
)

export default function SceneDecor() {
  return (
    <div className="decor" aria-hidden="true">
      <Sprig className="decor-sprig--tl" />
      <Sprig className="decor-sprig--br" />
    </div>
  )
}
