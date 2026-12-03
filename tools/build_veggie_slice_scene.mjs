import fs from 'node:fs';
import path from 'node:path';
import { appendVeggieSliceCard, buildVeggieSliceScene, SCENE, uuid } from './veggie_slice_authoring.mjs';

const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const flag = process.argv.indexOf('--output-dir');
const dir = flag === -1 ? 'assets/gamescene' : process.argv[flag + 1];
fs.mkdirSync(dir, { recursive: true });
const scene = path.join(dir, SCENE + '.scene');
write(scene, buildVeggieSliceScene());
write(scene + '.meta', { ver: '1.1.50', importer: 'scene', imported: true, uuid: uuid(SCENE), files: ['.json'], subMetas: {}, userData: {} });
for (const file of ['veggieSliceFeedGameScene.ts', 'veggieSliceRules.ts']) {
  write('assets/scripts/' + file + '.meta', { ver: '4.0.24', importer: 'typescript', imported: true, uuid: uuid(file), files: [], subMetas: {}, userData: {} });
}
if (process.argv.includes('--lobby')) {
  const lobby = path.join(dir, 'NewMainScene.scene');
  const objects = JSON.parse(fs.readFileSync(lobby));
  appendVeggieSliceCard(objects);
  write(lobby, objects);
}
