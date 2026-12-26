import type { ReactNode } from 'react'

/* One hand: 24 grid, 1.75 stroke, round ends. `solid` shapes are for transport controls and result marks. */
const S = {
  close: <path d="M6 6l12 12M18 6L6 18" />,
  back: <path d="M14.5 5.5L8 12l6.5 6.5" />,
  forward: <path d="M9.5 5.5L16 12l-6.5 6.5" />,
  down: <path d="M5.5 9.5L12 16l6.5-6.5" />,
  check: <path d="M5 12.8l4.4 4.4L19 7.2" />,
  cross: <path d="M7 7l10 10M17 7L7 17" />,
  gap: <path d="M6 12h2.4M10.8 12h2.4M15.6 12H18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  search: <><circle cx="10.5" cy="10.5" r="6" /><path d="M15 15l5 5" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3" /></>,
  micOff: <><path d="M9 9V6a3 3 0 016 0v5M15 14.1A3 3 0 019 12M5.5 11.5a6.5 6.5 0 0010 5.4M18.5 11.5c0 1-.2 1.900-.6 2.700M12 18v3M4 4l16 16" /></>,
  keyboard: <><rect x="3" y="6" width="18" height="12" rx="2.5" /><path d="M7 10h.01M10.300 10h.01M13.700 10h.01M17 10h.01M8 14h8" /></>,
  hint: <><path d="M9 16.200c-1.900-1-3.200-2.900-3.200-5.200a6.200 6.200 0 1112.400 0c0 2.300-1.300 4.200-3.200 5.200z" /><path d="M9.700 20h4.600" /></>,
  replay: <><path d="M5 12a7 7 0 107-7c-2.300 0-4.200 1-5.500 2.600" /><path d="M6 3.800v4h4" /></>,
  flip: <><path d="M4 9h15M15.500 5.500L19 9l-3.500 3.500" transform="translate(0 -1)" /><path d="M20 16H5M8.500 12.500L5 16l3.500 3.500" transform="translate(0 1)" /></>,
  captions: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M7 11h5M15 11h2M7 15h2M12 15h5" /></>,
  captionsOff: <><path d="M8 5h10a3 3 0 013 3v8c0 .7-.2 1.300-.6 1.800M16 19H6a3 3 0 01-3-3V8c0-.9.4-1.700 1-2.200M7 15h2M4 4l16 16" /></>,
  speaker: <><path d="M4 9.500h3.500L12 5.500v13l-4.500-4H4z" /><path d="M15.500 9a4.200 4.200 0 010 6M18 6.500a7.800 7.800 0 010 11" /></>,
  notepad: <><path d="M6 5h12a1 1 0 011 1v14H6a1 1 0 01-1-1V6a1 1 0 011-1z" /><path d="M9 3v4M15 3v4M8.500 12h7M8.500 16h4" /></>,
  pencil: <path d="M4 20l1-4L16 5l3 3L8 19l-4 1zM14 7l3 3" />,
  undo: <><path d="M5 9h9a5 5 0 010 10h-4" /><path d="M8.500 5.500L5 9l3.500 3.500" /></>,
  trash: <path d="M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7M10.500 11v5M13.500 11v5" />,
  sliders: <><path d="M4 8h8M18 8h2M4 16h2M12 16h8" /><circle cx="15" cy="8" r="2.500" /><circle cx="9" cy="16" r="2.500" /></>,
  settings: <><path d="M4 8h8M18 8h2M4 16h2M12 16h8" /><circle cx="15" cy="8" r="2.500" /><circle cx="9" cy="16" r="2.500" /></>,
  home: <path d="M4 11.500L12 5l8 6.500V19a1 1 0 01-1 1h-4.500v-5h-5v5H5a1 1 0 01-1-1z" />,
  scenarios: <><path d="M4 18c3.500 0 3-12 8-12s4 7 8 7" /><circle cx="4" cy="18" r="1.200" /><circle cx="20" cy="13" r="1.200" /><path d="M10 6h.01" /></>,
  learn: <><path d="M3 9.500L12 5.500l9 4-9 4z" /><path d="M7 11.500V16c1.500 1.300 3.200 2 5 2s3.500-.7 5-2v-4.500M21 9.500V15" /></>,
  drills: <><path d="M4 12h2.500l2-5 3.500 11 3-8 1.500 2H20" /></>,
  plan: <><path d="M3.500 6.500l5.500-2 6 2.500 5.500-2v12.500l-5.500 2-6-2.500-5.500 2z" /><path d="M9 4.500V17M15 7v12.500" /></>,
  reference: <><path d="M12 6.500C10 5 7 4.500 4 5v13c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zM12 6.500v13" /></>,
  progress: <path d="M5 19v-5M10 19V9M15 19v-7M20 19V5" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
  lock: <><rect x="5.500" y="11" width="13" height="9" rx="2" /><path d="M8.500 11V8a3.500 3.500 0 017 0v3" /></>,
  link: <><path d="M13 5h6v6M19 5l-8.500 8.500" /><path d="M10 6H6a1 1 0 00-1 1v11a1 1 0 001 1h11a1 1 0 001-1v-4" /></>,
  info: <><circle cx="12" cy="12" r="8.500" /><path d="M12 11v5M12 8h.01" /></>,
  caution: <path d="M12 4.500L21 19.500H3zM12 10v4.500M12 17h.01" />,
  locate: <><circle cx="12" cy="12" r="6" /><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /></>,
  layers: <path d="M12 4l8.500 4.500L12 13 3.500 8.500zM4 12.500l8 4.200 8-4.200M4 16.300l8 4.200 8-4.200" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600L7 7M17 17l1.400 1.400M18.400 5.600L17 7M7 17l-1.400 1.400" /></>,
  moon: <path d="M19 14.500A7.500 7.500 0 119.500 5a6 6 0 009.500 9.500z" />,
  update: <><path d="M12 4v10M8 10.500l4 4 4-4" /><path d="M5 19h14" /></>,
  star: <path d="M12 4l2.400 5 5.600.7-4.100 3.800 1.100 5.500-5-2.800L7 19l1.100-5.500L4 9.700 9.600 9z" />,
  clock: <><circle cx="12" cy="12" r="8.500" /><path d="M12 7v5l3.500 2" /></>,
  filter: <path d="M4 7h16M7 12h10M10 17h4" />,
  share: <><path d="M12 15V4M8 7.500L12 4l4 3.500" /><path d="M6 11v8h12v-8" /></>,
  tower: <path d="M8 4h8l1.500 5h-11zM9 9l.8 11h4.400L15 9M12 4V2" />,
  plane: <path d="M12 3c.9 0 1.400 1 1.400 2.300V9L21 13v2l-7.600-2v4.500l2.300 1.800V21L12 20l-3.700 1v-1.700l2.300-1.800V13L3 15v-2l7.600-4V5.300C10.600 4 11.100 3 12 3z" />,
} satisfies Record<string, ReactNode>
const SOLID = {
  play: <path d="M8 5.500v13l11-6.500z" />,
  pause: <path d="M7 5.500h3.500v13H7zM13.500 5.500H17v13h-3.500z" />,
  stop: <rect x="6.500" y="6.500" width="11" height="11" rx="1.500" />,
  skip: <path d="M6 5.500v13l9-6.500zM16 5.500h2.500v13H16z" />,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof S | keyof typeof SOLID

/** Decorative by default. Pass `label` only when the icon stands alone without text. */
export function Icon({ name, size = 22, label, className }: { name: IconName; size?: number; label?: string; className?: string }) {
  const solid = name in SOLID
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill={solid ? 'currentColor' : 'none'}
      stroke={solid ? 'none' : 'currentColor'} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round"
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} style={{ flex: 'none' }}>
      {solid ? SOLID[name as keyof typeof SOLID] : S[name as keyof typeof S]}
    </svg>
  )
}
