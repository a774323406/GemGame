import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FRUIT_DART_STAGES, FRUIT_DART_WOOD } from '../assets/scripts/fruitDartRules.ts';

const require = createRequire(import.meta.url);
let sharp;
try {
  sharp = require('sharp');
} catch {
  sharp = require(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/sharp'));
}

const resources = fileURLToPath(new URL('../assets/res/', import.meta.url));
const output = path.join(resources, 'fruitDartFeed');
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const mix = (a, b, t) => a + (b - a) * t;
const tau = Math.PI * 2;
const transparent = { r: 0, g: 0, b: 0, alpha: 0 };

function sky(width, height) {
  // Edge details share the same proportions in the portrait scene and the landscape lobby slot.
  const scale = width / 375;
  const h = height / scale;
  const cloud = (x, y, size, opacity) =>
    `<use href="#cloud" xlink:href="#cloud" transform="translate(${x} ${y}) scale(${size})" opacity="${opacity}"/>`;
  const bubbles = [
    [6, .687, 10.7, .18], [31, .673, 4.2, .13], [370, .43, 6.2, .14],
    [343, .746, 3, .13], [365, .724, 1.9, .12], [160, .63, 2.8, .07],
    [299, .526, 3.5, .09], [198, .684, 1.6, .07], [250, .67, 2.1, .065],
    [48, .575, 2.4, .06], [84, .556, 1.2, .08], [326, .625, 1.7, .075],
  ].map(([x, y, r, opacity]) => `<circle cx="${x}" cy="${y * h}" r="${r}" opacity="${opacity}"/>`).join('');
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
      width="${width}" height="${height}" viewBox="0 0 375 ${h}">
    <defs>
      <linearGradient id="sky" x2="0" y2="1" gradientUnits="objectBoundingBox">
        <stop stop-color="#0966cf"/><stop offset=".2" stop-color="#1188de"/>
        <stop offset=".46" stop-color="#20b5ec"/><stop offset=".69" stop-color="#20ceec"/>
        <stop offset="1" stop-color="#04dcdb"/>
      </linearGradient>
      <radialGradient id="light" cx=".49" cy=".53" r=".68">
        <stop stop-color="#50e3fa" stop-opacity=".15"/><stop offset="1" stop-color="#50e3fa" stop-opacity="0"/>
      </radialGradient>
      <path id="cloud" d="M0 30 Q-2 19 9 17 Q11 8 22 10 Q27 -3 40 1 Q52 2 55 15 Q66 12 72 23 Q79 22 83 30 Z"/>
      <path id="sprig" d="M-12 104 Q4 63 57 20 Q35 42 20 62 Q20 49 32 31 Q17 36 13 57
        Q12 39 17 27 Q3 43 6 66 Q-4 49 -2 41 Q-11 62 -4 78 Z
        M11 66 Q28 51 49 49 Q38 61 20 67 Q36 65 49 73 Q29 75 13 70 Z"/>
    </defs>
    <rect width="375" height="${h}" fill="url(#sky)"/><rect width="375" height="${h}" fill="url(#light)"/>
    <g fill="#075ba4" opacity=".11">
      <use xlink:href="#sprig" transform="translate(-12 ${h * .123}) rotate(13) scale(1.05)"/>
      <use xlink:href="#sprig" transform="translate(390 ${h * .151}) scale(-.69 .69)"/>
    </g>
    <g fill="#d6ffff">
      ${cloud(-32, h * .894, .72, .13)} ${cloud(352, h * .716, .79, .14)}
      ${cloud(334, h * .045, .49, .035)} ${bubbles}
    </g>
  </svg>`);
}

function dart() {
  // Facets meet at one ridge. The hole in the steel pommel stays transparent.
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="196" viewBox="0 0 48 196">
    <defs>
      <linearGradient id="steel" x1="0" y1=".8" x2=".95" y2=".18">
        <stop stop-color="#21181e"/><stop offset=".38" stop-color="#554348"/>
        <stop offset=".69" stop-color="#3b2f35"/><stop offset="1" stop-color="#18171b"/>
      </linearGradient>
      <linearGradient id="dark" x1=".2" y1="0" x2=".72" y2="1">
        <stop stop-color="#30272c"/><stop offset=".62" stop-color="#0e0d11"/><stop offset="1" stop-color="#382b30"/>
      </linearGradient>
      <linearGradient id="heel" x1="0" y1="0" x2=".8" y2="1">
        <stop stop-color="#554146"/><stop offset=".47" stop-color="#32272d"/><stop offset="1" stop-color="#151218"/>
      </linearGradient>
      <linearGradient id="band">
        <stop stop-color="#100f13"/><stop offset=".22" stop-color="#30262c"/><stop offset=".46" stop-color="#62494b"/>
        <stop offset=".64" stop-color="#35272b"/><stop offset=".86" stop-color="#140f13"/><stop offset="1" stop-color="#46363b"/>
      </linearGradient>
      <linearGradient id="cord">
        <stop stop-color="#562023"/><stop offset=".16" stop-color="#a32b2e"/><stop offset=".46" stop-color="#f66155"/>
        <stop offset=".68" stop-color="#d83b35"/><stop offset="1" stop-color="#752125"/>
      </linearGradient>
      <linearGradient id="loop" x1=".1" y1="0" x2=".84" y2="1">
        <stop stop-color="#19151a"/><stop offset=".30" stop-color="#704349"/><stop offset=".46" stop-color="#3b2a32"/>
        <stop offset=".69" stop-color="#a18882"/><stop offset=".86" stop-color="#3f343d"/><stop offset="1" stop-color="#17171c"/>
      </linearGradient>
      <clipPath id="grip"><path d="M17.1 111 Q24 109 30.7 111 L30.2 160 Q23.6 161.7 17.6 159 Z"/></clipPath>
    </defs>
    <ellipse cx="24.2" cy="178.2" rx="13.4" ry="14.1" fill="none" stroke="#15171c" stroke-width="5.8"/>
    <ellipse cx="24.2" cy="178.2" rx="13.4" ry="14.1" fill="none" stroke="url(#loop)" stroke-width="4.2"/>
    <path fill="none" d="M12.6 175 Q11.9 185.2 19 190" stroke="#b17376" stroke-width="1.3" stroke-linecap="round"/>
    <path fill="none" d="M27.6 191.5 Q34.9 188.8 37 180.7" stroke="#c4aaa0" stroke-width="1.2" stroke-linecap="round"/>
    <path fill="url(#cord)" stroke="#37191c" stroke-width="2" d="M17.1 110 Q24 108 30.7 110 L30.4 161 Q23.5 163 17.4 161 Z"/>
    <g clip-path="url(#grip)">
      <path d="M12 124 L33 115 M12 137 L33 128 M12 150 L33 141 M13 163 L33 154" fill="none" stroke="#5a1d23" stroke-width="4.8"/>
      <path d="M12 122.5 L33 113.5 M12 135.5 L33 126.5 M12 148.5 L33 139.5 M13 161.5 L33 152.5" fill="none" stroke="#ba3536" stroke-width="1.6"/>
      <path d="M18 126 Q23 123.5 27 122 M18.5 139 Q23 136.5 27 135 M18.5 152 Q23 149.5 27 148" fill="none" stroke="#ff8572" stroke-opacity=".7" stroke-width="1.2"/>
    </g>
    <path d="M13.2 159.1 L17 156.8 Q23.7 159.4 30.7 156.7 L34.7 159.8 L33.6 169.8 Q24.2 174 14.1 168.8 Z" fill="url(#band)" stroke="#161319" stroke-width="1.3"/>
    <path d="M15.6 160 Q24.6 162.5 32 159.8" fill="none" stroke="#846269" stroke-opacity=".7"/>
    <path d="M12.2 102.4 L35 102.6 L34.1 114.4 Q23.6 118.8 13.4 114.3 Z" fill="url(#band)" stroke="#141116" stroke-width="1.2"/>
    <path d="M14 113.9 Q24.7 117.2 32.1 114.5" fill="none" stroke="#685255" stroke-opacity=".85"/>
    <path d="M24.7 1.4 L46.1 89.4 L33.5 103.1 L26.5 107 L17.6 106.3 L1.7 90.1 Z" fill="#151216" stroke="#141218" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M24.7 2.4 L24.2 75.7 L2.4 90 Z" fill="url(#steel)"/>
    <path d="M24.7 3 L45.4 89.3 L24.2 75.7 Z" fill="url(#dark)"/>
    <path d="M2.5 90 L24.2 75.6 L33.3 102.6 L26.4 106.1 L18.4 105.4 Z" fill="url(#heel)"/>
    <path d="M24.2 75.6 L45.4 89.3 L33.2 102.7 Z" fill="#251d24"/>
    <path d="M25 10.4 L43.3 83.3 L43 75.8 Z" fill="#c9a5a1" opacity=".83"/>
    <path d="M23.5 10 L3.1 86.7 L5.1 82 Z" fill="#8a7274" opacity=".5"/>
    <path d="M24.4 30.8 L24.8 75.1 L23.8 75.9 Z" fill="#755d61" opacity=".56"/>
  </svg>`);
}

