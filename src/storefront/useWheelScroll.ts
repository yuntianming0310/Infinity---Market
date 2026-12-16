import { useLayoutEffect } from 'react'
import { useLocation, useViewTransitionState } from 'react-router-dom'

// Reach ~90% of the requested distance in 320 ms, independent of refresh rate.
const decayMs = 140
const settleMs = 560

function hasOwnScroll(event: WheelEvent) {
  for (const node of event.composedPath()) {
    if (node === document.body) break
    if (!(node instanceof HTMLElement)) continue
    if (node.matches('input, textarea, select, [contenteditable]')) return true
    if (
      node.scrollHeight > node.clientHeight &&
      /^(auto|scroll)$/.test(getComputedStyle(node).overflowY)
    )
      return true
  }
  return false
}

export function useWheelScroll() {
  const { key, pathname } = useLocation()
  const transitioning = useViewTransitionState(pathname)

  useLayoutEffect(() => {
    if (transitioning) return
    const motion = matchMedia('(prefers-reduced-motion: no-preference)')
    const root = document.documentElement
    let frame = 0
    let lastTime = 0
    let timeLeft = 0
    let position = 0
    let target = 0
    let written = 0

    function stop() {
      cancelAnimationFrame(frame)
      frame = 0
    }

    function tick(now: number) {
      // Yield to scroll restoration, focus changes and scrollbar dragging.
      if (scrollY !== written || document.querySelector('dialog[open]')) {
        stop()
        return
      }
      const elapsed = Math.min(50, Math.max(0, now - lastTime))
      lastTime = now
      // A quadratic finish shortens the exponential tail without a hard stop.
      const next = Math.max(0, timeLeft - elapsed)
      const retention = Math.min(
        Math.exp(-elapsed / decayMs),
        (next / timeLeft) ** 2
      )
      timeLeft = next
      position = target - (target - position) * retention
      if (Math.abs(target - position) < 0.5) position = target
      window.scrollTo({ top: position, behavior: 'instant' })
      written = scrollY
      frame = position === target ? 0 : requestAnimationFrame(tick)
    }

    function wheel(event: WheelEvent) {
      if (
        !event.cancelable ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        !event.deltaY ||
        Math.abs(event.deltaX) >= Math.abs(event.deltaY) ||
        document.querySelector('dialog[open]') ||
        hasOwnScroll(event)
      ) {
        stop()
        return
      }
      const max = root.scrollHeight - root.clientHeight
      const unit =
        event.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? root.clientHeight
          : event.deltaMode === WheelEvent.DOM_DELTA_LINE
            ? 16
            : 1
      const delta = event.deltaY * unit
      // Reversing direction should never require unwinding queued travel.
      if (!frame || scrollY !== written || (target - position) * delta < 0) {
        position = target = written = scrollY
      }
      const next = Math.max(0, Math.min(max, target + delta))
      // Fractional zoom can leave the actual scroll limit just shy of max.
      if ((next === 0 || next === max) && Math.abs(next - scrollY) < 1)
        return stop()
      event.preventDefault()
      if (frame && next === target) return
      target = next
      timeLeft = settleMs
      if (!frame) {
        lastTime = performance.now()
        frame = requestAnimationFrame(tick)
      }
    }

    function configure() {
      stop()
      window.removeEventListener('wheel', wheel)
      if (motion.matches)
        window.addEventListener('wheel', wheel, { passive: false })
    }

    configure()
    const controller = new AbortController()
    const { signal } = controller
    motion.addEventListener('change', configure, { signal })
    window.addEventListener('pointerdown', stop, { signal, capture: true })
    window.addEventListener('keydown', stop, { signal, capture: true })
    window.addEventListener('blur', stop, { signal })
    return () => {
      stop()
      controller.abort()
      window.removeEventListener('wheel', wheel)
    }
  }, [key, transitioning])
}
