import { useLayoutEffect, useRef, type ReactNode } from 'react'

import './OrderDrawer.css'

type Props = {
  open: boolean
  kind: 'actions' | 'channels' | 'code' | 'qr' | 'quote' | 'message'
  id?: string
  children: ReactNode
}

// Retain only a measurement when closing. Never clone the panel or wait for
// an animation to finish before removing codes, QR paths and controls.
export default function OrderDrawer({ open, kind, id, children }: Props) {
  const body = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = body.current
    if (!open || !el) return
    const rememberHeight = () => {
      const height = el.getBoundingClientRect().height
      if (height) el.style.setProperty('--open-height', height + 'px')
    }
    rememberHeight()
    const observer = new ResizeObserver(rememberHeight)
    observer.observe(el)
    return () => observer.disconnect()
  }, [open])

  return (
    <div className={`ord-drawer ord-${kind}-drawer`} id={id} data-open={open}>
      <div className='ord-drawer-clip'>
        <div className='ord-drawer-body' ref={body}>
          {open ? children : null}
        </div>
      </div>
    </div>
  )
}
