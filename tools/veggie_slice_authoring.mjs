import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { SceneAuthor, compressUuid, copySubtree, ref, rgba, vec } from './feed_scene_authoring.mjs';
import { appendSceneGlobals, fitFeedResultOverlay } from './feed_result_layout.mjs';
import { lobbyCardTitles } from './lobby_card_style.mjs';

export const SCENE = 'VeggieSliceFeedGameScene';
export function uuid(name) {
  const h = createHash('sha256').update('GemGame/veggieSlice/' + name).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const resUuid = file => JSON.parse(fs.readFileSync('assets/res/' + file + '.meta')).uuid;
const frame = file => resUuid(file) + '@f9941';
const veggie = file => frame('veggieSliceFeed/' + file);
const spriteRef = id => ({ __uuid__: id, __expectedType__: 'cc.SpriteFrame' });
const readScene = name => JSON.parse(fs.readFileSync('assets/gamescene/' + name + '.scene'));
const child = (o, parent, name) => o[parent]._children.find(r => o[r.__id__]._name === name).__id__;
const comp = (o, node, type) => o[node]._components.find(r => o[r.__id__].__type__ === type);

export function buildVeggieSliceScene() {
  const duck = readScene('DuckGrabFeedGameScene');
  const author = new SceneAuthor([], 'veggieSlice');
  const o = author.objects;
  author.add({ ...structuredClone(duck[0]), _name: SCENE });
  author.add({ ...structuredClone(duck[1]), _name: SCENE, _id: uuid(SCENE), _children: [], _components: [], _globals: null });
  const screen = { w: 750, h: 1624 };
  const canvas = author.node('Canvas', 1, { ...screen, x: 375, y: 812 });
  author.widget(canvas, 45);
  const camera = copySubtree(duck, author, canvas, 'Camera');
  author.component(canvas, 'cc.Canvas', { _cameraComponent: comp(o, camera, 'cc.Camera'), _alignCanvasWithScreen: true });
  const background = author.sprite('Kitchen', canvas, veggie('kitchen.jpg'), screen);
  author.widget(background, 45);
  const surface = author.node('TapSurface', canvas, screen);
  author.widget(surface, 45);

  // Match the counter surface in the illustration as the Canvas changes height.
  const board = author.node('CuttingSurface', canvas, { w: 750, h: 2, y: -276 });
  author.widget(board, 18, { _verticalCenter: -.17, _isAbsVerticalCenter: false });
  const shadowNode = author.node('ContactShadow', board, { w: 656, h: 20 });
  const shadow = author.component(shadowNode, 'cc.Graphics');
  const slices = author.node('CutSlices', board, { w: 656, h: 146, ay: 0 });
  const food = author.sprite('Vegetable', board, veggie('carrot.png'), { w: 656, h: 146, ay: 0 });
  const foodSprite = comp(o, food, 'cc.Sprite');
  Object.assign(o[foodSprite.__id__], { _type: 3, _fillType: 0, _fillStart: 0, _fillRange: 1 });
  const knife = author.node('KnifeTip', board, { w: 38, h: 208, x: -316, y: 166, ay: 0 });
  author.sprite('Knife', knife, frame('knifeClimbFeed/knife.png'), { w: 212, h: 42, ax: 0, ay: .88, rotation: 90 });
  const audio = author.component(board, 'cc.AudioSource', {
    _clip: { __uuid__: resUuid('veggieSliceFeed/chop.wav'), __expectedType__: 'cc.AudioClip' },
    _volume: 1, _loop: false, _playOnAwake: false,
  });

  const hud = author.node('HUD', canvas, screen);
  author.widget(hud, 45);
  const back = copySubtree(duck, author, hud, 'BackButton');
  const green = rgba(46, 83, 61), cream = rgba(255, 246, 214), ink = rgba(68, 53, 34);
  const header = author.node('Order', hud, { y: 636, w: 420, h: 132 });
  author.widget(header, 17, { _top: 105 });
  const titlePlate = author.sprite('StagePlate', header, frame('newMain/card_round.png'), { w: 393, h: 78, y: 26, color: green });
  o[comp(o, titlePlate, 'cc.Sprite').__id__]._type = 1;
  const label = (name, parent, value, options) => ref(author.label(name, parent, value, { color: ink, outline: false, ...options }).component);
  const stageLabel = label('Stage', titlePlate, '第 1 关 · 胡萝卜', { w: 380, h: 64, size: 40, color: cream });
  label('Target', header, '目标 99 刀', { x: -76, y: -40, w: 184, h: 46, size: 28 });
  const clockLabel = label('Time', header, '60 秒', { x: 105, y: -40, w: 125, h: 46, size: 28 });
  const scoreGroup = author.node('Scoreboard', hud, { w: 400, h: 180, y: 285 });
  author.widget(scoreGroup, 18, { _verticalCenter: .176, _isAbsVerticalCenter: false });
  const countLabel = label('Cuts', scoreGroup, '0 刀', { y: 23, w: 390, h: 120, size: 82, color: green, outline: true, outlineColor: cream, outlineWidth: 4 });
  const scoreLabel = label('Score', scoreGroup, '得分 0', { y: -52, w: 300, h: 52, size: 31 });
  const readyHint = author.label('Ready', hud, '准备开切', { y: 75, w: 320, h: 76, size: 42, color: cream, outlineColor: green });
  const slow = copySubtree(readScene('FoodDeliveryFeedGameScene'), author, hud, 'SlowdownButton');
  o[slow]._lpos = vec(0, -665);
  author.widget(slow, 20, { _bottom: 82 });
  const slowStatus = label('SlowStatus', hud, '降速中', { w: 270, h: 50, y: -550, size: 29, color: cream, outline: true, outlineColor: green, active: false });
  author.widget(o[slowStatus.__id__].node.__id__, 20, { _bottom: 228 });

  const result = copySubtree(duck, author, canvas, 'ResultOverlay');
  const panel = child(o, result, 'ResultPanel');
  const next = copySubtree(readScene('KnifeClimbFeedGameScene'), author, panel, 'NextButton');
  const panelLabel = name => comp(o, child(o, panel, name), 'cc.Label');
  const btn = node => comp(o, node, 'cc.Button');
  o[panelLabel('Kicker').__id__]._string = '薄片小厨';
  o[panelLabel('ResultDetail').__id__]._string = '切了 0 刀　得分 0';
  const pause = copySubtree(duck, author, canvas, 'ExitConfirmation');
  const pauseBack = copySubtree(duck, author, pause, 'BackButton');
  o[pauseBack]._name = 'PauseBackButton';
  author.component(canvas, compressUuid(uuid('veggieSliceFeedGameScene.ts')), {
    surface: ref(surface), food: foodSprite, sliceLayer: ref(slices), shadow: ref(shadow), knife: ref(knife), chopAudio: ref(audio),
    ingredients: ['carrot.png', 'daikon.png', 'cabbage.png', 'cucumber.png'].map(name => spriteRef(veggie(name))),
    hud: ref(hud), stageLabel, countLabel, scoreLabel, clockLabel, readyHint: ref(readyHint.node),
    slowStatus, slowButton: btn(slow), backButton: btn(back),
    exitOverlay: ref(pause), pauseBack: btn(pauseBack), continueButton: btn(child(o, pause, 'ContinueButton')), exitButton: btn(child(o, pause, 'ExitButton')),
    resultOverlay: ref(result), resultTitle: panelLabel('ResultTitle'), resultDetail: panelLabel('ResultDetail'),
    nextButton: btn(next), replayButton: btn(child(o, panel, 'ReplayButton')), homeButton: btn(child(o, panel, 'HomeButton')),
  });
  o[1]._globals = ref(appendSceneGlobals(duck, o));
  fitFeedResultOverlay(o, SCENE);
  return o;
}

export function appendVeggieSliceCard(o) {
  const controller = o.find(x => x.gameList && x.puzzleButton);
  const content = o[o[controller.puzzleButton.__id__].node.__id__]._parent.__id__;
  const children = o[content]._children;
  const index = children.length;
  let card = children.find(r => o[r.__id__]._name === 'VeggieSliceCard')?.__id__;
  if (card === undefined) {
    const author = new SceneAuthor(o, 'veggieSliceLobby');
    card = copySubtree(o, author, content, 'TruckStackCard');
    o[card]._name = 'VeggieSliceCard';
    o[card]._lpos = vec(index % 2 ? 139 : -139, -152 - Math.floor(index / 2) * 294);
  }
  const artwork = child(o, child(o, card, 'ArtworkMask'), 'Artwork');
  o[comp(o, artwork, 'cc.Sprite').__id__]._spriteFrame = spriteRef(veggie('preview.jpg'));
  const title = child(o, child(o, card, 'TitlePlaque'), 'GameName');
  o[comp(o, title, 'cc.Label').__id__]._string = lobbyCardTitles.VeggieSliceCard;
  controller.veggieSliceButton = comp(o, card, 'cc.Button');
  o[comp(o, content, 'cc.UITransform').__id__]._contentSize.height = 18 + Math.ceil(children.length / 2) * 294 - 26 + 14;
}
