/**
 * The artwork on the welcome screen, drawn as SVG so it looks the same on every phone (emoji
 * don't). Each piece is its own image so it can move on its own (WelcomeSnacks.tsx).
 */

export interface SnackArt {
  width: number;
  height: number;
  xml: string;
}

const svg = (width: number, height: number, body: string): SnackArt => ({
  width,
  height,
  xml: `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`,
});

/** One popped kernel: a few puffs with a warm shadow and a buttery centre. */
const kernel = (x: number, y: number, size: number, rotation: number): string => `
  <g transform="translate(${x} ${y}) rotate(${rotation}) scale(${size})">
    <circle cx="-8" cy="3" r="9.5" fill="#E9B44C"/>
    <circle cx="8" cy="4" r="10" fill="#E9B44C"/>
    <circle cx="0" cy="9" r="8.5" fill="#DDA23A"/>
    <circle cx="-8" cy="0" r="9" fill="#FFF0C2"/>
    <circle cx="8" cy="1" r="9.5" fill="#FFE9AE"/>
    <circle cx="0" cy="-7" r="9.5" fill="#FFF8E1"/>
    <circle cx="1" cy="5" r="7" fill="#FFE29A"/>
    <path d="M-4 2 Q0 6 5 1" stroke="#D9962B" stroke-width="2" stroke-linecap="round" fill="none"/>
    <circle cx="-3" cy="-10" r="2.6" fill="#FFFFFF"/>
  </g>`;

// Back row first, so the front ones overlap it.
const PILE: [number, number, number, number][] = [
  [100, 34, 1.15, 10],
  [74, 46, 1.15, -30],
  [127, 45, 1.2, 40],
  [52, 66, 1.1, 15],
  [100, 60, 1.25, 80],
  [149, 65, 1.1, -20],
  [36, 88, 1.05, -50],
  [76, 78, 1.25, 25],
  [124, 78, 1.25, -15],
  [164, 87, 1.05, 60],
  [56, 98, 1.15, 100],
  [100, 97, 1.25, -40],
  [144, 98, 1.15, 10],
];

export const POPCORN_ART = svg(
  200,
  250,
  `
  <defs>
    <linearGradient id="bucketShade" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#000000" stop-opacity="0.28"/>
      <stop offset="0.28" stop-color="#FFFFFF" stop-opacity="0.12"/>
      <stop offset="0.6" stop-color="#000000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.38"/>
    </linearGradient>
    <linearGradient id="bucketTop" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000000" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0"/>
    </linearGradient>
  </defs>
  ${PILE.map((item) => kernel(...item)).join('')}
  <path d="M24 108 Q100 128 176 108 L154 236 Q100 250 46 236 Z" fill="#FFF7EC"/>
  <path d="M24 108 Q37 112 50 114 L64 241 Q55 239 46 236 Z" fill="#E50914"/>
  <path d="M76 117 Q88 118 100 118 L100 246 Q91 246 82 244 Z" fill="#E50914"/>
  <path d="M125 117 Q138 116 150 114 L136 241 Q127 243 118 244 Z" fill="#E50914"/>
  <path d="M24 108 Q100 128 176 108 L173 126 Q100 146 27 126 Z" fill="url(#bucketTop)"/>
  <path d="M24 108 Q100 128 176 108 L154 236 Q100 250 46 236 Z" fill="url(#bucketShade)"/>
  <path d="M24 108 Q100 128 176 108" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" fill="none"/>
  `
);

export const SODA_ART = svg(
  120,
  230,
  `
  <defs>
    <linearGradient id="cup" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#1B3FA8"/>
      <stop offset="0.35" stop-color="#4C82F7"/>
      <stop offset="1" stop-color="#14307F"/>
    </linearGradient>
    <linearGradient id="lid" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#C9D2E3"/>
      <stop offset="0.35" stop-color="#FFFFFF"/>
      <stop offset="1" stop-color="#A9B4C9"/>
    </linearGradient>
  </defs>
  <path d="M62 76 L70 22 L96 12" stroke="#FFFFFF" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  <path d="M62 76 L70 22 L96 12" stroke="#E50914" stroke-width="9" stroke-dasharray="8 9" stroke-linejoin="round" fill="none"/>
  <path d="M16 88 L104 88 L92 218 Q60 228 28 218 Z" fill="url(#cup)"/>
  <path d="M19.500 122 Q60 132 100.500 122 L96 172 Q60 182 24 172 Z" fill="#FFF7EC"/>
  <path d="M60 133 L64.700 143.500 L76 144.700 L67.500 152.300 L70 163.500 L60 157.700 L50 163.500 L52.500 152.300 L44 144.700 L55.300 143.500 Z" fill="#FFB800"/>
  <path d="M26 70 Q60 62 94 70 L97 80 L23 80 Z" fill="url(#lid)"/>
  <rect x="10" y="78" width="100" height="13" rx="6.500" fill="url(#lid)"/>
  <path d="M28 98 L37 208" stroke="#FFFFFF" stroke-opacity="0.3" stroke-width="5" stroke-linecap="round"/>
  `
);

const remoteButtons = [0, 1, 2]
  .flatMap((row) =>
    [0, 1, 2].map(
      (column) =>
        `<circle cx="${22 + column * 18}" cy="${136 + row * 18}" r="5.500" fill="#8A90A0"/>`
    )
  )
  .join('');

export const REMOTE_ART = svg(
  80,
  230,
  `
  <defs>
    <linearGradient id="remote" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#6B7182"/>
      <stop offset="0.14" stop-color="#434857"/>
      <stop offset="0.85" stop-color="#2D313D"/>
      <stop offset="1" stop-color="#1D2029"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="72" height="222" rx="24" fill="url(#remote)"/>
  <rect x="5" y="5" width="70" height="220" rx="23" stroke="#A6ADBF" stroke-opacity="0.55" stroke-width="2" fill="none"/>
  <circle cx="40" cy="30" r="10" fill="#E50914"/>
  <path d="M40 24 L40 30 M36 27 A5 5 0 1 0 44 27" stroke="#FFFFFF" stroke-width="1.800" stroke-linecap="round" fill="none"/>
  <circle cx="40" cy="80" r="27" fill="#171A22"/>
  <circle cx="40" cy="80" r="11" fill="#5A6072"/>
  <path d="M35.500 62 L40 57.500 L44.500 62 M35.500 98 L40 102.500 L44.500 98 M22 75.500 L17.500 80 L22 84.500 M58 75.500 L62.500 80 L58 84.500" stroke="#D5D9E3" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  <circle cx="40" cy="118" r="2" fill="#5A6072"/>
  ${remoteButtons}
  <rect x="16" y="192" width="21" height="12" rx="6" fill="#4C82F7"/>
  <rect x="43" y="192" width="21" height="12" rx="6" fill="#FFB800"/>
  `
);

export const KERNEL_ART = svg(44, 44, kernel(22, 22, 1, 0));
