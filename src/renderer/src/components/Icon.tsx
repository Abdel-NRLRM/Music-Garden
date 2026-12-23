import { type ReactNode } from 'react'

export type IconName =
  | 'home'
  | 'search'
  | 'library'
  | 'wave'
  | 'heart'
  | 'dislike'
  | 'play'
  | 'pause'
  | 'prev'
  | 'next'
  | 'shuffle'
  | 'repeat'
  | 'queue'
  | 'sliders'
  | 'settings'
  | 'history'
  | 'arrow'
  | 'lyrics'
  | 'volume'
  | 'close'
  | 'note'
  | 'shield'
  | 'logout'
  | 'plus'
  | 'more'
  | 'user'

const DEFS: Record<IconName, ReactNode> = {
  home: <><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 10v9.5h13V10" /><path d="M9.5 19.5V14h5v5.5" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></>,
  library: <><rect x="4" y="4" width="5.5" height="16" rx="1.4" /><rect x="13" y="4" width="6" height="10" rx="1.4" /><path d="M13 18h6" /></>,
  wave: <path d="M2.5 12h3l2-5 4 10 3-8 2 3h5" />,
  heart: <path d="M20.6 5a5.3 5.3 0 0 0-7.5 0L12 6.2 10.9 5A5.3 5.3 0 0 0 3.4 12.5L12 21l8.6-8.5A5.3 5.3 0 0 0 20.6 5Z" />,
  dislike: <><path d="M7.5 3.5h8.7a2 2 0 0 1 1.9 1.4l1.6 4.7a2 2 0 0 1-1.9 2.6h-3.5l.5 3.4a2.4 2.4 0 0 1-2.4 2.8l-4.4-6.3H7.5" /><path d="M3.5 4v8.1h4V4Z" /></>,
  play: <path d="m8.5 5.5 10.5 6.5-10.5 6.5Z" fill="currentColor" stroke="none" />,
  pause: <><rect x="6.5" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" /><rect x="13.5" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" /></>,
  prev: <><path d="M6 5.5v13" /><path d="m18.5 5.5-9 6.5 9 6.5Z" fill="currentColor" /></>,
  next: <><path d="M18 5.5v13" /><path d="m5.5 5.5 9 6.5-9 6.5Z" fill="currentColor" /></>,
  shuffle: <><path d="M4 7h3c4 0 5.5 10 9.5 10H20" /><path d="M4 17h3c1.6 0 2.8-1.7 4-4" /><path d="M14 7h6" /><path d="m17 4 3 3-3 3" /><path d="m17 14 3 3-3 3" /></>,
  repeat: <><path d="M5 11V9a3 3 0 0 1 3-3h11" /><path d="m16 3 3 3-3 3" /><path d="M19 13v2a3 3 0 0 1-3 3H5" /><path d="m8 21-3-3 3-3" /></>,
  queue: <><path d="M4 7h11M4 12h11M4 17h7" /><path d="m17 14 4 2.5-4 2.5Z" fill="currentColor" stroke="none" /></>,
  sliders: <><path d="M4 7h6M14 7h6M4 17h9M17 17h3" /><circle cx="12" cy="7" r="2.2" /><circle cx="15" cy="17" r="2.2" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" /></>,
  history: <><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" /><path d="M3.5 4.5V8h3.5" /><path d="M12 7.5V12l3 2" /></>,
  arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
  lyrics: <><path d="M5 6h14M5 11h10M5 16h8" /></>,
  volume: <><path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4Z" /><path d="M16 9a4 4 0 0 1 0 6" /><path d="M18.6 6.5a8 8 0 0 1 0 11" /></>,
  close: <><path d="m6 6 12 12M18 6 6 18" /></>,
  note: <><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></>,
  shield: <><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z" /><path d="m9 12 2 2 4-4" /></>,
  logout: <><path d="M10 17l5-5-5-5" /><path d="M15 12H3" /><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  more: <><circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" /></>,
  user: <><circle cx="12" cy="8" r="3.2" /><path d="M5 20c.8-4 3.4-6 7-6s6.2 2 7 6" /></>
}

export function IconDefs(): ReactNode {
  return (
    <svg className="gg-svg-defs" aria-hidden="true" focusable="false">
      <defs>
        {(Object.keys(DEFS) as IconName[]).map((name) => (
          <symbol key={name} id={`pi-${name}`} viewBox="0 0 24 24">{DEFS[name]}</symbol>
        ))}
      </defs>
    </svg>
  )
}

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }): ReactNode {
  return (
    <svg
      className={`gg-ic${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <use href={`#pi-${name}`} />
    </svg>
  )
}
