import { useState } from 'react'
import { Logo } from './Logo'

const VIDEO = '1-MVZK5I_rw'

/* The walkthrough video. Nothing loads from YouTube until it is played,
   and then from its no-cookie address. */
export function DemoVideo({ label, play }: { label: string; play: string }) {
  const [on, setOn] = useState(false)
  return (
    <div className="video">
      {on ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${VIDEO}?autoplay=1&rel=0&modestbranding=1`}
          title={label}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <button type="button" className="video-facade" onClick={() => setOn(true)} aria-label={`${play}: ${label}`}>
          <Logo size={64} />
          <span className="video-play" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
          </span>
          <span className="video-label">{play}</span>
        </button>
      )}
    </div>
  )
}
