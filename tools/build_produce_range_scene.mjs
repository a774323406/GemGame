import fs from 'node:fs';
import path from 'node:path';
import { buildProduceRangeScene, SCENE, uuid } from './produce_range_authoring.mjs';
import { appendProduceRangeCard } from './produce_range_lobby.mjs';

const flag = process.argv.indexOf('--output-dir');
const dir = flag < 0 ? 'assets/gamescene' : process.argv[flag + 1];
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
fs.mkdirSync(dir, { recursive: true });
const scene = path.join(dir, SCENE + '.scene');
write(scene, buildProduceRangeScene());
write(scene + '.meta', { ver: '1.1.50', importer: 'scene', imported: true, uuid: uuid(SCENE), files: ['.json'], subMetas: {}, userData: {} });
for (const file of ['produceRangeFeedGameScene.ts', 'produceRangeRules.ts']) {
  write('assets/scripts/' + file + '.meta', { ver: '4.0.24', importer: 'typescript', imported: true, uuid: uuid(file), files: [], subMetas: {}, userData: {} });
}
if (process.argv.includes('--lobby')) {
  const lobby = path.join(dir, 'NewMainScene.scene');
  const objects = JSON.parse(fs.readFileSync(lobby, 'utf8'));
  appendProduceRangeCard(objects);
  write(lobby, objects);
}
