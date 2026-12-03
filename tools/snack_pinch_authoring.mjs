import { lobbyCardTitles } from './lobby_card_style.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { SceneAuthor, compressUuid, copySubtree, ref, rgba, vec } from './feed_scene_authoring.mjs';
import { appendSceneGlobals, fitFeedResultOverlay } from './feed_result_layout.mjs';

export const SCENE = 'SnackPinchFeedGameScene';
export function uuid(name) {
  const hex = crypto.createHash('sha256').update('GemGame/snackPinch/' + name).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
export const SCENE_UUID = uuid(SCENE);

const art = filename => uuid(filename) + '@f9941';
const readScene = name => JSON.parse(fs.readFileSync('assets/gamescene/' + name + '.scene', 'utf8'));
const frame = path => JSON.parse(fs.readFileSync('assets/res/' + path + '.meta', 'utf8')).uuid + '@f9941';
const component = (objects, node, type) => objects[node]._components.find(r => objects[r.__id__].__type__ === type);
const child = (objects, node, name) => objects[node]._children.find(r => objects[r.__id__]._name === name).__id__;

export const snacks = [
  ['bun', '菠萝包'],
  ['burger', '汉堡'],
  ['choco', '生巧砖'],
  ['mochi', '烤年糕'],
  ['shroom', '白巧菇'],
];

export const pinchAudio = {
  sounds: ['crisp', 'squish', 'snap', 'mochi-press', 'shroom-press'],
  alternatePressSounds: snacks.map(([id]) => id + '-press-b'),
  crumbleSounds: snacks.map(([id]) => id + '-crumble'),
};

export function buildSnackPinchScene() {
  const duck = readScene('DuckGrabFeedGameScene');
  const author = new SceneAuthor([], 'snackPinch');
  const objects = author.objects;
  author.add({ ...structuredClone(duck[0]), _name: SCENE });
  author.add({ ...structuredClone(duck[1]), _name: SCENE, _id: SCENE_UUID, _children: [], _components: [], _globals: null });
  const screen = { w: 750, h: 1624 };
  const canvas = author.node('Canvas', 1, { ...screen, x: 375, y: 812 });
  author.widget(canvas, 45);
  const camera = copySubtree(duck, author, canvas, 'Camera');
  author.component(canvas, 'cc.Canvas', { _cameraComponent: component(objects, camera, 'cc.Camera'), _alignCanvasWithScreen: true });
  author.component(canvas, 'cc.AudioSource', { _clip: null, _loop: false, _playOnAwake: false, _volume: 1 });

  const white = frame('foodDeliveryFeed/white.png');
  const rounded = frame('newMain/card_round.png');
  const ink = rgba(49, 50, 82), brick = rgba(190, 75, 48), cream = rgba(255, 245, 222);
  const paper = rgba(255, 250, 238), edge = rgba(220, 194, 158), gold = rgba(246, 185, 107);
  const plate = (name, parent, color, options) => {
    const node = author.sprite(name, parent, rounded, { ...options, color });
    objects[component(objects, node, 'cc.Sprite').__id__]._type = 1;
    return node;
  };
  const print = (name, parent, text, options) => author.label(name, parent, text, { color: ink, outline: false, ...options });

  const counter = author.sprite('CreamCounter', canvas, white, { ...screen, color: cream });
  author.widget(counter, 45);
  const awning = author.node('ShopAwning', counter, { w: 750, h: 62, y: 781 });
  author.widget(awning, 17, { _top: 0 });
  for (let i = 0; i < 10; i++) {
    const color = i % 2 === 0 ? brick : rgba(244, 202, 148);
    const x = (i - 4.5) * 75;
    plate('Valance' + (i + 1), awning, color, { x, w: 75, h: 61 });
    author.sprite('Cloth' + (i + 1), awning, white, { x, y: 15, w: 75, h: 32, color });
  }
  author.sprite('AwningRail', awning, white, { y: 27, w: 750, h: 8, color: ink });

  // A full-width sheet of baking paper leaves room for the food and loose crumbs.
  const displaySize = { w: 750, h: 548, y: 122 };
  const displayAnchor = { _verticalCenter: .075, _isAbsVerticalCenter: false };
  const display = author.node('CounterDisplay', canvas, displaySize);
  author.widget(display, 18, displayAnchor);
  author.sprite('BakingPaper', display, white, { w: 750, h: 548, color: paper });
  author.sprite('PaperTop', display, white, { y: 273, w: 750, h: 2, color: edge });
  author.sprite('PaperBottom', display, white, { y: -273, w: 750, h: 2, color: edge });
  const playfieldNode = author.node('Playfield', display, { w: 690, h: 510 });
  const playfield = author.component(playfieldNode, compressUuid(uuid('snackPinchPlayfield.ts')), {
    silhouettes: { __uuid__: uuid('shapes.json'), __expectedType__: 'cc.JsonAsset' },
  });

  const hud = author.node('HUD', canvas, screen);
  author.widget(hud, 45);
  const shop = plate('ShopSign', hud, ink, { y: 670, w: 408, h: 84 });
  author.widget(shop, 17, { _top: 100 });
  print('ShopName', shop, '点心捏捏铺', { w: 340, h: 67, size: 49, color: paper });
  for (const x of [-175, 175]) {
    plate(x < 0 ? 'LeftStud' : 'RightStud', shop, gold, { x, w: 10, h: 10 });
  }
  const back = copySubtree(duck, author, hud, 'BackButton');

  const displayLabels = author.node('CounterLabels', hud, displaySize);
  author.widget(displayLabels, 18, displayAnchor);
  const snackHeader = author.node('SnackHeader', displayLabels, { y: 318, w: 670, h: 60 });
  const title = print('SnackTitle', snackHeader, '奶油菠萝包', { x: -330, w: 448, h: 60, size: 42, ax: 0, align: 0 });
  const hint = print('TouchHint', displayLabels, '轻捏或划过点心', { y: -308, w: 415, h: 44, size: 28, color: brick });

  const rack = author.node('SnackShelf', hud, { y: -422, w: 680, h: 168 });
  author.widget(rack, 18, { _verticalCenter: -.26, _isAbsVerticalCenter: false });
  const collection = print('CollectionCount', rack, '已捏完 0/5', { y: 90, w: 288, h: 37, size: 27 });
  author.sprite('ShelfLedge', rack, white, { y: -67, w: 676, h: 4, color: edge });
  const choiceButtons = [], selectionMarks = [], doneMarks = [];
  for (const [index, [id, name]] of snacks.entries()) {
    const card = author.node('Choice' + (index + 1), rack, { x: 132 * (index - 2), w: 120, h: 126 });
    plate('CardPaper', card, paper, { w: 116, h: 121 });
    const selected = plate('SelectionMark', card, rgba(255, 214, 147), { w: 116, h: 121, active: index === 0 });
    // The controller fits the frame's original aspect ratio inside this 86 × 70 slot.
    author.sprite('Thumbnail', card, art(id + '.png'), { y: 15, w: 86, h: 70 });
    print('SnackName', card, name, { y: -38, w: 110, h: 32, size: 23 });
    const done = plate('DoneMark', card, ink, { x: 47, y: 47, w: 34, h: 34, active: false });
    print('Check', done, '✓', { w: 30, h: 30, size: 23, color: paper });
    choiceButtons.push(ref(author.button(card)));
    selectionMarks.push(ref(selected));
    doneMarks.push(ref(done));
  }
  const finish = plate('FinishButton', hud, brick, { y: -688, w: 234, h: 82, active: false });
  author.widget(finish, 20, { _bottom: 83 });
  print('FinishCaption', finish, '完成', { w: 180, h: 60, size: 37, color: paper });
  const finishButton = author.button(finish);

  const result = copySubtree(duck, author, canvas, 'ResultOverlay');
  const panel = child(objects, result, 'ResultPanel');
  const label = (parent, name) => component(objects, child(objects, parent, name), 'cc.Label');
  objects[label(panel, 'Kicker').__id__]._string = '点心捏捏铺';
  objects[label(panel, 'ResultTitle').__id__]._string = '挑战成功';
  objects[label(panel, 'ResultDetail').__id__]._string = '五款点心都捏好了！';
  objects[label(child(objects, panel, 'ReplayButton'), 'Caption').__id__]._string = '再捏一次';
  const pause = copySubtree(duck, author, canvas, 'ExitConfirmation');
  const button = (parent, name) => component(objects, child(objects, parent, name), 'cc.Button');
  const spriteFrame = filename => ({ __uuid__: art(filename), __expectedType__: 'cc.SpriteFrame' });
  author.component(canvas, compressUuid(uuid('snackPinchFeedGameScene.ts')), {
    playfield: ref(playfield), hud: ref(hud), hintNode: ref(hint.node),
    outerFrames: snacks.map(([id]) => spriteFrame(id + '.png')),
    innerFrames: snacks.map(([id]) => spriteFrame(id + '-open.png')),
    ...Object.fromEntries(Object.entries(pinchAudio).map(([key, names]) => [
      key, names.map(name => ({ __uuid__: uuid(name + '.mp3'), __expectedType__: 'cc.AudioClip' })),
    ])),
    titleLabel: ref(title.component), collectionLabel: ref(collection.component),
    choiceButtons, selectionMarks, doneMarks, finishButton: ref(finishButton), backButton: component(objects, back, 'cc.Button'),
    resultOverlay: ref(result), resultTitle: label(panel, 'ResultTitle'), resultDetail: label(panel, 'ResultDetail'),
    replayButton: button(panel, 'ReplayButton'), homeButton: button(panel, 'HomeButton'),
    exitOverlay: ref(pause), continueButton: button(pause, 'ContinueButton'), exitButton: button(pause, 'ExitButton'),
  });
  objects[1]._globals = ref(appendSceneGlobals(duck, objects));
  fitFeedResultOverlay(objects, SCENE);
  return objects;
}

export function appendSnackPinchCard(objects) {
  const controller = objects.find(o => o.gameList && o.puzzleButton);
  const content = objects[objects[controller.puzzleButton.__id__].node.__id__]._parent.__id__;
  const children = objects[content]._children;
  const existing = children.find(r => objects[r.__id__]._name === 'SnackPinchCard');
  if (existing) {
    controller.snackPinchButton = component(objects, existing.__id__, 'cc.Button');
    return;
  }
  const author = new SceneAuthor(objects, 'snackPinchLobby');
  const index = children.length;
  const card = copySubtree(objects, author, content, 'TruckStackCard');
  objects[card]._name = 'SnackPinchCard';
  objects[card]._lpos = vec(index % 2 ? 139 : -139, -152 - Math.floor(index / 2) * 294);
  const artwork = child(objects, child(objects, card, 'ArtworkMask'), 'Artwork');
  objects[component(objects, artwork, 'cc.Sprite').__id__]._spriteFrame = { __uuid__: art('preview.jpg'), __expectedType__: 'cc.SpriteFrame' };
  const title = child(objects, child(objects, card, 'TitlePlaque'), 'GameName');
  objects[component(objects, title, 'cc.Label').__id__]._string = lobbyCardTitles.SnackPinchCard;
  controller.snackPinchButton = component(objects, card, 'cc.Button');
  objects[component(objects, content, 'cc.UITransform').__id__]._contentSize.height = 18 + Math.ceil(children.length / 2) * 294 - 26 + 14;
}
