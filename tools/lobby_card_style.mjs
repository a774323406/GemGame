// Upgrade appended lobby cards to the shared card chrome without changing their
// root/Button references or the surrounding editor-authored scene layout.
import fs from 'node:fs';
import { SceneAuthor, copySubtree, ref, rgba, vec } from './feed_scene_authoring.mjs';

export const lobbyCardTitles = {
  PuzzleGameCard: '拼豆手作铺',
  FoodDeliveryCard: '小店送外卖',
  BrickChopCard: '夜市劈砖擂台',
  RopeDuckCard: '双鸭赶大集',
  JellyCrushCard: '果冻解压铺',
  MarbleBottleCard: '街角弹珠摊',
  KnifeClimbCard: '小吃不落地',
  JuggleBallCard: '乒乓颠球摊',
  OrbitPeelCard: '果皮转转削',
  VeggieSliceCard: '薄片小厨',
  SnackPinchCard: '点心捏捏铺',
  SpiceDuelCard: '辣条对决',
  ProduceRangeCard: '果蔬打靶摊',
  IceFishingCard: '冰湖捕鱼',
  FruitDartCard: '飞镖射水果',
  MeadowScopeCard: '山野靶场',
  RhythmHammerCard: '节奏锤子',
};

const frame = file => `${JSON.parse(fs.readFileSync(`${file}.meta`)).uuid}@f9941`;
const titlePlaqueFile = 'assets/res/newMain/card_title_blank.png';
const component = (objects, node, type) => objects[node]._components
  .map(r => objects[r.__id__]).find(v => v.__type__ === type);
const child = (objects, node, name) => objects[node]._children
  .map(r => r.__id__).find(id => objects[id]._name === name);

export function appendPreviewLobbyCard(objects, game, previewFile) {
  const name = game[0].toUpperCase() + game.slice(1) + 'Card';
  const controller = objects.find(o => o.gameList && o.puzzleButton);
  const content = objects[controller.gameList.__id__]._content.__id__;
  const children = objects[content]._children;
  const layout = component(objects, content, 'cc.Layout');
  const rowHeight = layout._cellSize.height + layout._spacingY;
  let card = child(objects, content, name);
  if (card === undefined) {
    const slot = children.length;
    const origin = objects[children[0].__id__]._lpos;
    const author = new SceneAuthor(objects, game + 'Lobby');
    card = copySubtree(objects, author, content, 'PuzzleGameCard');
    objects[card]._name = name;
    // The card keeps its own identity even if the source of its artwork changes.
    objects[card]._id = game + 'Lobby_Card_1';
    objects[card]._lpos = vec(
      origin.x + slot % layout._constraintNum * (layout._cellSize.width + layout._spacingX),
      origin.y - Math.floor(slot / layout._constraintNum) * rowHeight,
    );
  }
  const artwork = child(objects, child(objects, card, 'ArtworkMask'), 'Artwork');
  const title = child(objects, child(objects, card, 'TitlePlaque'), 'GameName');
  const meta = JSON.parse(fs.readFileSync(new URL('../assets/res/' + previewFile + '.meta', import.meta.url), 'utf8'));
  component(objects, artwork, 'cc.Sprite')._spriteFrame = {
    __uuid__: meta.subMetas.f9941.uuid, __expectedType__: 'cc.SpriteFrame',
  };
  component(objects, title, 'cc.Label')._string = lobbyCardTitles[name];
  controller[game + 'Button'] = ref(objects.indexOf(component(objects, card, 'cc.Button')));
  const rows = Math.ceil(children.length / layout._constraintNum);
  component(objects, content, 'cc.UITransform')._contentSize.height =
    layout._paddingTop + rows * rowHeight - layout._spacingY + layout._paddingBottom;
}

