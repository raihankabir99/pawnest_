interface BirdAvatarProps {
  className?: string;
  animated?: boolean;
  wave?: boolean;
  idPrefix?: string;
  decorative?: boolean;
  label?: string;
}

export default function BirdAvatar({
  className = 'h-10 w-10',
  animated = true,
  wave = false,
  idPrefix = 'aseel',
  decorative = false,
  label = 'Aseel, PawNest assistant',
}: BirdAvatarProps) {
  const goldId = `${idPrefix}-gold`;
  const wingId = `${idPrefix}-wing`;
  const blueWingId = `${idPrefix}-blue-wing`;
  const chestId = `${idPrefix}-chest`;
  const beakId = `${idPrefix}-beak`;

  return (
    <svg
      viewBox="0 0 512 512"
      className={className}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? true : undefined}
      focusable="false"
    >
      <defs>
        <radialGradient id={chestId} cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#FFC843" />
          <stop offset="60%" stopColor="#F98B25" />
          <stop offset="100%" stopColor="#D45214" />
        </radialGradient>
        <radialGradient id={goldId} cx="45%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#FF6B4A" />
          <stop offset="70%" stopColor="#E03816" />
          <stop offset="100%" stopColor="#A82006" />
        </radialGradient>
        <linearGradient id={beakId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFE082" />
          <stop offset="60%" stopColor="#E6A13B" />
          <stop offset="100%" stopColor="#9E6116" />
        </linearGradient>
        <linearGradient id={wingId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#E63914" />
          <stop offset="50%" stopColor="#F98B25" />
          <stop offset="100%" stopColor="#E6A13B" />
        </linearGradient>
        <linearGradient id={blueWingId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4A90E2" />
          <stop offset="100%" stopColor="#1B4DA1" />
        </linearGradient>
      </defs>

      <g className={animated ? `bot-bird-bob${wave ? ' bot-avatar-wave' : ''}` : undefined}>
        {/* Tail feathers */}
        <g className="bot-tail">
          <path d="M220 420 C210 460 200 480 215 500 C230 480 240 450 250 420 Z" fill="#1B4DA1" />
          <path d="M245 425 C240 465 245 490 260 505 C270 485 275 455 275 420 Z" fill="#4A90E2" />
          <path d="M270 420 C280 460 290 485 280 500 C270 480 260 450 255 420 Z" fill="#E03816" />
        </g>

        {/* Feet / Legs */}
        <g fill="#8B5A2B">
          <path d="M210 450 L195 480 L205 485 L215 460 Z" />
          <path d="M190 478 L180 485 L200 488 Z" />
          <path d="M302 450 L317 480 L307 485 L297 460 Z" />
          <path d="M322 478 L332 485 L312 488 Z" />
        </g>

        {/* Main Body */}
        <ellipse cx="256" cy="310" rx="95" ry="115" fill={`url(#${goldId})`} />
        {/* Textured chest feathers */}
        <path d="M190 260 Q256 420 322 260 Q256 450 190 260 Z" fill={`url(#${chestId})`} />

        {/* Wings outstretched (Macaw pose from reference) */}
        <g className={animated ? 'bot-wing' : undefined}>
          {/* Left Wing */}
          <g transform="translate(180, 260) rotate(-18)">
            <path d="M0 0 C-60 10 -130 30 -165 40 C-130 65 -70 80 0 60 Z" fill={`url(#${wingId})`} />
            <path d="M-30 20 C-80 30 -120 45 -150 50 C-125 70 -70 75 -20 55 Z" fill="#F98B25" />
            <path d="M-80 38 C-110 45 -135 52 -155 50 C-145 65 -115 70 -90 62 Z" fill="#4A90E2" />
            {/* Wing feathers detail lines */}
            <path d="M-20 20 L-40 45 M-40 25 L-70 52 M-60 30 L-100 58 M-90 38 L-130 55" stroke="#9E1A00" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
          </g>
          {/* Right Wing */}
          <g transform="translate(332, 260) scale(-1, 1) rotate(-18)">
            <path d="M0 0 C-60 10 -130 30 -165 40 C-130 65 -70 80 0 60 Z" fill={`url(#${wingId})`} />
            <path d="M-30 20 C-80 30 -120 45 -150 50 C-125 70 -70 75 -20 55 Z" fill="#F98B25" />
            <path d="M-80 38 C-110 45 -135 52 -155 50 C-145 65 -115 70 -90 62 Z" fill="#4A90E2" />
            <path d="M-20 20 L-40 45 M-40 25 L-70 52 M-60 30 L-100 58 M-90 38 L-130 55" stroke="#9E1A00" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
          </g>
        </g>

        {/* Head & Face Patch */}
        <g className="bot-head">
          {/* Head base */}
          <circle cx="256" cy="180" r="92" fill={`url(#${goldId})`} />
          
          {/* White feather skin patches around eyes */}
          <path d="M185 160 C165 140 185 100 220 120 C240 130 240 160 220 185 Z" fill="#FCEEDC" opacity="0.95" />
          <path d="M327 160 C347 140 327 100 292 120 C272 130 272 160 292 185 Z" fill="#FCEEDC" opacity="0.95" />

          {/* Red Crest feathers on top */}
          <path d="M246 88 C240 60 250 40 260 35 C270 55 272 75 266 90 Z" fill="#E03816" />
          <path d="M230 95 C220 70 230 55 240 50 C245 65 248 80 245 98 Z" fill="#F98B25" />
          <path d="M272 95 C282 70 272 55 262 50 C257 65 254 80 257 98 Z" fill="#F98B25" />

          {/* Eyes */}
          <g className="bot-eye-track">
            <g className={animated ? 'bot-eye' : undefined}>
              {/* Left Eye */}
              <circle cx="212" cy="142" r="24" fill="#0A2C22" />
              <circle cx="212" cy="142" r="20" fill="#14B882" />
              <circle cx="206" cy="136" r="10" fill="#0A2C22" />
              <circle cx="203" cy="132" r="5" fill="#FFFFFF" />
              <circle cx="218" cy="150" r="2" fill="#FFFFFF" opacity="0.8" />
              {/* Eyelids / Brow */}
              <path d="M188 130 C195 120 225 120 236 130" stroke="#B84A22" strokeWidth="4" strokeLinecap="round" fill="none" />

              {/* Right Eye */}
              <circle cx="300" cy="142" r="24" fill="#0A2C22" />
              <circle cx="300" cy="142" r="20" fill="#14B882" />
              <circle cx="294" cy="136" r="10" fill="#0A2C22" />
              <circle cx="291" cy="132" r="5" fill="#FFFFFF" />
              <circle cx="306" cy="150" r="2" fill="#FFFFFF" opacity="0.8" />
              <path d="M276 130 C283 120 313 120 324 130" stroke="#B84A22" strokeWidth="4" strokeLinecap="round" fill="none" />
            </g>
          </g>

          {/* Large curved Macaw beak */}
          <path d="M232 155 Q256 160 280 155 Q305 210 256 250 Q207 210 232 155 Z" fill={`url(#${beakId})`} />
          {/* Beak highlight & tip */}
          <path d="M240 165 Q256 170 272 165 Q290 205 256 238 Q222 205 240 165 Z" fill="#FFEAA5" opacity="0.5" />
          <path d="M250 235 Q256 252 262 235 Q256 242 250 235 Z" fill="#5E380E" />
          {/* Nostrils */}
          <circle cx="242" cy="168" r="3" fill="#6B4219" />
          <circle cx="270" cy="168" r="3" fill="#6B4219" />
          {/* Smiling mouth curve under beak */}
          <path d="M236 210 Q256 225 276 210" stroke="#5E380E" strokeWidth="3" strokeLinecap="round" fill="none" />
        </g>
      </g>
    </svg>
  );
}
