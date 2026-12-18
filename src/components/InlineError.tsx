import { useLayoutEffect, useState } from 'react'
import './OrderDrawer.css'

// Only public UI copy may linger while fading. Never pass server payloads.
export default function InlineError({
  message,
  className,
}: {
  message?: string | null
  className: string
}) {
  const [last, setLast] = useState(message)
  useLayoutEffect(() => {
    if (!message && !last) return
    if (message) {
      setLast(message)
      return
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setLast(null)
      return
    }
    const timer = window.setTimeout(() => setLast(null), 360)
    return () => clearTimeout(timer)
  }, [message, last])

  return (
    <div
      className='ord-drawer ord-error-drawer'
      data-open={Boolean(message)}
      aria-hidden={!message}
    >
      <div className='ord-drawer-clip'>
        {(message || last) && (
          <p
            className={className}
            role={message ? 'alert' : undefined}
            key={message || last}
          >
            {message || last}
          </p>
        )}
      </div>
    </div>
  )
}
