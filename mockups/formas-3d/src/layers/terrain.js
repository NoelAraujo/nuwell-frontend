const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const river = 'M165 -25 C80 100 325 64 234 165 S52 236 148 307 S240 344 212 430';
function hill(x, y, r) {
  return repeat(
    9,
    (i) =>
      `<path transform="translate(${x} ${y}) scale(${r * (1 - i * 0.099)})" d="M-115 -30 Q-110 -110 -28 -125 C56 -135 124 -72 116 12 S32 88 -6 121 S-156 86 -130 29Z" fill="${['#aad687', '#99cd80', '#84c47a', '#70ba73', '#57ae70', '#459f6b', '#378e65', '#287e5b', '#1d7056'][i]}" stroke="#eaffc6" stroke-opacity=".65" vector-effect="non-scaling-stroke"/>`,
  );
}
const maps = [
  `<rect width="400" height="400" fill="#cde59a"/>${hill(22, 90, 1.19)}${hill(366, 312, 1.45)}${hill(45, 390, 0.76)}${hill(359, 5, 0.74)}
<path d="${river}" stroke="#ecf3be" stroke-width="39" fill="none"/><path d="${river}" stroke="#43b8e6" stroke-width="27" fill="none"/><path d="${river}" stroke="#bdecff" stroke-width="2" fill="none"/>
<path d="M-10 253Q80 195 144 206T285 114T420 99" stroke="#fff" fill="none" stroke-width="6" stroke-dasharray="10 5"/>
`,
  `<rect width="400" height="400" fill="#79d9ef"/>${repeat(33, (i) => `<path d="M-5 ${i * 16 - 80} q100 -70 200 0 t220 0 v100H-5Z" fill="hsl(${191 + i * 0.7} 76% ${71 - i * 1.05}%)" stroke="#aff6ff" stroke-width="1.4"/>`)}`,
  `<rect width="400" height="400" fill="#ffce90"/>${repeat(18, (i) => `<path d="M-5 ${i * 26 - 60}l90 27 40 -11 104 39 88 -30 100 18v80H-5Z" stroke="#ffe1a9" stroke-width="3" fill="${['#f5ad68', '#e98851', '#d56a45', '#bf5338'][i % 4]}"/>`)}`,
];

// Two topographic plates, with a spring and a deeper catch basin.
for (const lake of [false, true]) {
  const shore = lake ? 157 : 88;
  const contour = (radius, k) =>
    Array.from({ length: 100 }, (_, i) => {
      const a = (i * Math.PI) / 50,
        r = radius * (1 + 0.083 * Math.sin(4 * a + k) + 0.055 * Math.cos(7 * a + k) + 0.024 * Math.sin(11 * a));
      return [200 + r * Math.cos(a), 200 + r * Math.sin(a)].join(',');
    }).join(' ');
  const greens = ['#114e49', '#186859', '#23846a', '#3d9c72', '#66b678', '#9acd82', '#cbe299', '#f5e6af'];
  const blues = ['#7ceadb', '#42cfcf', '#1ebbc5', '#139ebe', '#0c82ae', '#116898', '#145787'];
  maps.push(
    `<rect width="400" height="400" fill="#154d49"/>` +
      greens
        .map(
          (c, i) =>
            `<polygon points="${contour(shore + (7 - i) * 22, i * 0.17)}" fill="${c}" stroke="#e7fbd5" stroke-opacity=".45"/>`,
        )
        .join('') +
      (lake
        ? ''
        : '<path d="M25 -24 Q192 38 153 87 T200 200" stroke="#f4edbf" stroke-width="63" fill="none"/><path d="M25 -24 Q192 38 153 87 T200 200" stroke="#58dcd2" stroke-width="48" fill="none"/>') +
      blues
        .map(
          (c, i) =>
            `<polygon points="${contour(shore * (0.96 - i * 0.115), 1.2 + i * 0.12)}" fill="${c}" stroke="#9cf8f5" stroke-opacity=".52"/>`,
        )
        .join('') +
      repeat(45, (i) => {
        const x = (i * 97 + 14) % 400,
          y = (i * 131 + 50) % 400;
        return Math.hypot(x - 200, y - 200) > shore + 22
          ? `<g transform="translate(${x} ${y})"><ellipse cx="3" cy="4" rx="10" ry="8" fill="#164c4255"/><circle r="9" fill="#196753"/><circle cx="-2" cy="-3" r="6" fill="#5fac69"/></g>`
          : '';
      }),
  );
}

export { maps };
