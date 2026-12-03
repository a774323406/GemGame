import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import os from 'node:os';
import { buildSnackPinchScene, SCENE_UUID, snacks, uuid } from './snack_pinch_authoring.mjs';

const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
if (process.argv.includes('--refresh-shapes')) {
  const require = createRequire(import.meta.url);
  let sharp;
  try { sharp = require('sharp'); }
  catch { sharp = require(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/sharp')); }
  const dir = 'assets/res/snackPinchFeed';
  const shapes = [];
  for (const [id] of snacks) {
    const width = 64, height = 64;
    const data = await sharp(path.join(dir, id + '.png')).ensureAlpha().extractChannel('alpha')
      .resize(width, height, { fit: 'fill' }).raw().toBuffer();
    const rows = Array.from({ length: height }, (_, y) =>
      Array.from(data.subarray(y * width, (y + 1) * width), a => a >= 96 ? '1' : '0').join(''));
    shapes.push({ width, height, rows });
  }
  fs.writeFileSync(path.join(dir, 'shapes.json'), JSON.stringify(shapes) + '\n');
  write(path.join(dir, 'shapes.json.meta'), {
    ver: '2.0.1', importer: 'json', imported: true, uuid: uuid('shapes.json'), files: ['.json'], subMetas: {}, userData: {},
  });
}
const outputFlag = process.argv.indexOf('--output-dir');
const directory = outputFlag < 0 ? 'assets/gamescene' : process.argv[outputFlag + 1];
fs.mkdirSync(directory, { recursive: true });
for (const name of ['snackPinchFeedGameScene.ts', 'snackPinchPlayfield.ts']) {
  write(`assets/scripts/${name}.meta`, {
    ver: '4.0.24', importer: 'typescript', imported: true, uuid: uuid(name), files: [], subMetas: {}, userData: {},
  });
}
const file = path.join(directory, 'SnackPinchFeedGameScene.scene');
write(file, buildSnackPinchScene());
write(file + '.meta', {
  ver: '1.1.50', importer: 'scene', imported: true, uuid: SCENE_UUID, files: ['.json'], subMetas: {}, userData: {},
});
console.log('Authored SnackPinchFeedGameScene', SCENE_UUID);