function mirrored(t) {
  return 1 - Math.abs(2 * (t - Math.floor(t)) - 1);
}

async function woodRing(style) {
  const size = style.diameter;
  const outer = size / 2;
  const inner = outer * style.innerRatio;
  const { data, info } = await sharp(path.join(resources, 'produceRangeFeed/plank.png'))
    .removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
  const grainAt = (x, y) => {
    const i = Math.floor(y) * info.width + Math.floor(x);
    const fx = x - Math.floor(x);
    return mix(mix(data[i], data[i + 1], fx), mix(data[i + info.width], data[i + info.width + 1], fx), y - Math.floor(y));
  };
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + .5 - outer;
      const dy = y + .5 - outer;
      const radius = Math.hypot(dx, dy);
      if (radius <= inner || radius >= outer) continue;
      const r = 48 * (radius - inner) / (outer - inner);
      const a = Math.atan2(dy, dx);
      const turn = a / tau;
      // Bend the existing straight board's long fibres along the circumference.
      // Mirrored sampling and integer angular frequencies keep the join seamless.
      const knot = Math.hypot(15 * Math.sin((a - .74) / 2), (r - 20) / 4.1);
      const curl = Math.exp(-.52 * knot * knot) * (r - 20);
      const boardX = 8 + r * 1.85 + 2.4 * Math.sin(2 * a) - 1.7 * curl;
      const boardY = 96 + 238 * mirrored(3 * turn + .21 + .04 * Math.cos(2 * a));
      const grain = grainAt(boardX, boardY) - 181;
      const phase = r + 2.4 * Math.sin(2 * a + r * .079) + .95 * Math.sin(5 * a - r * .1) - .8 * curl;
      const fibres = Math.pow(.5 + .5 * Math.sin(phase * 1.67 + .65 * Math.sin(phase * .39)), 6);
      const pores = .5 + .5 * Math.sin(39 * a + r * .33) * Math.sin(17 * a - r * .5);
      const knotGrain = 19 * Math.exp(-6 * knot * knot) + 9 * Math.exp(-((knot - 1.05) ** 2) / .04);
      const growthBand = Math.pow(.5 + .5 * Math.sin(.44 * phase + 1.3 * Math.sin(3 * a + r * .07)), 4);
      const value = grain * 1.52 - fibres * (6 + 10 * pores) - 10 * growthBand - knotGrain;
      const light = .5 + .5 * (-.34 * Math.cos(a) - .94 * Math.sin(a));
      const shoulder = 44.5 - 9.3 * light + 1.2 * Math.sin(2 * a);
      const side = clamp((r - shoulder + .6) / 1.2, 0, 1);
      const lip = Math.exp(-((r - shoulder + 1.25) ** 2) / 1.4);
      const edge = clamp(Math.max(1.55 - r, r - 46.1), 0, 1);
      const sideLight = 7 * Math.sin(2 * r + 1.4 * Math.sin(3 * a)) + 5 * Math.sin(9 * a + r * .2);
      const innerLip = 12 * Math.exp(-((r - 2.9) ** 2) / 1.8) - 22 * Math.exp(-((r - 1.3) ** 2) / 2);
      const sheen = innerLip + 14 * lip + 10 - 22 * light + 3.5 * Math.cos(3 * a + .4);
      const i = (y * size + x) * 4;
      pixels[i] = clamp(mix(mix(245 + .67 * value + .62 * sheen, 193 + .85 * value + sideLight, side), 103, .74 * edge), 0, 255);
      pixels[i + 1] = clamp(mix(mix(162 + .98 * value + sheen, 87 + .75 * value + sideLight, side), 41, .74 * edge), 0, 255);
      pixels[i + 2] = clamp(mix(mix(80 + .9 * value + .82 * sheen, 28 + .39 * value + .55 * sideLight, side), 19, .74 * edge), 0, 255);
      pixels[i + 3] = Math.round(255 * clamp(Math.min(radius - inner, outer - radius), 0, 1));
    }
  }
  return sharp(pixels, { raw: { width: size, height: size, channels: 4 } })
    .png({ palette: true, colours: 192, dither: .2, compressionLevel: 9 }).toBuffer();
}

