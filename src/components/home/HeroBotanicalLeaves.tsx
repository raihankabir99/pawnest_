/**
 * Delicate desktop-only botanical line-art background for the Homepage Hero.
 * Pure inline SVG outlines in muted emerald and sand with GPU-only CSS drift
 * animations (stopped automatically under prefers-reduced-motion).
 */
export default function HeroBotanicalLeaves() {
  return (
    <div
      className="pointer-events-none absolute inset-0 hidden overflow-hidden select-none lg:block"
      aria-hidden="true"
    >
      {/* Top-end graceful botanical stem curving inward */}
      <svg
        viewBox="0 0 280 340"
        fill="none"
        className="hero-leaf hero-leaf-a absolute -top-6 -end-6 h-[290px] w-[240px] text-emerald/[0.11] rtl:-scale-x-100 xl:h-[340px] xl:w-[280px]"
      >
        <path
          d="M270 10 C215 62, 165 130, 128 214 C108 258, 92 296, 78 326"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <path
          d="M236 46 C206 32, 178 44, 166 70 C196 76, 224 68, 236 46 Z"
          stroke="currentColor"
          strokeWidth="1.05"
          strokeLinejoin="round"
        />
        <path
          d="M210 82 C238 86, 256 110, 248 136 C224 128, 206 108, 210 82 Z"
          stroke="currentColor"
          strokeWidth="1.05"
          strokeLinejoin="round"
        />
        <path
          d="M180 124 C146 112, 114 128, 102 158 C136 164, 166 152, 180 124 Z"
          stroke="currentColor"
          strokeWidth="1.05"
          strokeLinejoin="round"
        />
        <path
          d="M158 168 C192 174, 214 200, 204 230 C176 220, 156 196, 158 168 Z"
          stroke="currentColor"
          strokeWidth="1.05"
          strokeLinejoin="round"
        />
        <path
          d="M128 216 C98 208, 72 224, 62 252 C90 256, 116 242, 128 216 Z"
          stroke="currentColor"
          strokeWidth="1.05"
          strokeLinejoin="round"
        />
        <path
          d="M106 258 C132 266, 146 288, 138 312 C116 302, 104 282, 106 258 Z"
          stroke="currentColor"
          strokeWidth="1.05"
          strokeLinejoin="round"
        />
        <path
          d="M201 58 C191 60, 180 64, 172 67 M148 139 C132 145, 118 151, 108 156 M180 194 C188 204, 195 215, 200 224"
          stroke="currentColor"
          strokeWidth="0.7"
          strokeLinecap="round"
          opacity="0.7"
        />
      </svg>

      {/* Bottom-start delicate botanical feather frond */}
      <svg
        viewBox="0 0 320 300"
        fill="none"
        className="hero-leaf hero-leaf-b absolute -bottom-8 -start-8 h-[250px] w-[265px] text-gold-ink/[0.13] rtl:-scale-x-100 xl:h-[290px] xl:w-[310px]"
      >
        <path
          d="M22 292 C58 228, 110 164, 168 104 C202 68, 232 38, 258 18"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <path
          d="M258 18 C222 24, 180 48, 148 82 C112 120, 82 164, 62 212 C88 214, 128 198, 164 166 C206 128, 240 76, 258 18 Z"
          fill="currentColor"
          fillOpacity="0.14"
          stroke="currentColor"
          strokeWidth="1.05"
          strokeLinejoin="round"
        />
        <path
          d="M196 76 C180 78, 162 84, 146 92 M176 98 C156 102, 134 112, 116 124 M152 122 C132 128, 110 140, 92 156 M128 148 C108 156, 88 170, 74 186 M206 66 C208 82, 206 100, 198 118 M184 90 C184 110, 178 130, 168 150 M158 116 C156 138, 148 160, 134 178 M128 146 C122 166, 112 184, 98 198"
          stroke="currentColor"
          strokeWidth="0.65"
          strokeLinecap="round"
          opacity="0.72"
        />
      </svg>

      {/* Upper-middle drifting botanical feather behind the collage transition */}
      <svg
        viewBox="0 0 210 260"
        fill="none"
        className="hero-leaf hero-leaf-c absolute start-[43%] top-[4%] h-[200px] w-[160px] text-emerald/[0.09] rtl:-scale-x-100 xl:h-[236px] xl:w-[190px]"
      >
        <path
          d="M168 242 C136 188, 100 126, 66 56 C58 38, 52 24, 48 12"
          stroke="currentColor"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
        <path
          d="M48 12 C80 26, 112 56, 136 96 C160 136, 172 180, 168 214 C138 206, 106 180, 82 140 C58 100, 46 56, 48 12 Z"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        <path
          d="M68 54 C84 52, 100 54, 112 60 M84 82 C104 82, 122 86, 136 96 M102 114 C122 116, 140 124, 154 136 M120 148 C138 152, 154 162, 164 176 M70 62 C64 78, 62 94, 66 110 M88 94 C82 112, 82 132, 88 150 M108 128 C104 146, 106 164, 114 180"
          stroke="currentColor"
          strokeWidth="0.65"
          strokeLinecap="round"
          opacity="0.68"
        />
      </svg>

      {/* Subtle mid-start floating leaf outline near headline whitespace */}
      <svg
        viewBox="0 0 180 180"
        fill="none"
        className="hero-leaf hero-leaf-e absolute -start-10 top-[26%] h-[140px] w-[140px] text-gold-ink/[0.08] rtl:-scale-x-100 xl:h-[168px] xl:w-[168px]"
      >
        <path
          d="M16 146 C46 116, 86 78, 134 38"
          stroke="currentColor"
          strokeWidth="1.05"
          strokeLinecap="round"
        />
        <path
          d="M134 38 C102 36, 68 52, 46 80 C28 102, 20 126, 22 142 C46 142, 74 128, 98 102 C118 82, 130 60, 134 38 Z"
          stroke="currentColor"
          strokeWidth="0.95"
          strokeLinejoin="round"
        />
        <path
          d="M104 64 C90 66, 76 70, 64 78 M82 86 C68 88, 54 94, 42 104 M94 74 C96 86, 94 98, 88 110"
          stroke="currentColor"
          strokeWidth="0.6"
          strokeLinecap="round"
          opacity="0.65"
        />
      </svg>

      {/* Bottom-end quiet leaf sprig tucked behind the habitat panel */}
      <svg
        viewBox="0 0 220 180"
        fill="none"
        className="hero-leaf hero-leaf-d absolute -bottom-6 end-[12%] h-[150px] w-[184px] text-emerald/[0.105] rtl:-scale-x-100 xl:h-[172px] xl:w-[210px]"
      >
        <path
          d="M28 172 C76 132, 128 92, 194 48"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
        <path
          d="M90 126 C86 98, 100 72, 124 62 C126 90, 114 114, 90 126 Z"
          stroke="currentColor"
          strokeWidth="0.95"
          strokeLinejoin="round"
        />
        <path
          d="M118 104 C142 102, 162 114, 170 136 C146 136, 126 126, 118 104 Z"
          stroke="currentColor"
          strokeWidth="0.95"
          strokeLinejoin="round"
        />
        <path
          d="M150 78 C148 54, 162 32, 184 24 C186 48, 174 68, 150 78 Z"
          stroke="currentColor"
          strokeWidth="0.95"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
