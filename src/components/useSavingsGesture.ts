import { useRef, useState, type MouseEvent, type PointerEvent } from 'react'

import { scaleViewport, type Viewport } from '@/lib/savings-window'

type Point = { x: number; y: number }
type Gesture = {
  initial: Viewport
  distance: number
  center: Point
  left: number
  width: number
}

function measure(points: Map<number, Point>) {
  const [a, b] = points.values()
  if (!b) return { center: a, distance: 1 }
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
  }
}

// Preview fractional months locally. Only commit a whole-month range when the fingers lift.
export function useSavingsGesture(viewport: Viewport, length: number, commit: (next: Viewport) => void) {
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)
  const latest = useRef<Viewport | null>(null)
  const dragged = useRef(false)
  const [preview, setPreview] = useState<Viewport | null>(null)

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    const points = pointers.current
    if (points.size === 0) dragged.current = false
    points.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const { left, width } = event.currentTarget.getBoundingClientRect()
    if (!width || points.size > 2) return
    gesture.current = { initial: latest.current ?? viewport, left, width, ...measure(points) }
    if (points.size === 2) {
      dragged.current = true
      if (event.isTrusted) {
        for (const id of points.keys()) event.currentTarget.setPointerCapture(id)
      }
    }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const points = pointers.current
    const start = gesture.current
    if (!start || !points.has(event.pointerId) || points.size > 2) return
    points.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const { center, distance } = measure(points)
    if (!dragged.current) {
      const dx = Math.abs(center.x - start.center.x)
      if (dx < 6 || dx <= Math.abs(center.y - start.center.y)) return
      dragged.current = true
      if (event.isTrusted) event.currentTarget.setPointerCapture(event.pointerId)
    }
    latest.current = scaleViewport(start.initial, length,
      (start.center.x - start.left) / start.width, (center.x - start.left) / start.width, distance / start.distance)
    setPreview(latest.current)
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return
    // Don't turn the last finger of a pinch into a new pan or tap.
    gesture.current = null
    if (event.type === 'pointercancel') pointers.current.clear()
    if (pointers.current.size) return
    if (event.type === 'pointerup' && latest.current) commit(latest.current)
    latest.current = null
    setPreview(null)
  }

  function onPointerLeave(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture?.(event.pointerId)) finish(event)
  }

  function onClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (dragged.current && event.detail !== 0) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  return {
    preview,
    handlers: { onPointerDown, onPointerMove, onPointerUp: finish, onPointerCancel: finish, onPointerLeave, onClickCapture },
  }
}
