import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { FRUIT_DART_STAGES } from '../assets/scripts/fruitDartRules.ts';
import { appendSceneGlobals, fitFeedResultOverlay } from './feed_result_layout.mjs';
import { SceneAuthor, compressUuid, copySubtree, ref, rgba, vec } from './feed_scene_authoring.mjs';

export const SCENE = 'FruitDartFeedGameScene';
const hex = createHash('sha256').update('GemGame/fruitDart/' + SCENE).digest('hex');
export const SCENE_UUID = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;

const read = file => JSON.parse(fs.readFileSync(new URL('../assets/' + file, import.meta.url), 'utf8'));
const imageMeta = file => read('res/' + file + '.meta').subMetas.f9941;
const frame = file => imageMeta(file).uuid;
const art = file => frame('fruitDartFeed/' + file);
const audio = file => ({ __uuid__: read('res/' + file + '.meta').uuid, __expectedType__: 'cc.AudioClip' });
const screen = { w: 750, h: 1624 };

export function buildFruitDartScene() {
  const source = read('gamescene/ProduceRangeFeedGameScene.scene');
  const author = new SceneAuthor([], 'fruitDart');
  const objects = author.objects;
  const copy = (name, parent) => copySubtree(source, author, parent, name);
  const component = (node, type) => objects[node]._components.find(r => objects[r.__id__].__type__ === type);
  const child = (node, name) => objects[node]._children.find(r => objects[r.__id__]._name === name).__id__;
  const button = node => component(node, 'cc.Button');
  const label = node => component(node, 'cc.Label');
  const sprite = node => objects[component(node, 'cc.Sprite').__id__];
  const sliced = (name, parent, spriteFrame, options) => {
    const node = author.sprite(name, parent, spriteFrame, options);
    sprite(node)._type = 1;
    return node;
  };

  author.add({ ...structuredClone(source[0]), _name: SCENE });
  author.add({ ...structuredClone(source[1]), _name: SCENE, _id: SCENE_UUID, _children: [], _components: [], _globals: null });
  const canvas = author.node('Canvas', 1, { ...screen, x: screen.w / 2, y: screen.h / 2 });
  author.widget(canvas, 45);
  const camera = copy('Camera', canvas);
  author.component(canvas, 'cc.Canvas', { _cameraComponent: component(camera, 'cc.Camera'), _alignCanvasWithScreen: true });
  const sfx = author.component(canvas, 'cc.AudioSource', { _clip: null, _volume: 1, _loop: false, _playOnAwake: false });
  const sky = author.sprite('Sky', canvas, art('sky.jpg'), screen);
  author.widget(sky, 45);

  // Reserve the header and tool rows. At 750×1624 the pivot is 43.4% down the screen;
  // on a shorter screen the outer arc still clears the wooden hint at its widest point.
  const top = 240, bottom = 160, playHeight = screen.h - top - bottom;
  const playArea = author.node('PlayArea', canvas, { w: screen.w, h: playHeight, y: (bottom - top) / 2 });
  author.widget(playArea, 45, { _top: top, _bottom: bottom });
  const centerOffset = .12;
  const field = author.node('Playfield', playArea, { ...screen, y: centerOffset * playHeight });
  author.widget(field, 18, { _verticalCenter: centerOffset, _isAbsVerticalCenter: false });
  const rings = FRUIT_DART_STAGES[0].rings.map((spec, index) => {
    const diameter = spec.maxRadius * 2;
    const ring = author.node(['OuterRing', 'MiddleRing', 'InnerRing'][index], field, {
      w: diameter, h: diameter, rotation: spec.initialAngle,
    });
    for (const [segment, piece] of spec.arcs.entries()) {
      const arc = author.sprite('Arc' + (segment + 1), ring, art(spec.texture), {
        x: piece.x, y: piece.y, w: 2 * piece.radius, h: 2 * piece.radius,
      });
      Object.assign(sprite(arc), {
        _type: 3, _fillType: 2, _fillCenter: { __type__: 'cc.Vec2', x: .5, y: .5 },
        _fillStart: piece.start / 360, _fillRange: piece.sweep / 360,
      });
    }
    return ref(ring);
  });
  const fruitArt = [
    ['Apple', 'knifeClimbFeed/apple.png'],
    ['DragonFruit', 'produceRangeFeed/dragonfruit.png'],
    ['Grapes', 'produceRangeFeed/grapes.png'],
  ];
  const fruits = fruitArt.map(([name, file], index) => {
    const meta = imageMeta(file);
    const { width, height } = meta.userData;
    const scale = 2 * FRUIT_DART_STAGES[index].fruitRadius / Math.max(width, height);
    return ref(author.sprite(name, field, meta.uuid, { w: width * scale, h: height * scale, active: index === 0 }));
  });
  const dart = art('dart.png');
  const readyDart = author.sprite('ReadyDart', field, dart, { y: -.34 * screen.h, w: 48, h: 196, ay: 1 });
  const surface = author.node('TapSurface', canvas, screen);
  author.widget(surface, 45);

  const hud = author.node('HUD', canvas, screen);
  author.widget(hud, 45);
  const back = copy('BackButton', hud);
  sprite(back)._spriteFrame = { __uuid__: frame('foodDeliveryFeed/back.png'), __expectedType__: 'cc.SpriteFrame' };
  const headerTop = .044;
  const header = author.node('RoundHeader', hud, { y: (.5 - headerTop) * screen.h, w: 510, h: 221, ay: 1 });
  author.widget(header, 17, { _top: headerTop, _isAbsTop: false });
  const ink = rgba(68, 39, 26);
  const stagePlate = author.sprite('StageBanner', header, frame('foodDeliveryFeed/orange-button.png'), {
    y: -59, w: 500, h: 118,
  });
  const capsule = frame('texture/UIs/Base.png');
  author.sprite('GreenRim', stagePlate, capsule, { w: 475, h: 98, color: rgba(118, 135, 69) });
  author.sprite('CreamFace', stagePlate, capsule, { w: 461, h: 85, color: rgba(255, 227, 155) });
  author.sprite('Pumpkin', stagePlate, frame('produceRangeFeed/pumpkin.png'), { x: -211, y: -13, w: 28, h: 28 });
  author.sprite('Cabbage', stagePlate, frame('produceRangeFeed/cabbage.png'), { x: 211, y: 13, w: 28, h: 28 });
  const stage = author.label('Stage', stagePlate, '第1关 射击水果挑战', {
    w: 452, h: 76, size: 44, outlineColor: ink, outlineWidth: 5,
  });
  const gold = frame('spiceDuelFeed/choice.png');
  const timerPlate = sliced('TimerPlate', header, gold, { y: -129, w: 168, h: 47, color: rgba(169, 135, 110) });
  const timer = author.label('Timer', timerPlate, '剩余：60s', {
    y: 1, w: 150, h: 40, size: 27, outlineColor: ink, outlineWidth: 2,
  });
  const hint = sliced('Hint', header, gold, { y: -190, w: 354, h: 59, color: rgba(195, 178, 149) });
  const stud = frame('texture/UIs/Circle.png');
  for (const [name, x] of [['LeftStud', -155], ['RightStud', 155]]) {
    author.sprite(name, hint, stud, { x, y: 1, w: 8, h: 8, color: rgba(113, 82, 51) });
  }
  author.label('HintText', hint, '看准空隙，投中水果', {
    w: 313, h: 47, size: 29, outlineColor: ink, outlineWidth: 4,
  });

  const ammoBottom = .186;
  const ammoBoard = sliced('AmmoBoard', hud, frame('produceRangeFeed/ammo-sign.png'), {
    x: -283, y: (ammoBottom - .5) * screen.h + 58, w: 174, h: 116,
  });
  author.widget(ammoBoard, 12, { _left: 5, _bottom: ammoBottom, _isAbsBottom: false });
  author.sprite('DartIcon', ammoBoard, dart, { x: -43, y: 6, w: 26, h: 109 });
  const ammo = author.label('AmmoCount', ammoBoard, '×9', {
    x: 28, y: 1, w: 105, h: 77, size: 54, outlineColor: rgba(53, 37, 30), outlineWidth: 5,
  });

  const slow = copy('SlowdownButton', hud);
  const supply = copy('ExtraChanceButton', hud);
  for (const [node, x, caption] of [[slow, -118, '降速'], [supply, 118, '飞镖 +3']]) {
    objects[node]._lpos = vec(x, -screen.h / 2 + 80 + 64);
    Object.assign(objects[component(node, 'cc.Widget').__id__], { _bottom: 80, _horizontalCenter: x });
    const text = child(node, 'Label');
    objects[component(text, 'cc.UITransform').__id__]._contentSize.width = 118;
    Object.assign(objects[label(text).__id__], { _string: caption, _enableWrapText: false, _overflow: 2 });
  }
  // Keep the original button targets, labels and red ad badges. Replace the baked-in
  // spare-ball graphic with a blank nine-slice button and the same dart used on the field.
  Object.assign(sprite(supply), { _spriteFrame: { __uuid__: gold, __expectedType__: 'cc.SpriteFrame' }, _type: 1, _sizeMode: 0 });
  const icon = author.sprite('DartIcon', supply, dart, { y: 11, w: 22, h: 86, rotation: -32 });
  objects[supply]._children = [ref(icon), ...objects[supply]._children.filter(r => r.__id__ !== icon)];

  const result = copy('ResultOverlay', canvas);
  const panel = child(result, 'ResultPanel');
  const resultLabel = name => label(child(panel, name));
  const next = child(panel, 'NextButton');
  const revive = child(panel, 'ReviveButton');
  objects[resultLabel('Kicker').__id__]._string = '飞镖射水果';
  objects[resultLabel('ResultTitle').__id__]._string = '挑战成功';
  objects[resultLabel('ResultDetail').__id__]._string = '飞镖击中苹果';
  objects[label(child(child(panel, 'ReplayButton'), 'Caption')).__id__]._string = '重新挑战';
  objects[label(child(revive, 'Caption')).__id__]._string = '复活';
  objects[revive]._active = false;
  objects[next]._active = true;
  const pause = copy('ExitConfirmation', canvas);
  const controller = read('scripts/fruitDartFeedGameScene.ts.meta').uuid;
  author.component(canvas, compressUuid(controller), {
    surface: ref(surface), backdrop: ref(sky), field: ref(field), rings, fruits, readyDart: ref(readyDart),
    hud: ref(hud), stageLabel: ref(stage.component), timerLabel: ref(timer.component),
    ammoLabel: ref(ammo.component), hint: ref(hint), slowButton: button(slow), supplyButton: button(supply),
    backButton: button(back), exitOverlay: ref(pause),
    continueButton: button(child(pause, 'ContinueButton')), exitButton: button(child(pause, 'ExitButton')),
    resultOverlay: ref(result), resultTitle: resultLabel('ResultTitle'), resultDetail: resultLabel('ResultDetail'),
    nextButton: button(next), reviveButton: button(revive), replayButton: button(child(panel, 'ReplayButton')),
    homeButton: button(child(panel, 'HomeButton')), sfx: ref(sfx),
    clips: ['brickChopFeed/swing.wav', 'brickChopFeed/impact.wav', 'veggieSliceFeed/chop.wav'].map(audio),
  });
  objects[1]._globals = ref(appendSceneGlobals(source, objects));
  fitFeedResultOverlay(objects, SCENE);
  return objects;
}
