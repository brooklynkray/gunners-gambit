// The badge of our invented regiment: a flaming grenade on a chequered shield, crossed rammers and laurel. Drawn for this game.
const leaf = (x: number, y: number, r: number, s: number) => `<path transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0 0C5-5 6-14 0-22C-6-14-5-5 0 0Z"/>`;
function laurel(): string { let o = ''; for (let i = 0; i < 9; i++) { const a = (18 + i * 15.5) * (Math.PI / 180), R = 87, x = 100 - Math.sin(a) * R, y = 110 + Math.cos(a) * R, t = -90 - (18 + i * 15.5) + 90; o += leaf(x, y, t - 118, 0.86) + leaf(x, y, t - 52, 0.86); } return o; }
let made = 0;
/** Each copy gets its own ids, or a hidden copy would take the colours away from a visible one. */
export const crest = (): string => {
  const id = `c${++made}`;
  let sq = ''; for (let r = 0; r < 6; r++) for (let f = 0; f < 4; f++) if ((r + f) % 2) sq += `<rect x="${60 + f * 20}" y="${56 + r * 20}" width="20" height="20"/>`;
  const l = laurel(), rod = '<g><rect x="96.5" y="8" width="7" height="190" rx="3"/><rect x="91" y="4" width="18" height="24" rx="5"/><circle cx="100" cy="199" r="5.5"/></g>';
  return `<svg viewBox="0 0 200 214" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="${id}g" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#fbe9b4"/><stop offset=".42" stop-color="#d3a04a"/><stop offset=".6" stop-color="#8d5f20"/><stop offset="1" stop-color="#ecc877"/></linearGradient><clipPath id="${id}s"><path d="M60 56H140V112C140 146 118 162 100 172C82 162 60 146 60 112Z"/></clipPath></defs>
  <g fill="url(#${id}g)"><g transform="rotate(38 100 108)">${rod}</g><g transform="rotate(-38 100 108)">${rod}</g>${l}<g transform="translate(200 0) scale(-1 1)">${l}</g><path d="M54 50H146V113C146 150 121 168 100 179C79 168 54 150 54 113Z"/></g>
  <g clip-path="url(#${id}s)"><rect x="54" y="50" width="92" height="130" fill="#7d0f1a"/><g fill="#101a2e">${sq}</g></g>
  <g fill="url(#${id}g)" stroke="#1a0d06" stroke-width="2"><path d="M100 104C84 96 80 82 89 68C89 76 93 79 95 76C92 66 97 57 105 50C103 60 109 63 111 71C113 69 113 66 112 63C122 76 119 96 100 104Z"/><rect x="92" y="101" width="16" height="8" rx="2"/><circle cx="100" cy="128" r="21"/></g><path d="M88 120a15 15 0 0 1 12-7" fill="none" stroke="#fff3cf" stroke-width="3" stroke-linecap="round" opacity=".8"/></svg>`;
};
