export function IconChevronLeft() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 5l-7 7 7 7" />
    </svg>
  )
}

export function IconChevronRight() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 5l7 7-7 7" />
    </svg>
  )
}

export function IconReceipt({ strokeWidth = 2 }: { strokeWidth?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 2h12v20l-2-1.5L14 22l-2-1.5L10 22l-2-1.5L6 22z" />
      <path d="M9.5 8h5M9.5 12h5" />
    </svg>
  )
}

export function IconCalendar({ strokeWidth = 2 }: { strokeWidth?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  )
}

export function IconChart() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />
    </svg>
  )
}

export function IconSettings() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3.2" />
      <path d="M19 12a7 7 0 0 0-.14-1.4l2.1-1.63-2-3.46-2.49 1a7 7 0 0 0-2.42-1.4L13.66 2.6h-3.32l-.39 2.51a7 7 0 0 0-2.42 1.4l-2.49-1-2 3.46L5.14 10.6A7 7 0 0 0 5 12c0 .48.05.94.14 1.4l-2.1 1.63 2 3.46 2.49-1a7 7 0 0 0 2.42 1.4l.39 2.51h3.32l.39-2.51a7 7 0 0 0 2.42-1.4l2.49 1 2-3.46-2.1-1.63c.09-.46.14-.92.14-1.4z" />
    </svg>
  )
}

export function IconPlus() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

export function IconWarn() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  )
}

export function IconOk() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.2 2.4 2.4 4.6-5" />
    </svg>
  )
}

export function IconGoogle() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.4 3.58v2.97h3.88c2.27-2.09 3.57-5.17 3.57-8.74z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-2.97c-1.08.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.07A11.99 11.99 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.29 14.32A7.2 7.2 0 0 1 4.91 12c0-.81.14-1.59.38-2.32V6.61H1.28a12 12 0 0 0 0 10.78l4.01-3.07z" />
      <path fill="#EA4335" d="M12 4.73c1.76 0 3.34.61 4.58 1.8l3.44-3.44A11.98 11.98 0 0 0 12 0 11.99 11.99 0 0 0 1.28 6.61l4.01 3.07C6.23 6.84 8.88 4.73 12 4.73z" />
    </svg>
  )
}

const categoryShapes = {
  food: <path d="M4 3v5a3 3 0 0 0 6 0V3M7 3v18M19 3c-3 1-5 5-5 10h5m0-10v18" />,
  cafe: <path d="M3 7h14v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6zM17 8h1.5a3 3 0 0 1 0 6H17M3 21h15M7 2v2m5-2v2" />,
  transport: (
    <>
      <rect x="5" y="3" width="14" height="15" rx="4" />
      <path d="M5 11h14M9 14.5h.1m5.8 0h.1M8 18l-2 3m10-3 2 3" />
    </>
  ),
  play: <path d="M3 10V6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v4a2 2 0 0 0 0 4v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-4a2 2 0 0 0 0-4Zm12-4v2m0 3v2m0 3v2" />,
  shopping: <path d="M5 8h14l1 11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM9 10V6a3 3 0 0 1 6 0v4" />,
  travel: <path d="M3 12 10 9l1-5a1.2 1.2 0 0 1 2.4 0L14 9l7 3v2l-7-1-.5 5 2.5 2v1l-4-1-4 1v-1l2.5-2-.5-5-7 1z" />,
  gift: <path d="M3 8h18v4H3zm2 4v9h14v-9m-7-4v13M12 8c-6 0-7-5-4-5s4 5 4 5Zm0 0c6 0 7-5 4-5s-4 5-4 5Z" />,
  other: <path d="M5 12h.1m6.9 0h.1m6.9 0h.1" strokeWidth="3.5" />,
}

export function CategoryIcon({ id, emoji }: { id: string; emoji?: string }) {
  if (emoji) return <span className="category-emoji" aria-hidden="true">{emoji}</span>
  const shape = Object.hasOwn(categoryShapes, id) ? categoryShapes[id as keyof typeof categoryShapes] : categoryShapes.other
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      {shape}
    </svg>
  )
}