function applySharedTitleBar(objects, plaque, a, title) {
  // All cards use the same plaque, with a single editable title label.
  const plaqueSprite = component(objects, plaque, 'cc.Sprite');
  if (plaqueSprite) plaqueSprite._spriteFrame = {
    __uuid__: frame(titlePlaqueFile), __expectedType__: 'cc.SpriteFrame',
  };
  const labelId = objects[plaque]._children
    .map(r => r.__id__)
    .find(id => component(objects, id, 'cc.Label') !== undefined);
  let gameName = labelId;
  if (gameName === undefined) {
    gameName = a.label('GameName', plaque, title || '', {
      w: 230, h: 54, size: 30, color: rgba(255, 255, 255),
      outlineColor: rgba(67, 42, 31), outlineWidth: 3,
    }).node;
  }
  const label = component(objects, gameName, 'cc.Label');
  const transform = component(objects, gameName, 'cc.UITransform');
  if (label) Object.assign(label, {
    _string: title || label._string,
    _actualFontSize: 30,
    _fontSize: 30,
    _lineHeight: 37.5,
    _color: rgba(255, 255, 255),
    _isBold: true,
    _enableOutline: true,
    _outlineColor: rgba(67, 42, 31),
    _outlineWidth: 3,
  });
  if (transform) transform._contentSize = { __type__: 'cc.Size', width: 230, height: 54 };
  objects[gameName]._name = 'GameName';
  objects[gameName]._parent = ref(plaque);
  objects[gameName]._lpos = vec(0, 0, 0);
  objects[plaque]._children = [ref(gameName)];
}

export function standardizeLobbyCard(objects, cardId, title) {
  // Preserve subsequent editor adjustments and make authoring repeatable.
  const existingPlaque = child(objects, cardId, 'TitlePlaque');
  if (existingPlaque !== undefined && child(objects, cardId, 'ArtworkMask') !== undefined) {
    applySharedTitleBar(objects, existingPlaque, new SceneAuthor(objects, `${objects[cardId]._name}Title`), title);
    return;
  }
  const preview = child(objects, cardId, 'Preview');
  const titleNode = child(objects, cardId, 'Title');
  if (preview === undefined || titleNode === undefined) throw new Error(`Incomplete lobby card: ${title}`);
  const a = new SceneAuthor(objects, `${objects[cardId]._name}Style`);
  for (const [oldName, name] of [['Shadow', 'CardShadow'], ['Outline', 'CardOutline'], ['Surface', 'CardSurface']]) {
    const id = child(objects, cardId, oldName);
    if (id !== undefined) objects[id]._name = name;
  }
  a.label('HangingLoop', cardId, '∩', { x: -101, y: 140, w: 40, h: 34, size: 34, color: rgba(40, 34, 31), outline: false });
  a.label('HangingPin', cardId, '●', { x: -112, y: 120, w: 20, h: 20, size: 15, color: rgba(40, 34, 31), outline: false });
  a.sprite('ArtworkOutline', cardId, frame('assets/res/newMain/preview_border.png'), {
    y: 24, w: 210, h: 172, color: rgba(43, 34, 34),
  });
  const mask = a.node('ArtworkMask', cardId, { y: 24, w: 202, h: 164 });
  a.component(mask, 'cc.Mask', { _type: 0, _inverted: false, _segments: 64, _alphaThreshold: 0.1 });
  const plaque = a.sprite('TitlePlaque', cardId, frame(titlePlaqueFile), {
    y: -91, w: 216, h: 46,
  });
  objects[cardId]._children = objects[cardId]._children.filter(r => r.__id__ !== preview && r.__id__ !== titleNode);
  objects[mask]._children.push(ref(preview));
  Object.assign(objects[preview], { _name: 'Artwork', _parent: ref(mask), _lpos: vec(0, 0, 0) });
  Object.assign(component(objects, preview, 'cc.UITransform')._contentSize, { width: 202, height: 164 });
  // The shared frame supplies the border; the thumbnail background is flat.
  Object.assign(component(objects, preview, 'cc.Sprite'), {
    _spriteFrame: { __uuid__: frame('assets/res/foodDeliveryFeed/white.png'), __expectedType__: 'cc.SpriteFrame' },
    _type: 0,
  });
  objects[plaque]._children.push(ref(titleNode));
  Object.assign(objects[titleNode], { _name: 'GameName', _parent: ref(plaque), _lpos: vec(0, 0, 0) });
  Object.assign(component(objects, titleNode, 'cc.UITransform')._contentSize, { width: 204, height: 42 });
  Object.assign(component(objects, titleNode, 'cc.Label'), {
    _string: title, _fontSize: 31, _actualFontSize: 31, _lineHeight: 38.75,
    _color: rgba(255, 251, 241), _isBold: true, _enableOutline: true,
    _outlineColor: rgba(105, 55, 28), _outlineWidth: 4,
  });
  applySharedTitleBar(objects, plaque, a, title);
}

export function standardizeAllLobbyCards(objects) {
  for (const [name, title] of Object.entries(lobbyCardTitles)) {
    const cardId = objects.findIndex(item => item?.__type__ === 'cc.Node' && item._name === name);
    if (cardId >= 0) standardizeLobbyCard(objects, cardId, title);
  }
}
