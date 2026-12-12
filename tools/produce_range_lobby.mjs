import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { SceneAuthor, copySubtree, vec } from './feed_scene_authoring.mjs';
import { lobbyCardTitles } from './lobby_card_style.mjs';

const previewMeta = new URL('../assets/res/produceRangeFeed/preview.jpg.meta', import.meta.url);
const lobbyScene = new URL('../assets/gamescene/NewMainScene.scene', import.meta.url);

function child(objects, parent, name) {
  return objects[parent]._children.find(link => objects[link.__id__]._name === name)?.__id__;
}

function component(objects, node, type) {
  return objects[node]._components.find(link => objects[link.__id__].__type__ === type);
}

export function appendProduceRangeCard(objects) {
  const previewFrame = JSON.parse(fs.readFileSync(previewMeta, 'utf8')).subMetas.f9941.uuid;
  const controller = objects.find(item => item.gameList && item.puzzleButton);
  const content = objects[controller.gameList.__id__]._content.__id__;
  const children = objects[content]._children;
  const layout = objects[component(objects, content, 'cc.Layout').__id__];
  const rowHeight = layout._cellSize.height + layout._spacingY;

  let card = child(objects, content, 'ProduceRangeCard');
  if (card === undefined) {
    const index = children.length;
    const origin = objects[children[0].__id__]._lpos;
    const author = new SceneAuthor(objects, 'produceRangeLobby');
    card = copySubtree(objects, author, content, 'TruckStackCard');
    objects[card]._name = 'ProduceRangeCard';
    objects[card]._lpos = vec(
      origin.x + (index % layout._constraintNum) * (layout._cellSize.width + layout._spacingX),
      origin.y - Math.floor(index / layout._constraintNum) * rowHeight,
    );
  }

  const artwork = child(objects, child(objects, card, 'ArtworkMask'), 'Artwork');
  const title = child(objects, child(objects, card, 'TitlePlaque'), 'GameName');
  objects[component(objects, artwork, 'cc.Sprite').__id__]._spriteFrame = {
    __uuid__: previewFrame, __expectedType__: 'cc.SpriteFrame',
  };
  objects[component(objects, title, 'cc.Label').__id__]._string = lobbyCardTitles.ProduceRangeCard;
  controller.produceRangeButton = component(objects, card, 'cc.Button');

  const rowCount = Math.ceil(children.length / layout._constraintNum);
  const contentTransform = objects[component(objects, content, 'cc.UITransform').__id__];
  contentTransform._contentSize.height = layout._paddingTop + rowCount * rowHeight - layout._spacingY + layout._paddingBottom;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const original = fs.readFileSync(lobbyScene, 'utf8');
  const objects = JSON.parse(original);
  appendProduceRangeCard(objects);
  const updated = JSON.stringify(objects, null, 2) + '\n';
  if (original !== updated) fs.writeFileSync(lobbyScene, updated);
}
