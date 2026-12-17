import { useEffect, useRef } from 'react'

/** A small, non-interactive accent that follows a fine pointer. */
export function DecorativeCursor() {
  const cursorRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const cursor = cursorRef.current
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (!cursor || !finePointer.matches || reducedMotion.matches) return

    let frame = 0
    let pointerX = 0
    let pointerY = 0

    function move(event: PointerEvent) {
      if (event.pointerType === 'touch') return
      pointerX = event.clientX + 12
      pointerY = event.clientY + 12
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        cursor!.style.transform = `translate3d(${pointerX}px, ${pointerY}px, 0)`
        cursor!.style.opacity = '1'
        frame = 0
      })
    }

    function leave() {
      cursor!.style.opacity = '0'
    }

    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerleave', leave, { passive: true })
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerleave', leave)
      window.cancelAnimationFrame(frame)
    }
  }, [])

  return <span className="skrimal-decorative-cursor" aria-hidden="true" ref={cursorRef}>
    <svg viewBox="0 0 12 12" focusable="false">
      <path d="M6 0 7.45 4.55 12 6 7.45 7.45 6 12 4.55 7.45 0 6 4.55 4.55Z" />
    </svg>
  </span>
}
