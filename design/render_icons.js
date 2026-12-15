const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const BIRD = `
  <ellipse cx="700" cy="430" rx="190" ry="58" transform="rotate(-55 700 430)" opacity="0.95"/>
  <ellipse cx="740" cy="490" rx="205" ry="58" transform="rotate(-35 740 490)" opacity="0.95"/>
  <ellipse cx="760" cy="560" rx="205" ry="58" transform="rotate(-12 760 560)" opacity="0.95"/>
  <ellipse cx="565" cy="620" rx="255" ry="195" transform="rotate(-12 565 620)"/>
  <rect x="500" y="770" width="28" height="150" rx="10"/>
  <rect x="590" y="770" width="28" height="150" rx="10"/>
  <path d="M470 918 L560 918 L540 950 L490 950 Z"/>
  <path d="M562 918 L652 918 L632 950 L582 950 Z"/>
  <circle cx="345" cy="440" r="112"/>
  <path d="M240 430 L320 396 L320 470 Z"/>
  <ellipse cx="345" cy="520" rx="24" ry="34"/>
  <circle cx="300" cy="330" r="34"/>
  <circle cx="345" cy="308" r="38"/>
  <circle cx="392" cy="326" r="32"/>
`;

const flatSvg = `
<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#C98A15"/>
      <stop offset="1" stop-color="#8A5A0A"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bgGrad)"/>
  <g fill="#FAF8F3">${BIRD}</g>
  <circle cx="368" cy="424" r="14" fill="#8A5A0A"/>
</svg>`;

const fgSvg = `
<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  <g fill="#B4790E" transform="translate(512 512) scale(0.62) translate(-565 -600)">${BIRD}</g>
</svg>`;

const splashSvg = `
<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  <g fill="#B4790E" transform="translate(512 512) scale(0.55) translate(-565 -600)">${BIRD}</g>
</svg>`;

const outDir = path.join(__dirname, '..', 'assets');

async function main() {
  await sharp(Buffer.from(flatSvg)).resize(1024, 1024).png().toFile(path.join(outDir, 'icon.png'));
  await sharp(Buffer.from(fgSvg)).resize(1024, 1024).png().toFile(path.join(outDir, 'adaptive-icon.png'));
  await sharp(Buffer.from(splashSvg)).resize(1024, 1024).png().toFile(path.join(outDir, 'splash-icon.png'));
  await sharp(Buffer.from(flatSvg)).resize(128, 128).png().toFile(path.join(outDir, 'favicon.png'));
  console.log('Icons written to', outDir);
}

main();
