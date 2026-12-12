import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENE, SCENE_UUID, buildFruitDartScene } from './fruit_dart_authoring.mjs';

const flag = process.argv.indexOf('--output-dir');
const directory = flag < 0
  ? fileURLToPath(new URL('../assets/gamescene/', import.meta.url))
  : path.resolve(process.argv[flag + 1]);
fs.mkdirSync(directory, { recursive: true });
const file = path.join(directory, SCENE + '.scene');
const write = (target, data) => fs.writeFileSync(target, JSON.stringify(data, null, 2) + '\n');
write(file, buildFruitDartScene());
write(file + '.meta', {
  ver: '1.1.50', importer: 'scene', imported: true, uuid: SCENE_UUID, files: ['.json'], subMetas: {}, userData: {},
});
console.log('Authored', SCENE, SCENE_UUID);
