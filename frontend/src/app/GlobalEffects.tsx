import { useEffect, useRef } from 'react'

/** Global ASCII background; the library stops its animation on unmount. */
export function GlobalEffects() {
  const artRef = useRef<HTMLPreElement>(null)

  useEffect(() => {
    const art = artRef.current
    if (!art) return
    let cancelled = false
    let stop = () => {}
    let canvas: Element | null = null
    void Promise.all([
      import('ascii-magic-art/runtime/player.js'),
      import('ascii-magic-art/pieces/thundering-falls-rainbow.js'),
    ]).then(([player, piece]) => {
      if (cancelled) return
      stop = player.play(art, piece, { look: { look: 'dots' } })
      canvas = art.nextElementSibling
    })
    return () => {
      cancelled = true
      stop()
      canvas?.remove()
    }
  }, [])

  return <pre ref={artRef} className="skrimal-global-background" aria-hidden="true" />
}
