import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENE, SCENE_UUID, buildIceFishingScene, uuid } from './ice_fishing_authoring.mjs';

const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const outputFlag = process.argv.indexOf('--output-dir');
const directory = outputFlag < 0
  ? fileURLToPath(new URL('../assets/gamescene/', import.meta.url))
  : path.resolve(process.argv[outputFlag + 1]);
fs.mkdirSync(directory, { recursive: true });
const file = path.join(directory, SCENE + '.scene');
write(file, buildIceFishingScene());
write(file + '.meta', {
  ver: '1.1.50', importer: 'scene', imported: true, uuid: SCENE_UUID, files: ['.json'], subMetas: {}, userData: {},
});
for (const name of ['iceFishingRules.ts', 'iceFishingFeedGameScene.ts']) {
  write(new URL('../assets/scripts/' + name + '.meta', import.meta.url), {
    ver: '4.0.24', importer: 'typescript', imported: true, uuid: uuid(name), files: [], subMetas: {}, userData: {},
  });
}
console.log('Authored', SCENE, SCENE_UUID);
