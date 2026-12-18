// Original vector artwork, rasterized at the sizes used by the scene.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { uuid } from './marble_bottle_authoring.mjs';

const require = createRequire(import.meta.url);
let sharp;
try {
  sharp = require('sharp');
} catch {
  sharp = require(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/sharp'));
}
const dir = fileURLToPath(new URL('../assets/res/marbleBottleFeed/', import.meta.url));
const template = fs.readFileSync(path.join(dir, '../foodDeliveryFeed/white.png.meta'), 'utf8');
const writeMeta = (name, meta) => fs.writeFileSync(path.join(dir, name + '.meta'), JSON.stringify(meta, null, 2) + '\n');
const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"
  viewBox="0 0 ${w} ${h}" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`);

async function sprite(name, w, h, body) {
  const file = name + '.png';
  await sharp(svg(w, h, body)).png({ compressionLevel: 9 }).toFile(path.join(dir, file));
  const meta = JSON.parse(template.replaceAll(JSON.parse(template).uuid, uuid(file)));
  for (const sub of Object.values(meta.subMetas)) sub.displayName = name;
  const data = meta.subMetas.f9941.userData;
  Object.assign(data, { width: w, height: h, rawWidth: w, rawHeight: h });
  const x = w / 2, y = h / 2;
  Object.assign(data.vertices, {
    rawPosition: [-x, -y, 0, x, -y, 0, -x, y, 0, x, y, 0],
    uv: [0, h, w, h, 0, 0, w, 0], minPos: [-x, -y, 0], maxPos: [x, y, 0],
  });
  writeMeta(file, meta);
}

const bottle = `
  <defs>
    <linearGradient id="glass">
      <stop stop-color="#8aefeb"/><stop offset=".24" stop-color="#74e9e6"/>
      <stop offset=".79" stop-color="#70e8e5"/><stop offset="1" stop-color="#54d9db"/>
    </linearGradient>
  </defs>
  <path fill="#391907" d="M25 333V271C25 229 2 231 2 190V44C2 19 15 2 36 2H64C85 2 98 19 98 44V190C98 231 75 229 75 271V333Z"/>
  <path fill="#00a9a6" d="M33 331V270C33 226 11 231 11 190V44Q11 11 36 11H64Q89 11 89 44V190C89 231 67 226 67 270V331Z"/>
  <path fill="url(#glass)" d="M39 325V270C39 225 16 227 16 190V44Q16 18 37 18H63Q84 18 84 44V190C84 227 61 225 61 270V325Z"/>
  <path d="M24 46V168" stroke="#fff" stroke-width="10"/>
  <path d="M82 42Q83 63 82 82M82 177V193Q82 206 76 216" stroke="#a9fffa" stroke-width="2.6" fill="none"/>
  <path d="M39 274V313" stroke="#b1fdfa" stroke-width="2.6"/>
  <ellipse cx="50" cy="332" rx="25" ry="15" fill="#351605"/>
  <ellipse cx="50" cy="332" rx="21.5" ry="11.6" fill="#b624ed"/>
  <ellipse cx="50" cy="332" rx="17" ry="7.5" fill="#17203f"/>
  <path d="M34 330Q42 322 63 327" fill="none" stroke="#ea89ff" stroke-width="1.5"/>`;

// The rim shares the bottle's coordinates. Only the front half is above the moving marbles.
const lip = `<g transform="translate(-24 -329)">
  <path fill="#351605" d="M25 332A25 15 0 0 0 75 332L67 332A17 7.5 0 0 1 33 332Z"/>
  <path fill="#9e16e8" d="M28.5 332A21.5 11.6 0 0 0 71.5 332L67 332A17 7.5 0 0 1 33 332Z"/>
  <path d="M34 335Q43 342 60 338" fill="none" stroke="#d586ff" stroke-width="1.5"/>
</g>`;

const limb = `
  <path fill="#b0612a" stroke="#321809" stroke-width="3"
    d="M134 7C94 3 53 17 30 54C19 71 21 96 11 97Q6 97 11 87L6 85C-1 95 3 105 13 105C33 105 24 81 45 63C69 32 95 24 134 25Z"/>
  <path fill="#e5a957" d="M10 101C25 102 22 79 39 60L34 57C20 76 24 100 10 101Z"/>
  <path fill="none" stroke="#67300c" stroke-width="2.4" d="M17 101C26 94 25 73 42 60"/>
  <path fill="none" stroke="#ffdc90" stroke-width="1.6" d="M5 93Q3 99 10 102M28 71L33 61"/>
  <path fill="url(#wood)" stroke="#472008" stroke-width="2.2"
    d="M134 6Q63 1 28 54L43 65Q72 22 134 25Z"/>
  <path d="M34 55Q64 11 122 11" fill="none" stroke="#ffdf93" stroke-width="3"/>
  <path d="M45 59Q75 20 119 22" fill="none" stroke="#91491f" stroke-width="1.8"/>
  <path d="M30 52L44 62L41 66L27 56Z" fill="#87401e"/>
  <path d="M28 54L41 63" fill="none" stroke="#edb86c" stroke-width="2"/>
  <path d="M8 87L14 90M7 90L12 93" stroke="#371905" stroke-width="2.5"/>`;
const bow = `
  <defs>
    <linearGradient id="wood" x2=".35" y2="1">
      <stop stop-color="#8f4221"/><stop offset=".17" stop-color="#cd8144"/>
      <stop offset=".34" stop-color="#efb760"/><stop offset=".72" stop-color="#db9245"/>
      <stop offset="1" stop-color="#a15021"/>
    </linearGradient>
  </defs>
  ${limb}<g transform="translate(268 0) scale(-1 1)">${limb}</g>
  <rect x="118" y="4" width="32" height="24" rx="1" stroke="#321706" stroke-width="2.5" fill="#562810"/>
  ${[119,125,131,137,143].map(x => `<path d="M${x} 25l6 -18" stroke="#2f170b" stroke-width="3"/>
    <path d="M${x} 24l6 -18" stroke="#b16c35" stroke-width="1.4"/>`).join('')}`;

const arrow = `
  <path d="M15 18H23V158Q23 164 19 164Q15 164 15 158Z" stroke="#361805" stroke-width="2.3" fill="#d6953c"/>
  <path d="M17.5 21V144" stroke="#ffda82" stroke-width="2"/>
  <path d="M19 1.5L35 27L19 21L3 27Z" fill="#d3e7ef" stroke="#2b1609" stroke-width="2.3"/>
  <path d="M19 5V19L31.5 24Z" fill="#9ebccd"/>
  <path d="M17 9L9 22L17 18Z" fill="#f4ffff"/>
  <path d="M19 131L36 144V166L19 156L2 166V144Z" fill="#05a8df" stroke="#311905" stroke-width="2.4"/>
  <path d="M20 133L34.6 144.7V164L20 155Z" fill="#057bb9"/>
  <path d="M5 146L16 137" stroke="#8de7ff" stroke-width="2"/>
  <path d="M19 132V156" stroke="#183049" stroke-width="2"/>`;

const palette = {
  marble: ['#0b1760', '#2043f7', '#0828a9', '#5edcff'],
  'marble-pink': ['#681433', '#ff367d', '#bc0a43', '#ffacc6'],
  'marble-amber': ['#713208', '#ffb308', '#e65d00', '#fff58a'],
  'marble-violet': ['#36106d', '#aa3bf5', '#5307aa', '#db99ff'],
  'marble-cyan': ['#064154', '#00d0d8', '#008a9c', '#91ffff'],
  'marble-red': ['#650919', '#ff372c', '#c40018', '#ff9d7d'],
};
function marble(name) {
  const [edge, mid, base, glow] = palette[name];
  return `<defs><radialGradient id="${name}" cx=".37" cy=".25" r=".76">
      <stop stop-color="${mid}"/><stop offset=".64" stop-color="${base}"/><stop offset="1" stop-color="${edge}"/>
    </radialGradient></defs>
    <circle cx="13" cy="13" r="11.65" stroke="${edge}" stroke-width="1.5" fill="url(#${name})"/>
    <path fill="${glow}" d="M5 15C10 16 17 12 22 9Q24 18 16 22Q8 22 5 15Z"/>
    <path fill="${mid}" d="M4 15Q12 23 20 18Q12 28 4 15Z"/>
    <ellipse transform="translate(9 7.6) rotate(-31)" rx="4.3" ry="2.3" fill="#fff" opacity=".94"/>
    <circle cx="4.8" cy="11.1" r=".93" fill="#fff"/>`;
}

await sprite('bottle', 100, 350, bottle);
await sprite('lip', 52, 20, lip);
await sprite('bow', 268, 108, bow);
await sprite('arrow', 38, 168, arrow);
for (const name of Object.keys(palette)) await sprite(name, 26, 26, marble(name));

// Fit both the bottle and the bow in the horizontal lobby card without changing its UUID.
const at = (x, y, scale, content) => `<g transform="translate(${x} ${y}) scale(${scale})">${content}</g>`;
const bead = (x, y, name, size) => at(x - size / 2, y - size / 2, size / 26, marble(name));
const preview = svg(436, 354, `
  <defs>
    <radialGradient id="sand" r=".77">
      <stop stop-color="#fff3d0"/><stop offset="1" stop-color="#dec48c"/>
    </radialGradient>
  </defs>
  <rect width="436" height="354" fill="url(#sand)"/>
  <g fill="#fff9dd" opacity=".29" transform="translate(218 174)">
    ${Array.from({ length: 18 }, (_, i) => `<path transform="rotate(${20 * i})" d="M0 26L-26 300H8Z"/>`).join('')}
  </g>
  <g transform="translate(218 174) rotate(26)">
    ${at(-22, -180, .44, bottle + at(24, 329, 1, lip) +
      bead(37, 31, 'marble-red', 24) + bead(61, 31, 'marble-amber', 24) + bead(49, 52, 'marble', 24))}
    ${at(-101.84, 66, .76, bow)}
    <path fill="none" stroke="#452f19" stroke-width="3" d="M-92.72 132.88L0 142L92.72 132.88"/>
    ${at(-14.44, 19.64, .76, arrow)}
  </g>
  ${['marble-violet', 'marble-cyan', 'marble-pink', 'marble-amber', 'marble'].map((name, i) =>
    bead(42 + i * 88, 174, name, i === 2 ? 43 : 36)).join('')}
  <path fill="#fffcf1" d="M252 138L255 150L265 153L255 156L252 168L249 156L239 153L249 150Z"/>
  <path fill="#fff" d="M184 180L186 188L193 190L186 192L184 200L182 192L175 190L182 188Z"/>
`);
await sharp(preview).removeAlpha().jpeg({ quality: 89, mozjpeg: true }).toFile(path.join(dir, 'preview.jpg'));

// A short plucked string with a soft rush of air. The existing hit effect plays on contact.
function releaseSound() {
  const rate = 22050, samples = Math.round(.155 * rate);
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  let seed = 412, wind = 0;
  for (let i = 0; i < samples; i++) {
    const t = i / rate;
    seed = seed * 16807 % 2147483647;
    wind = .62 * wind + .38 * (seed / 2147483647 * 2 - 1);
    const phase = Math.PI * 2 * (184 * t + 2.2 * (1 - Math.exp(-80 * t)));
    const string = .45 * Math.sin(phase) + .18 * Math.sin(2.01 * phase) + .1 * Math.sin(4.07 * phase);
    const sound = string * Math.exp(-t * 30) + wind * (.22 * Math.exp(-t * 110) + .27 * Math.exp(-1200 * (t - .04) ** 2));
    const envelope = Math.min(1, i / 25, (samples - i) / 200);
    wav.writeInt16LE(Math.round(sound * envelope * 32767), 44 + i * 2);
  }
  return wav;
}
fs.writeFileSync(path.join(dir, 'release.wav'), releaseSound());
writeMeta('release.wav', {
  ver: '1.0.0', importer: 'audio-clip', imported: true, uuid: uuid('release.wav'),
  files: ['.json', '.wav'], subMetas: {}, userData: { downloadMode: 0 },
});
