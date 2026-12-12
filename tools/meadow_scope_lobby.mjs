import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { appendPreviewLobbyCard } from './lobby_card_style.mjs';

export function appendMeadowScopeCard(objects) {
  appendPreviewLobbyCard(objects, 'meadowScope', 'meadowScopeFeed/preview.jpg');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const file = new URL('../assets/gamescene/NewMainScene.scene', import.meta.url);
  const original = fs.readFileSync(file, 'utf8');
  const objects = JSON.parse(original);
  appendMeadowScopeCard(objects);
  const updated = JSON.stringify(objects, null, 2) + '\n';
  if (updated !== original) fs.writeFileSync(file, updated);
}
