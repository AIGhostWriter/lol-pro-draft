// ============================================================
// Official-Style League Vector Logos & Worlds Slogans
// ============================================================

window.LEAGUE_BRANDING = {
  LCK: {
    name: 'LCK',
    subtitle: 'LEAGUE OF LEGENDS CHAMPIONS KOREA',
    color: '#e6c068',
    svg: `
      <svg viewBox="0 0 180 72" fill="none" xmlns="http://www.w3.org/2000/svg">
        <g transform="translate(8, 10)">
          <path d="M22 26L6 6L28 18L22 26Z" fill="currentColor"/>
          <path d="M30 26L46 6L24 18L30 26Z" fill="currentColor" opacity="0.85"/>
          <path d="M20 29L2 38L24 34L20 29Z" fill="currentColor" opacity="0.7"/>
          <path d="M32 29L50 38L28 34L32 29Z" fill="currentColor" opacity="0.9"/>
          <polygon points="26,20 30,26 26,46 22,26" fill="currentColor"/>
        </g>
        <text x="68" y="48" fill="currentColor" font-family="'Anton', 'Oswald', sans-serif" font-size="38" letter-spacing="3">LCK</text>
      </svg>
    `
  },
  LPL: {
    name: 'LPL',
    subtitle: 'LEAGUE OF LEGENDS PRO LEAGUE',
    color: '#ff4757',
    svg: `
      <svg viewBox="0 0 180 72" fill="none" xmlns="http://www.w3.org/2000/svg">
        <g transform="translate(10, 12)">
          <path d="M6 6H22L28 24L34 6H50L34 48H22L6 6Z" fill="currentColor"/>
          <polygon points="28,12 33,24 28,38 23,24" class="cut"/>
          <path d="M2 16L12 16L16 28L6 28Z" fill="currentColor" opacity="0.75"/>
          <path d="M54 16L44 16L40 28L50 28Z" fill="currentColor" opacity="0.75"/>
        </g>
        <text x="72" y="48" fill="currentColor" font-family="'Anton', 'Oswald', sans-serif" font-size="38" letter-spacing="3">LPL</text>
      </svg>
    `
  },
  MSI: {
    name: 'MSI',
    subtitle: 'MID-SEASON INVITATIONAL',
    color: '#00d2d3',
    svg: `
      <svg viewBox="0 0 180 72" fill="none" xmlns="http://www.w3.org/2000/svg">
        <g transform="translate(12, 10)">
          <polygon points="26,2 48,18 40,48 12,48 4,18" stroke="currentColor" stroke-width="3.5" fill="none"/>
          <polygon points="26,10 38,22 26,42 14,22" fill="currentColor"/>
          <line x1="26" y1="2" x2="26" y2="48" class="cut-s" stroke-width="2"/>
        </g>
        <text x="70" y="48" fill="currentColor" font-family="'Anton', 'Oswald', sans-serif" font-size="38" letter-spacing="3">MSI</text>
      </svg>
    `
  },
  Worlds: {
    name: 'WORLDS',
    subtitle: 'LEAGUE OF LEGENDS WORLD CHAMPIONSHIP',
    color: '#c7b8ff',
    svg: `
      <svg viewBox="0 0 210 72" fill="none" xmlns="http://www.w3.org/2000/svg">
        <g transform="translate(8, 8)">
          <polygon points="26,2 32,20 50,26 32,32 26,50 20,32 2,26 20,20" fill="currentColor"/>
          <circle cx="26" cy="26" r="18" stroke="currentColor" stroke-width="2" opacity="0.45"/>
          <polygon points="26,14 31,26 26,38 21,26" class="cut"/>
        </g>
        <text x="64" y="47" fill="currentColor" font-family="'Anton', 'Oswald', sans-serif" font-size="34" letter-spacing="2">WORLDS</text>
      </svg>
    `
  }
};

window.LEAGUE_SLOGANS = {
  Worlds: [
    { text: 'THIS IS OUR MOMENT', sub: 'WORLDS 2026' },
    { text: 'EARN YOUR LEGACY', sub: 'WORLDS 2025' },
    { text: 'MAKE THEM BELIEVE', sub: 'WORLDS 2024' },
    { text: 'THE GRIND. THE GLORY.', sub: 'WORLDS 2023' },
    { text: 'ONE & ONLY', sub: 'WORLDS 2022' },
    { text: 'MAKE / BREAK', sub: 'WORLDS 2021' },
    { text: 'TAKE OVER', sub: 'WORLDS 2020' }
  ],
  MSI: [
    { text: 'CALL YOUR SHOT', sub: 'MSI 2026' },
    { text: 'IGNITE THE FIRE WITHIN', sub: 'MSI 2025' },
    { text: 'BECOME THE UNKNOWN', sub: 'MSI 2024' },
    { text: 'DEFY', sub: 'MSI 2023' },
    { text: 'TAKE NOTES', sub: 'MSI 2022' },
    { text: 'BREAK OUT', sub: 'MSI 2021' }
  ],
  LCK: [
    { text: 'MAKE SOME NOISE', sub: 'LCK · CHAMPIONS KOREA' },
    { text: 'PROVE YOURSELF', sub: 'LCK · CHAMPIONS KOREA' },
    { text: 'EARN YOUR LEGACY', sub: 'LCK · CHAMPIONS KOREA' },
    { text: 'THE GRIND. THE GLORY.', sub: 'LCK · CHAMPIONS KOREA' }
  ],
  LPL: [
    { text: 'ALL WE FIGHT FOR', sub: 'LPL · PRO LEAGUE' },
    { text: 'MAKE SOME NOISE', sub: 'LPL · PRO LEAGUE' },
    { text: 'BREAK OUT', sub: 'LPL · PRO LEAGUE' },
    { text: 'TAKE OVER', sub: 'LPL · PRO LEAGUE' }
  ]
};

window.WORLDS_SLOGANS = window.LEAGUE_SLOGANS.Worlds.map((s) => s.text);
