import fs from 'node:fs';
import path from 'node:path';
import { buildSpiceDuelScene, SCENE, SCENE_UUID } from './spice_duel_authoring.mjs';

const flag = process.argv.indexOf('--output-dir');
const dir = flag < 0 ? 'assets/gamescene' : process.argv[flag + 1];
fs.mkdirSync(dir, { recursive: true });
const scene = path.join(dir, SCENE + '.scene');
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
write(scene, buildSpiceDuelScene());
write(scene + '.meta', {
  ver: '1.1.50', importer: 'scene', imported: true, uuid: SCENE_UUID, files: ['.json'], subMetas: {}, userData: {},
});
