// Gera os ícones do PWA a partir do símbolo da Kedot (marcador com ponto menta).
// Uso: npm run icons
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";

const PETROLEO = "#102A33";
const MENTA = "#65E6B4";

// Símbolo desenhado em uma área de 512x512. `pad` controla a margem (maskable precisa de área segura).
function symbol(size, { pad = 0.22, rounded = true } = {}) {
  const s = 512;
  const inner = s * (1 - pad * 2);
  const o = s * pad;
  const w = inner * 0.62;
  const h = inner * 0.82;
  const x = o + (inner - w) / 2;
  const y = o + (inner - h) / 2;
  const stroke = inner * 0.085;
  const notch = h * 0.2;
  const path = `M ${x} ${y + stroke} Q ${x} ${y} ${x + stroke} ${y} L ${x + w - stroke} ${y} Q ${x + w} ${y} ${x + w} ${y + stroke}
    L ${x + w} ${y + h} L ${x + w / 2} ${y + h - notch} L ${x} ${y + h} Z`;
  const dot = inner * 0.085;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${s} ${s}">
    <rect width="${s}" height="${s}" rx="${rounded ? s * 0.22 : 0}" fill="${PETROLEO}"/>
    <path d="${path}" fill="none" stroke="#FFFFFF" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${x + w * 0.7}" cy="${y + h * 0.52}" r="${dot}" fill="${MENTA}"/>
  </svg>`;
}

mkdirSync("public/icons", { recursive: true });
const jobs = [
  ["public/icons/icon-192.png", 192, { rounded: false }],
  ["public/icons/icon-512.png", 512, { rounded: false }],
  ["public/icons/maskable-512.png", 512, { pad: 0.3, rounded: false }],
  ["public/icons/apple-touch-icon.png", 180, { rounded: false }],
  ["public/icons/badge-96.png", 96, { rounded: false }],
];
for (const [file, size, opts] of jobs) {
  await sharp(Buffer.from(symbol(size, opts))).png().toFile(file);
}
writeFileSync("public/icons/kedot-symbol.svg", symbol(512, { rounded: true }));
console.log("Ícones gerados em public/icons");
