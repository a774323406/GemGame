import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { appendPreviewLobbyCard } from './lobby_card_style.mjs';

const lobbyScene = new URL('../assets/gamescene/NewMainScene.scene', import.meta.url);

export function appendProduceRangeCard(objects) {
  appendPreviewLobbyCard(objects, 'produceRange', 'produceRangeFeed/preview.jpg');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const original = fs.readFileSync(lobbyScene, 'utf8');
  const objects = JSON.parse(original);
  appendProduceRangeCard(objects);
  const updated = JSON.stringify(objects, null, 2) + '\n';
  if (original !== updated) fs.writeFileSync(lobbyScene, updated);
}
