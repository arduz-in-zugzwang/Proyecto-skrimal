import { useEffect, useRef } from 'react'

/** Canvas background kept outside React's render loop. */
export function GlobalEffects() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const cellWidth = 12
    const cellHeight = 18
    let frameCount = 0
    let animationFrame = 0
    let lastFrameTime = 0
    let width = 0
    let height = 0
    let pixelRatio = 1

    function resize() {
      width = window.innerWidth
      height = window.innerHeight
      pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas!.width = Math.round(width * pixelRatio)
      canvas!.height = Math.round(height * pixelRatio)
      canvas!.style.width = `${width}px`
      canvas!.style.height = `${height}px`
      context!.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
      draw()
    }

    function draw() {
      context!.fillStyle = '#000'
      context!.fillRect(0, 0, width, height)
      context!.fillStyle = '#fff'
      context!.font = `${cellHeight}px monospace`
      context!.textAlign = 'center'
      context!.textBaseline = 'middle'

      const halfCols = Math.ceil(width / cellWidth / 2)
      const halfRows = Math.ceil(height / cellHeight / 2)
      for (let y = -halfRows; y < halfRows; y += 1) {
        for (let x = -halfCols; x < halfCols; x += 1) {
          const distance = Math.sqrt(x * x + y * y)
          const wave = Math.sin(distance * 0.2 - frameCount * 0.1)
          const character = wave > 0.5 ? '▓' : wave > 0 ? '▒' : '░'
          context!.fillText(character, width / 2 + x * cellWidth, height / 2 + y * cellHeight)
        }
      }
    }

    function animate(time: number) {
      if (time - lastFrameTime >= 1000 / 30) {
        lastFrameTime = time
        frameCount += 1
        draw()
      }
      animationFrame = window.requestAnimationFrame(animate)
    }

    function updateMotionPreference() {
      window.cancelAnimationFrame(animationFrame)
      if (reducedMotion.matches) draw()
      else animationFrame = window.requestAnimationFrame(animate)
    }

    resize()
    window.addEventListener('resize', resize, { passive: true })
    reducedMotion.addEventListener('change', updateMotionPreference)
    updateMotionPreference()

    return () => {
      window.cancelAnimationFrame(animationFrame)
      window.removeEventListener('resize', resize)
      reducedMotion.removeEventListener('change', updateMotionPreference)
    }
  }, [])

  return <canvas ref={canvasRef} className="skrimal-global-background" aria-hidden="true" />
}
