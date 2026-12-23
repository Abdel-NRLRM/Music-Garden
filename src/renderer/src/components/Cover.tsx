import { useEffect, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

export function Cover({ src, alt, className }: { src: string | null | undefined; alt: string; className: string }): ReactNode {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [src])

  if (!src || failed) {
    return (
      <span className={`${className} gg-cover-fallback`} role="img" aria-label={alt}>
        <Icon name="note" size={30} />
      </span>
    )
  }
  return (
    <img
      className={className}
      src={src}
      alt={alt}
      loading="lazy"
      draggable={false}
      onError={() => setFailed(true)}
    />
  )
}
