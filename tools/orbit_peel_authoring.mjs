import { lobbyCardTitles } from './lobby_card_style.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { SceneAuthor, compressUuid, copySubtree, ref, rgba, vec } from './feed_scene_authoring.mjs';
import { appendSceneGlobals, fitFeedResultOverlay } from './feed_result_layout.mjs';

const SCENE = 'OrbitPeelFeedGameScene';
export function uuid(name) {
  const hex = crypto.createHash('sha256').update('GemGame/orbitPeel/' + name).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
export const SCENE_UUID = uuid(SCENE);

const art = filename => uuid(filename) + '@f9941';
const readScene = name => JSON.parse(fs.readFileSync('assets/gamescene/' + name + '.scene', 'utf8'));
const frame = path => JSON.parse(fs.readFileSync('assets/res/' + path + '.meta', 'utf8')).uuid + '@f9941';
const component = (objects, node, type) => objects[node]._components.find(r => objects[r.__id__].__type__ === type);
const child = (objects, node, name) => objects[node]._children.find(r => objects[r.__id__]._name === name).__id__;

export function buildOrbitPeelScene() {
  const duck = readScene('DuckGrabFeedGameScene');
  const author = new SceneAuthor([], 'orbitPeel');
  const objects = author.objects;
  author.add({ ...structuredClone(duck[0]), _name: SCENE });
  author.add({ ...structuredClone(duck[1]), _name: SCENE, _id: SCENE_UUID, _children: [], _components: [], _globals: null });
  const screen = { w: 750, h: 1624 };
  const canvas = author.node('Canvas', 1, { ...screen, x: 375, y: 812 });
  author.widget(canvas, 45);
  const camera = copySubtree(duck, author, canvas, 'Camera');
  author.component(canvas, 'cc.Canvas', { _cameraComponent: component(objects, camera, 'cc.Camera'), _alignCanvasWithScreen: true });

  const background = author.sprite('KitchenCounter', canvas, art('background.jpg'), screen);
  author.widget(background, 45);
  const surface = author.node('TapSurface', canvas, screen);
  author.widget(surface, 45);

  const diskSize = { w: 522, h: 522 };
  const disk = author.node('Disk', canvas, { ...diskSize, y: 96 });
  const peeled = author.sprite('PeeledFruit', disk, art('tomato.png'), diskSize);
  const segmentCount = 8;
  const peels = Array.from({ length: segmentCount }, (_, i) => {
    const node = author.sprite('Peel' + (i + 1), disk, art('tomato-peel.png'), diskSize);
    const sprite = component(objects, node, 'cc.Sprite');
    // Cocos RADIAL starts on the positive X axis and fills counter-clockwise.
    Object.assign(objects[sprite.__id__], {
      _type: 3, _fillType: 2, _fillCenter: { __type__: 'cc.Vec2', x: .5, y: .5 },
      _fillStart: i / segmentCount, _fillRange: 1 / segmentCount,
    });
    return sprite;
  });
  const knife = author.node('Knife', canvas, { y: -228, w: 37, h: 188, ay: 1 });
  // The source tip sits just inside the top-left corner. The parent's origin is the contact point.
  author.sprite('KnifeArtwork', knife, frame('knifeClimbFeed/knife.png'), {
    x: 2, y: 1, w: 188, h: 37, ax: 0, ay: 1, rotation: -90,
  });

  const hud = author.node('HUD', canvas, screen);
  author.widget(hud, 45);
  const header = author.sprite('KitchenTicket', hud, art('kitchen-ticket.png'), { x: 18, y: 630, w: 640, h: 266 });
  author.widget(header, 17, { _horizontalCenter: 18, _top: .03, _isAbsTop: false });
  const stampInk = rgba(38, 78, 58), ink = rgba(60, 46, 34), tomatoInk = rgba(181, 65, 28);
  const print = (name, text, options) => author.label(name, header, text, {
    ax: 0, align: 0, color: ink, outline: false, ...options,
  });
  const stage = print('Stage', '第1关 · 番茄', { x: -259, y: -31, w: 349, h: 57, size: 42, color: stampInk });
  const timer = print('Timer', '60', { x: 223, y: -28, w: 62, h: 57, size: 41, ax: 1, align: 2 });
  print('TimerUnit', '秒', { x: 225, y: -28, w: 54, h: 57, size: 41, color: stampInk });
  const progress = print('Progress', '0/8', { x: -259, y: -93, w: 62, h: 44, size: 34, color: tomatoInk });
  const slotsNode = author.node('PeelProgressSlots', header, { x: -38, y: -92, w: 312, h: 30 });
  const progressSlots = author.component(slotsNode, 'cc.Graphics', {
    _lineWidth: 1.8, _strokeColor: rgba(169, 127, 73), _fillColor: tomatoInk,
    _lineJoin: 2, _lineCap: 1, _miterLimit: 10,
  });
  const score = print('Score', '得分 0', { x: 269, y: -93, w: 148, h: 44, size: 32, ax: 1, align: 2 });
  const combo = print('Combo', '', { x: 273, y: 33, w: 180, h: 36, size: 24, ax: 1, align: 2, color: tomatoInk, active: false });
  const back = copySubtree(duck, author, hud, 'BackButton');
  const green = rgba(39, 86, 75), cream = rgba(255, 244, 220);
  const countdown = author.label('Countdown', hud, '3', {
    y: 96, w: 160, h: 145, size: 104, lineHeight: 125, color: cream, outlineColor: green, outlineWidth: 6, active: false,
  });
  const hint = author.node('OpeningHint', hud, { y: -463, w: 322, h: 54 });
  const hintOpacity = author.opacity(hint);
  const hintPlate = author.sprite('HintPlate', hint, frame('newMain/card_round.png'), { w: 322, h: 54, color: cream });
  objects[component(objects, hintPlate, 'cc.Sprite').__id__]._type = 1;
  author.label('PlayHint', hint, '对准果皮，出刀。', { w: 300, h: 47, size: 25, color: ink, outline: false });
  const slow = copySubtree(readScene('FoodDeliveryFeedGameScene'), author, hud, 'SlowdownButton');
  objects[component(objects, child(objects, slow, 'Label'), 'cc.Label').__id__]._string = '减速';
  objects[slow]._lpos = vec(277, -668);
  author.widget(slow, 36, { _right: 34, _bottom: 80 });

  const result = copySubtree(readScene('KnifeClimbFeedGameScene'), author, canvas, 'ResultOverlay');
  const panel = child(objects, result, 'ResultPanel');
  const resultLabel = name => component(objects, child(objects, panel, name), 'cc.Label');
  objects[resultLabel('Kicker').__id__]._string = '果皮转转削';
  objects[resultLabel('ResultDetail').__id__]._string = '已削 0/8';
  const pause = copySubtree(duck, author, canvas, 'ExitConfirmation');
  const button = (parent, name) => component(objects, child(objects, parent, name), 'cc.Button');
  const spriteFrame = filename => ({ __uuid__: art(filename), __expectedType__: 'cc.SpriteFrame' });
  author.component(canvas, compressUuid(uuid('orbitPeelFeedGameScene.ts')), {
    surface: ref(surface), disk: ref(disk), peeled: component(objects, peeled, 'cc.Sprite'), peels, knife: ref(knife),
    peeledFrames: ['tomato.png', 'apple.png'].map(spriteFrame),
    intactFrames: ['tomato-peel.png', 'apple-peel.png'].map(spriteFrame),
    hud: ref(hud), hintOpacity: ref(hintOpacity), stageLabel: ref(stage.component), countdownLabel: ref(countdown.component),
    progressLabel: ref(progress.component), progressSlots: ref(progressSlots), scoreLabel: ref(score.component),
    comboLabel: ref(combo.component), timerLabel: ref(timer.component),
    backButton: component(objects, back, 'cc.Button'), slowdownButton: component(objects, slow, 'cc.Button'),
    resultOverlay: ref(result), resultTitle: resultLabel('ResultTitle'), resultDetail: resultLabel('ResultDetail'),
    nextButton: button(panel, 'NextButton'), reviveButton: button(panel, 'ReviveButton'),
    replayButton: button(panel, 'ReplayButton'), homeButton: button(panel, 'HomeButton'),
    exitOverlay: ref(pause), continueButton: button(pause, 'ContinueButton'), exitButton: button(pause, 'ExitButton'),
  });
  objects[1]._globals = ref(appendSceneGlobals(duck, objects));
  fitFeedResultOverlay(objects, SCENE);
  return objects;
}

export function appendOrbitPeelCard(objects) {
  const controller = objects.find(o => o.gameList && o.puzzleButton);
  const content = objects[objects[controller.puzzleButton.__id__].node.__id__]._parent.__id__;
  const children = objects[content]._children;
  const existing = children.find(r => objects[r.__id__]._name === 'OrbitPeelCard');
  if (existing) {
    controller.orbitPeelButton = component(objects, existing.__id__, 'cc.Button');
    return;
  }
  const author = new SceneAuthor(objects, 'orbitPeelLobby');
  const index = children.length;
  const card = copySubtree(objects, author, content, 'TruckStackCard');
  objects[card]._name = 'OrbitPeelCard';
  objects[card]._lpos = vec(index % 2 ? 139 : -139, -152 - Math.floor(index / 2) * 294);
  const artwork = child(objects, child(objects, card, 'ArtworkMask'), 'Artwork');
  objects[component(objects, artwork, 'cc.Sprite').__id__]._spriteFrame = { __uuid__: art('preview.png'), __expectedType__: 'cc.SpriteFrame' };
  const title = child(objects, child(objects, card, 'TitlePlaque'), 'GameName');
  objects[component(objects, title, 'cc.Label').__id__]._string = lobbyCardTitles.OrbitPeelCard;
  controller.orbitPeelButton = component(objects, card, 'cc.Button');
  objects[component(objects, content, 'cc.UITransform').__id__]._contentSize.height = 18 + Math.ceil(children.length / 2) * 294 - 26 + 14;
}
