interface BirdAvatarProps {
  className?: string;
  /** Turn off the wing, blink and bob when the bird is used as a small icon. */
  animated?: boolean;
  /** Unique id prefix so several avatars can share a page. */
  idPrefix?: string;
  /** Hide the drawing from assistive tech when a label sits on a parent control. */
  decorative?: boolean;
  /** Accessible name for the bird when it is announced. */
  label?: string;
}

/**
 * Aseel, the concierge bird. Drawn inline so it can animate (wing lift, blink,
 * gentle bob) and stay sharp at every size without another image request.
 */
export default function BirdAvatar({
  className = 'h-10 w-10',
  animated = true,
  idPrefix = 'aseel',
  decorative = false,
  label = 'Aseel, PawNest assistant',
}: BirdAvatarProps) {
  const goldId = `${idPrefix}-gold`;
  const wingId = `${idPrefix}-wing`;

  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? true : undefined}
      focusable="false"
    >
      <defs>
        <radialGradient id={goldId} cx="34%" cy="26%" r="82%">
          <stop offset="0%" stopColor="#F7EBD0" />
          <stop offset="52%" stopColor="#DCBA78" />
          <stop offset="100%" stopColor="#AE873C" />
        </radialGradient>
        <linearGradient id={wingId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1B5443" />
          <stop offset="100%" stopColor="#0A2C22" />
        </linearGradient>
      </defs>

      <g className={animated ? 'bot-bird-bob' : undefined}>
        {/* tail feathers */}
        <g className="bot-tail">
          <path d="M23 39 C18 46 14 53 16 58 C21 54 27 49 31 45 Z" fill="#0A2C22" opacity="0.92" />
          <path d="M26 42 C23 48 21 53 22 57 C26 53 30 48 33 44 Z" fill="#C5A059" opacity="0.5" />
        </g>

        {/* body */}
        <ellipse cx="32.5" cy="33" rx="14" ry="15" fill={`url(#${goldId})`} />
        <ellipse cx="29.5" cy="36" rx="8" ry="10" fill="#FAF3E2" opacity="0.55" />

        {/* wing */}
        <g className={animated ? 'bot-wing' : undefined}>
          <path d="M30 22 C21 25 16 33 18.5 44 C26 41.5 32 35 34 27.5 Z" fill={`url(#${wingId})`} />
          <path
            d="M27 27 C23.5 31 22.5 36 23.5 40.5"
            stroke="#C5A059"
            strokeWidth="1.1"
            strokeLinecap="round"
            fill="none"
            opacity="0.75"
          />
          <path
            d="M30 26 C27 30 26 34 27 37.5"
            stroke="#C5A059"
            strokeWidth="0.9"
            strokeLinecap="round"
            fill="none"
            opacity="0.45"
          />
        </g>

        <g className="bot-head">
          {/* crest */}
          <path d="M40 11 C43 6.5 47.5 5.5 51 8 C47.5 9.2 45 11.5 44 15 Z" fill="#B86B4B" />
          <path d="M37 10.5 C38.5 6 42 4.5 45 5.5 C42.5 7 40.5 9 39.6 12 Z" fill="#C97E5C" opacity="0.85" />

          {/* head */}
          <circle cx="39" cy="21" r="10.6" fill={`url(#${goldId})`} />
          <circle cx="42.5" cy="25.5" r="4.4" fill="#EFD3A0" opacity="0.85" />

          {/* beak */}
          <path d="M48 19.5 C52.5 19.5 55 22.5 53.8 26 C51.5 28.5 48 27.5 46.8 25 Z" fill="#B86B4B" />
          <path d="M48.5 24.2 C50.2 24.4 51.3 25.2 51.4 26.3" stroke="#7C3F2A" strokeWidth="0.8" fill="none" />

          {/* eye — tracked by the mascot, blinked by CSS */}
          <g className="bot-eye-track">
            <g className={animated ? 'bot-eye' : undefined}>
              <circle cx="41" cy="18.5" r="2.7" fill="#0A2C22" />
              <circle cx="41.9" cy="17.6" r="0.95" fill="#FAF8F5" />
            </g>
          </g>
        </g>

        {/* sparkle + perch dot */}
        <path
          d="M13 19 l0.9 2.2 2.2 0.9 -2.2 0.9 -0.9 2.2 -0.9 -2.2 -2.2 -0.9 2.2 -0.9 z"
          fill="#E4D2A6"
          className={animated ? 'bot-twinkle' : undefined}
        />
        <circle cx="33" cy="49" r="1.6" fill="#C5A059" opacity="0.7" />
      </g>
    </svg>
  );
}
