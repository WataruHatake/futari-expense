export function IconRepeat() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12V9a4 4 0 0 1 4-4h12m-3-3 3 3-3 3m5 4v3a4 4 0 0 1-4 4H5m3 3-3-3 3-3" />
    </svg>
  )
}

export function IconSearch() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
      <circle cx="10.5" cy="10.5" r="7.5" />
      <path d="m16 16 5 5" />
    </svg>
  )
}

export function IconLock() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round">
      <rect x="4.5" y="10" width="15" height="11" rx="3" />
      <path d="M7.5 10V7a4.5 4.5 0 0 1 9 0v3M12 14v3" strokeLinecap="round" />
    </svg>
  )
}

export function IconPair() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2 20v-1a7 5 0 0 1 14 0v1M15.5 5a3.3 3.3 0 0 1 0 6M18 15a5 5 0 0 1 4 5" />
    </svg>
  )
}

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
  groceries: <path d="M2 9h20l-2.5 10a2 2 0 0 1-2 1.5h-11a2 2 0 0 1-2-1.5L2 9Zm4 0 4-6m8 6-4-6M8 13l.5 4M12 13v4m4-4-.5 4" />,
  dining: <path d="M2 18h20M3.5 15a8.5 8.5 0 0 1 17 0zM12 6V3.5m-1.5 0h3M6 21h12M7.5 12a5 5 0 0 1 2-2" />,
  starbucks: <path d="M4 7h16L18 3H6L4 7Zm1.5 0 1.8 14h9.4l1.8-14M12 10l1.1 2.3 2.6.4-1.9 1.8.5 2.6L12 16l-2.3 1.1.5-2.6-1.9-1.8 2.6-.4z" />,
  daily: <path d="M4 3h8m-4 0v4m-3 4V8a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3M3 13a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v8H3zM6.5 15.5h3M17 7h4l-1 14h-3m0-10h3" />,
  clothing: <path d="M8 3a4 4 0 0 0 8 0l6 3.5-2 5-3-1.5v11H7V10l-3 1.5-2-5L8 3Z" />,
  car: <path d="M3 17V12l2-2 2-6h10l2 6 2 2v5H3Zm2-7h14M6 14h2m8 0h2M5 17v3m14-3v3M2 9h2m16 0h2" />,
  game: <path d="M8 6h8c2.8 0 4.1 1.8 4.8 5l1.1 5.5c.6 3.3-2.4 4.7-4.4 2.2L15 16H9l-2.5 2.7c-2 2.5-5 1.1-4.4-2.2L3.2 11C4 7.8 5.2 6 8 6ZM6 11h4m-2-2v4m7-1h.1m2.4-2h.1" />,
  hotel: <path d="M2 20V5m0 12h20v3m0-3v-4a4 4 0 0 0-4-4h-6v8M2 14h10M9 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z" />,
  study: <path d="M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15M5.5 9 9 10m6 0 3.5-1" />,
  gym: <path d="M2 10v4m20-4v4M4 7h4v10H4zM16 7h4v10h-4zM8 12h8M6 5v2m12-2v2M6 17v2m12-2v2" />,
  rent: <path d="m2 11 10-9 10 9M5 9v12h14V9M10 21v-7h4v7" />,
  utilities: <path d="M12 2C9 6 4.5 11 4.5 15a7.5 7.5 0 0 0 15 0C19.5 11 15 6 12 2Zm.7 7-3 5h4.6l-3 5" />,
  phone: <path d="M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM10 5h4m-3 14h2" />,
  medical: <path d="M8 5V3h8v2M4 6h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm5 7.5h6m-3-3v6" />,
  beauty: <path d="M4 21h8V11H4zM5.5 11V5l5-3v9m-6 4h7M16 7l1.5-4L19 7l3 1-3 1-1.5 4L16 9l-3-1z" />,
  subscription: <path d="M21 10A9 9 0 0 0 5 6L3 9M3 4v5h5M3 14a9 9 0 0 0 16 4l2-3m0 5v-5h-5M10 9l5 3-5 3z" />,
  pet: <path d="M12 11c-2 0-6 4-6 7s3 3 6 2c3 1 6 1 6-2s-4-7-6-7ZM5 10a1.5 2 0 1 1-3 0 1.5 2 0 1 1 3 0ZM10 6a1.5 2 0 1 1-3 0 1.5 2 0 1 1 3 0Zm7 0a1.5 2 0 1 1-3 0 1.5 2 0 1 1 3 0Zm5 4a1.5 2 0 1 1-3 0 1.5 2 0 1 1 3 0Z" />,
  hobby: <path d="M3 7h4l2-3h6l2 3h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm13 6a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z" />,
  salary: <path d="M3 7h18v14H3a1 1 0 0 1-1-1V6q0-2 2-2l13-2v5M8.5 10l3 4 3-4m-6 4h6m-6 2.5h6m-3-2.5v5" />,
  bonus: <path d="M3 6h18v15H3zM3 11h18m-9-5v15M12 6C4 6 6 0 9 2q3 1 3 4Zm0 0c8 0 6-6 3-4q-3 1-3 4Z" />,
  sidejob: <path d="M8 7V4h8v3M2 7h20v13H2zM2 11l10 3 10-3M12 12v4" />,
  refund: <path d="M4 10a8.5 8.5 0 1 1 .4 6M3 4v6h6m1-1 3 4 3-4m-6 4h6m-3 0v4" />,
  incomeOther: <path d="M3 14v6h18v-6M12 2v13m-5-5 5 5 5-5" />,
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

export function CategoryIcon({ id, icon }: { id: string; icon?: string }) {
  const key = icon || id
  const shape = Object.hasOwn(categoryShapes, key) ? categoryShapes[key as keyof typeof categoryShapes] : categoryShapes.other
  return (
    <svg aria-hidden data-icon={key} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      {shape}
    </svg>
  )
}
