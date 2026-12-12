import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { SceneAuthor, compressUuid, copySubtree, ref, rgba, vec } from './feed_scene_authoring.mjs';
import { appendSceneGlobals, fitFeedResultOverlay } from './feed_result_layout.mjs';

export const SCENE = 'ProduceRangeFeedGameScene';
export function uuid(name) {
  const hex = createHash('sha256').update('GemGame/produceRange/' + name).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const frame = file => JSON.parse(fs.readFileSync('assets/res/' + file + '.meta', 'utf8')).subMetas.f9941.uuid;
const art = name => frame('produceRangeFeed/' + name);
const frameRef = id => ({ __uuid__: id, __expectedType__: 'cc.SpriteFrame' });
const produce = ['watermelon', 'dragonfruit', 'grapes', 'pumpkin', 'onion', 'cabbage'];
const screen = { w: 750, h: 1624 };

export function buildProduceRangeScene() {
  const source = JSON.parse(fs.readFileSync('assets/gamescene/OrbitPeelFeedGameScene.scene', 'utf8'));
  const a = new SceneAuthor([], 'produceRange');
  const o = a.objects;
  const component = (node, type) => o[node]._components.find(link => o[link.__id__].__type__ === type);
  const child = (node, name) => o[node]._children.find(link => o[link.__id__]._name === name).__id__;
  const sprite = node => component(node, 'cc.Sprite');
  const button = node => component(node, 'cc.Button');
  const label = node => component(node, 'cc.Label');
  const slice = node => { o[sprite(node).__id__]._type = 1; return node; };
  const print = (name, parent, text, options) => ref(a.label(name, parent, text, options).component);
  const copy = (name, parent) => copySubtree(source, a, parent, name);
  const pellet = art('pellet.png');
  const sign = art('ammo-sign.png');
  const dark = rgba(56, 36, 32);
  const fruits = produce.map(name => art(name + '.png'));

  a.add({ ...structuredClone(source[0]), _name: SCENE });
  a.add({ ...structuredClone(source[1]), _name: SCENE, _id: uuid(SCENE), _children: [], _components: [], _globals: null });
  const canvas = a.node('Canvas', 1, { ...screen, x: 375, y: 812 });
  a.widget(canvas, 45);
  const camera = copy('Camera', canvas);
  a.component(canvas, 'cc.Canvas', { _cameraComponent: component(camera, 'cc.Camera'), _alignCanvasWithScreen: true });
  const backdrops = [art('red-wall.jpg'), art('blue-sky.jpg')];
  const backdrop = a.sprite('Backdrop', canvas, backdrops[0], screen);
  a.widget(backdrop, 45);
  const field = a.node('Playfield', canvas, screen);
  a.widget(field, 45);
  // The texture points up. Both gates pivot at their tip and use the same sliced plank.
  const openingGateY = 60 / 2 - 1; // Each visible tip is one unit inside the texture.
  const gate = (name, y, rotation) => slice(a.sprite(name, field, art('plank.png'), {
    x: -95, y, w: 112, h: screen.h / 2 + 16 - openingGateY, ay: 1, rotation,
  }));
  const upperGate = gate('UpperGate', openingGateY, 180);
  const lowerGate = gate('LowerGate', -openingGateY, 0);
  const target = a.sprite('Target', field, fruits[0], { x: -246, w: 244, h: 244 });
  const pieces = a.node('BrokenTarget', field, { x: -246, w: 244, h: 244, active: false });
  const halvesOpacity = a.opacity(pieces);
  const halves = ['LeftHalf', 'RightHalf'].map((name, i) => {
    const half = sprite(a.sprite(name, pieces, fruits[0], { w: 244, h: 244 }));
    Object.assign(o[half.__id__], { _type: 3, _fillType: 0, _fillStart: i / 2, _fillRange: .5 });
    return half;
  });
  const ball = a.sprite('Pellet', field, pellet, { x: 110, w: 13, h: 35, ay: .8, rotation: 90, active: false });
  // Place the muzzle at the shot origin; the forearm continues past the right edge.
  const launcher = a.sprite('Launcher', field, art('launcher.png'), { x: 110, w: 280, h: 155, ax: 9 / 280, ay: 127.5 / 155 });
  const surface = a.node('TapSurface', canvas, screen);
  a.widget(surface, 45);

  const hud = a.node('HUD', canvas, screen);
  a.widget(hud, 45);
  const back = copy('BackButton', hud);
  o[sprite(back).__id__]._spriteFrame = frameRef(frame('juggleBallGame/back-button.png'));
  o[back]._lpos = vec(-313, 669);
  const header = a.node('RoundHeader', hud, { w: 500, h: 213, y: 627 });
  a.widget(header, 17, { _top: .048, _isAbsTop: false });
  const banner = a.sprite('StageBanner', header, frame('juggleBallGame/title-plaque.png'), { w: 474, h: 108, y: 51 });
  const stageLabel = print('Stage', banner, '第1关　水果打靶', {
    w: 429, h: 78, size: 46, outlineColor: dark, outlineWidth: 5,
  });
  const guidePlate = slice(a.sprite('GuidePlate', header, sign, { w: 383, h: 64, y: -69, color: rgba(232, 203, 167) }));
  const hint = print('AimHint', guidePlate, '穿过窄缝，击中水果', { w: 347, h: 51, size: 29, outlineColor: dark, outlineWidth: 3 });

  const ammunition = slice(a.sprite('Ammunition', hud, sign, { x: 196, y: -415, w: 306, h: 154 }));
  a.widget(ammunition, 36, { _right: 26, _bottom: .197, _isAbsBottom: false });
  const ammoSlots = Array.from({ length: 6 }, (_, i) => sprite(a.sprite('AmmoSlot' + (i + 1), ammunition, pellet, {
    x: (i - 2) * 41, y: -2, w: 34, h: 76, active: i < 5,
  })));
  const reserveLabel = print('Reserve', ammunition, '+3', { x: 116, y: 48, w: 71, h: 40, size: 26, outlineColor: dark, active: false });

  const props = JSON.parse(fs.readFileSync('assets/gamescene/BrickChopFeedGameScene.scene', 'utf8'));
  const slow = copySubtree(props, a, hud, 'SlowdownButton');
  const supply = copySubtree(props, a, hud, 'ExtraChanceButton');
  const slowText = child(slow, 'Label');
  o[component(slowText, 'cc.UITransform').__id__]._contentSize.width = 111;
  o[label(slowText).__id__]._string = '减速';
  o[label(child(supply, 'Label')).__id__]._string = '补给 +3';

  const result = copy('ResultOverlay', canvas);
  const panel = child(result, 'ResultPanel');
  const resultLabel = name => label(child(panel, name));
  const resultButton = name => button(child(panel, name));
  o[resultLabel('Kicker').__id__]._string = '果蔬打靶摊';
  o[resultLabel('ResultDetail').__id__]._string = '本关击中 0 / 3 个目标';
  const replay = child(panel, 'ReplayButton');
  const replayCaption = label(child(replay, 'Caption'));
  o[replayCaption.__id__]._string = '重玩本关';
  o[label(child(child(panel, 'HomeButton'), 'Caption')).__id__]._string = '返回大厅';
  const pause = copy('ExitConfirmation', canvas);

  a.component(canvas, compressUuid(uuid('produceRangeFeedGameScene.ts')), {
    surface: ref(surface), backdrop: sprite(backdrop), backdrops: backdrops.map(frameRef), launcher: ref(launcher),
    upperGate: component(upperGate, 'cc.UITransform'), lowerGate: component(lowerGate, 'cc.UITransform'),
    ball: ref(ball), target: sprite(target), targetFrames: fruits.map(frameRef), halves, halvesOpacity: ref(halvesOpacity),
    hud: ref(hud), stageLabel, ammoSlots, reserveLabel, hint,
    slowButton: button(slow), slowCaption: label(slowText), slowBadge: ref(child(slow, 'SlowdownAdBadge')), supplyButton: button(supply),
    backButton: button(back), pauseOverlay: ref(pause), resumeButton: button(child(pause, 'ContinueButton')), exitButton: button(child(pause, 'ExitButton')),
    resultOverlay: ref(result), resultTitle: resultLabel('ResultTitle'), resultDetail: resultLabel('ResultDetail'),
    nextButton: resultButton('NextButton'), reviveButton: resultButton('ReviveButton'),
    replayButton: button(replay), replayCaption, homeButton: resultButton('HomeButton'),
  });
  o[1]._globals = ref(appendSceneGlobals(source, o));
  fitFeedResultOverlay(o, SCENE);
  return o;
}