async function preview(textures, dartImage) {
  const width = 244;
  const height = 198;
  const cx = 133;
  const cy = 90;
  const rings = FRUIT_DART_STAGES[0].rings;
  const definitions = Object.entries(textures).map(([name, bytes]) =>
    `<image id="${name}" x="-1" y="-1" width="2" height="2" xlink:href="data:image/png;base64,${bytes.toString('base64')}"/>`);
  const wood = rings.map((ring, i) => {
    const pieces = ring.arcs.map((arc, j) => {
      const radius = arc.radius + 2;
      const point = angle => `${radius * Math.cos(angle * tau / 360)},${-radius * Math.sin(angle * tau / 360)}`;
      const id = 'cut' + i + j;
      definitions.push(`<clipPath id="${id}"><path d="M0,0 L${point(arc.start)} A${radius},${radius} 0 ${arc.sweep > 180 ? 1 : 0} 0 ${point(arc.start + arc.sweep)} Z"/></clipPath>`);
      return `<g transform="translate(${arc.x},${-arc.y})"><g clip-path="url(#${id})"><use xlink:href="#${ring.texture}" transform="scale(${arc.radius})"/></g></g>`;
    });
    return `<g transform="rotate(${-ring.initialAngle})">${pieces.join('')}</g>`;
  });
  const woodLayer = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
    width="${width}" height="${height}"><defs>${definitions.join('')}</defs>
    <g transform="translate(${cx},${cy}) scale(.27)">${wood.join('')}</g></svg>`);
  const layers = [{ input: woodLayer, left: 0, top: 0 }];
  const apple = await sharp(path.join(resources, 'knifeClimbFeed/apple.png')).resize({ width: 54 }).png().toBuffer();
  layers.push({ input: apple, left: cx - 27, top: cy - 30 });
  const smallDart = await sharp(dartImage).resize({ height: 96 }).png().toBuffer();
  const thrown = await sharp(smallDart).rotate(26, { background: transparent }).png().toBuffer();
  layers.push({ input: thrown, left: 69, top: 101 });
  return sharp(sky(width, height)).composite(layers).removeAlpha().jpeg({ quality: 91, mozjpeg: true }).toBuffer();
}

function uuid(name) {
  const hex = createHash('sha256').update('GemGame/fruitDart/' + name).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function writeJson(file, value) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

async function save(name, bytes) {
  const file = path.join(output, name);
  const extension = path.extname(name);
  const template = extension === '.png' ? 'grapes.png' : 'preview.jpg';
  const source = fs.readFileSync(path.join(resources, 'produceRangeFeed', template + '.meta'), 'utf8');
  const meta = JSON.parse(source.replaceAll(JSON.parse(source).uuid, uuid(name)));
  for (const sub of Object.values(meta.subMetas)) sub.displayName = path.basename(name, extension);
  const { width, height } = await sharp(bytes).metadata();
  const frame = meta.subMetas.f9941.userData;
  Object.assign(frame, { trimType: 'none', width, height, rawWidth: width, rawHeight: height });
  const x = width / 2, y = height / 2;
  Object.assign(frame.vertices, {
    rawPosition: [-x, -y, 0, x, -y, 0, -x, y, 0, x, y, 0],
    uv: [0, height, width, height, 0, 0, width, 0], minPos: [-x, -y, 0], maxPos: [x, y, 0],
  });
  fs.writeFileSync(file, bytes);
  writeJson(file + '.meta', meta);
}

fs.mkdirSync(output, { recursive: true });
const folder = JSON.parse(fs.readFileSync(path.join(resources, 'produceRangeFeed.meta'), 'utf8'));
writeJson(output + '.meta', { ...folder, uuid: uuid('folder') });
const textures = {};
for (const style of Object.values(FRUIT_DART_WOOD)) {
  textures[style.file] = await woodRing(style);
  await save(style.file, textures[style.file]);
}
const dartImage = await sharp(dart()).png().toBuffer();
await save('sky.jpg', await sharp(sky(375, 812)).removeAlpha().jpeg({ quality: 88, mozjpeg: true }).toBuffer());
await save('dart.png', dartImage);
await save('preview.jpg', await preview(textures, dartImage));
