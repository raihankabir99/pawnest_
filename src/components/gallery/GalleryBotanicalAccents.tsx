interface BotanicalProps {
  variant: 'hero' | 'grid';
}

/**
 * Purely decorative, ultra-low-opacity fine-line feather and botanical leaf
 * sprigs placed strictly in the outer corners of the Gallery section.
 *
 * - Always `pointer-events-none`, `aria-hidden="true"`, and layered beneath
 *   interactive cards and text (`z-0`).
 * - Uses logical `start-*` / `end-*` placement and mirrors cleanly in AR RTL.
 * - Matches PawNest's muted bronze and sage tones: softly visible on mobile
 *   (`< md`) at ~13–15% opacity tucked inside outer corners, and ~6–9% on `md+`.
 */
function FeatherSprig({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 260 280"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {/* Soft muted sage leaf silhouettes tucked behind the fine-line feather */}
      <g fill="#5b6d5b" fillOpacity="0.48">
        <path d="M52 268C64 236 92 208 134 196C116 226 88 250 52 268Z" />
        <path d="M12 246C34 218 68 198 112 192C90 218 54 238 12 246Z" />
        <path d="M96 276C124 252 162 238 206 238C176 260 138 274 96 276Z" />
      </g>

      {/* Delicate fine-line engraved bird feather in muted bronze */}
      <g stroke="#8a714c" strokeLinecap="round" strokeLinejoin="round">
        {/* Central rachis (spine) */}
        <path d="M14 272C42 206 88 124 148 42" strokeWidth="1.25" />
        {/* Outer feather contour */}
        <path
          d="M28 242C12 194 26 122 86 64C108 42 132 30 152 34C160 54 152 88 134 126C106 184 68 232 28 242Z"
          strokeWidth="0.9"
          strokeOpacity="0.85"
        />
        {/* Sweeping left-side barbs */}
        <path d="M40 216C28 196 26 174 34 154" strokeWidth="0.7" strokeOpacity="0.7" />
        <path d="M54 192C38 170 36 144 48 122" strokeWidth="0.7" strokeOpacity="0.72" />
        <path d="M70 166C52 142 52 116 68 94" strokeWidth="0.7" strokeOpacity="0.72" />
        <path d="M88 138C70 116 72 90 90 70" strokeWidth="0.7" strokeOpacity="0.7" />
        <path d="M106 108C92 90 96 68 114 52" strokeWidth="0.65" strokeOpacity="0.65" />
        <path d="M126 78C118 64 122 48 136 38" strokeWidth="0.6" strokeOpacity="0.6" />
        {/* Sweeping right-side barbs */}
        <path d="M44 218C68 214 90 198 106 176" strokeWidth="0.7" strokeOpacity="0.7" />
        <path d="M58 194C84 188 106 170 120 148" strokeWidth="0.7" strokeOpacity="0.72" />
        <path d="M74 166C98 158 120 140 132 118" strokeWidth="0.7" strokeOpacity="0.72" />
        <path d="M92 138C116 128 134 110 144 88" strokeWidth="0.7" strokeOpacity="0.7" />
        <path d="M110 108C128 100 144 84 150 64" strokeWidth="0.65" strokeOpacity="0.65" />
        <path d="M128 78C140 72 150 58 152 44" strokeWidth="0.6" strokeOpacity="0.6" />
      </g>

      {/* Secondary fine-line olive leaf stem curling gently outward */}
      <g stroke="#8a714c" strokeWidth="0.85" strokeOpacity="0.7" strokeLinecap="round">
        <path d="M122 276C148 232 184 190 236 160" />
        <path d="M168 222C162 198 172 178 192 170C194 192 184 212 168 222Z" fill="#8a714c" fillOpacity="0.16" />
        <path d="M196 196C198 172 214 156 236 152C232 174 216 190 196 196Z" fill="#5b6d5b" fillOpacity="0.2" />
        <path d="M148 248C168 242 188 246 204 260C182 266 164 262 148 248Z" fill="#8a714c" fillOpacity="0.14" />
      </g>
    </svg>
  );
}

function LightFeatherSprig({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 220 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <g fill="#5b6d5b" fillOpacity="0.38">
        <path d="M18 14C44 28 66 56 76 92C50 74 28 46 18 14Z" />
        <path d="M58 6C82 28 96 58 98 94C76 70 60 40 58 6Z" />
      </g>
      <g stroke="#8a714c" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 10C58 58 104 114 146 186" strokeWidth="1.15" />
        <path
          d="M28 24C70 16 120 44 150 96C164 122 168 150 158 172C136 168 108 152 84 126C48 86 24 50 28 24Z"
          strokeWidth="0.85"
          strokeOpacity="0.8"
        />
        <path d="M48 48C68 38 92 40 112 52" strokeWidth="0.65" strokeOpacity="0.68" />
        <path d="M68 72C90 64 116 68 134 84" strokeWidth="0.65" strokeOpacity="0.7" />
        <path d="M88 98C110 92 134 98 150 116" strokeWidth="0.65" strokeOpacity="0.7" />
        <path d="M108 124C126 122 146 128 158 144" strokeWidth="0.65" strokeOpacity="0.65" />
        <path d="M44 50C38 72 42 96 56 116" strokeWidth="0.65" strokeOpacity="0.65" />
        <path d="M66 76C62 100 70 124 88 140" strokeWidth="0.65" strokeOpacity="0.68" />
        <path d="M90 104C90 126 102 146 120 158" strokeWidth="0.65" strokeOpacity="0.65" />
      </g>
    </svg>
  );
}

export default function GalleryBotanicalAccents({ variant }: BotanicalProps) {
  if (variant === 'hero') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 select-none overflow-hidden"
      >
        {/* Bottom-start feather & sage leaf corner accent (mirrors in AR RTL) */}
        <FeatherSprig className="absolute -bottom-2 -start-2 h-28 w-28 opacity-[0.13] sm:h-40 sm:w-40 md:-bottom-5 md:-start-5 md:h-56 md:w-56 md:opacity-[0.09] lg:-bottom-6 lg:-start-4 lg:h-72 lg:w-72 rtl:-scale-x-100" />
        {/* Top-end delicate feather corner accent (mirrors in AR RTL) */}
        <LightFeatherSprig className="absolute -end-2 -top-2 h-24 w-24 opacity-[0.12] sm:h-32 sm:w-32 md:-end-4 md:-top-5 md:h-44 md:w-44 md:opacity-[0.075] lg:h-56 lg:w-56 rtl:-scale-x-100" />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 select-none overflow-hidden"
    >
      {/* Subtle outer corners behind the gallery grid — softly tucked in on mobile (< md) */}
      <LightFeatherSprig className="absolute -start-2 top-0 h-24 w-24 -rotate-6 opacity-[0.12] sm:h-32 sm:w-32 md:-start-8 md:top-4 md:h-44 md:w-44 md:-rotate-12 md:opacity-[0.06] lg:h-56 lg:w-56 rtl:rotate-6 md:rtl:rotate-12 rtl:-scale-x-100" />
      <FeatherSprig className="absolute -bottom-2 -end-2 h-28 w-28 opacity-[0.13] sm:h-36 sm:w-36 md:-bottom-5 md:-end-5 md:h-52 md:w-52 md:opacity-[0.075] lg:h-64 lg:w-64 -scale-x-100 rtl:scale-x-100" />
    </div>
  );
}
