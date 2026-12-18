import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { SceneAuthor, compressUuid, copySubtree, ref, rgba, vec } from './feed_scene_authoring.mjs';
import { appendSceneGlobals, fitFeedResultOverlay } from './feed_result_layout.mjs';
import { appendPreviewLobbyCard } from './lobby_card_style.mjs';

const sceneName = 'FlyingCanFeedGameScene';
const scenePath = 'gamescene/' + sceneName + '.scene';
const asset = file => new URL('../assets/' + file, import.meta.url);
const read = file => JSON.parse(fs.readFileSync(asset(file), 'utf8'));
const frame = file => read('res/' + file + '.meta').subMetas.f9941.uuid;
const art = file => frame('flyingCanFeed/' + file);
const resource = (file, type) => ({
  __uuid__: read('res/flyingCanFeed/' + file + '.meta').uuid, __expectedType__: type,
});

export function buildFlyingCanScene() {
  const base = read('gamescene/ProduceRangeFeedGameScene.scene');
  const shared = read('gamescene/RhythmHammerFeedGameScene.scene');
  const a = new SceneAuthor([], 'flyingCan');
  const o = a.objects;
  const component = (node, type) => o[node]._components.find(r => o[r.__id__].__type__ === type);
  const child = (node, name) => o[node]._children.find(r => o[r.__id__]._name === name).__id__;
  const button = node => component(node, 'cc.Button');
  const label = node => component(node, 'cc.Label');
  const sprite = node => o[component(node, 'cc.Sprite').__id__];
  const screen = { w: 750, h: 1624 };
  const sx = screen.w / 592;
  const sy = screen.h / 1280;
  const canvasSize = (name, parent) => {
    const node = a.node(name, parent, screen);
    a.widget(node, 45);
    return node;
  };

  a.add({ ...structuredClone(base[0]), _name: sceneName });
  a.add({ ...structuredClone(base[1]), _name: sceneName, _id: read(scenePath + '.meta').uuid,
    _children: [], _components: [], _globals: null });
  const canvas = a.node('Canvas', 1, { ...screen, x: 375, y: 812 });
  a.widget(canvas, 45);
  const camera = copySubtree(base, a, canvas, 'Camera');
  a.component(canvas, 'cc.Canvas', { _cameraComponent: component(camera, 'cc.Camera'), _alignCanvasWithScreen: true });
  const sound = a.component(canvas, 'cc.AudioSource', { _clip: null, _volume: 1, _loop: false, _playOnAwake: false });

  // Work in the original 592 x 1280 capture coordinates. Mirror the half-panorama
  // at the natural symmetry axes so the camera can track any distance seamlessly.
  const scenery = a.node('Scenery', canvas, { w: 592, h: 1280, sx, sy });
  const strip = (name, file, width, height, y, active) => {
    const root = a.node(name, scenery, { w: width, h: height, y, active });
    const uuid = art(file);
    for (let i = 0; i < 4; i++) {
      a.sprite(name + (i + 1), root, uuid, {
        x: (i - .5) * width, w: width + .5, h: height + .5, sx: i % 2 ? -1 : 1,
      });
    }
    return ref(root);
  };
  const skies = [strip('SnowMountains', 'glacier.jpg', 472, 986, 147, true),
    strip('Meadow', 'meadow.jpg', 296, 986, 147, false)];
  const floors = [strip('Ice', 'ice.jpg', 588, 294, -493, true),
    strip('Grass', 'grass.jpg', 296, 294, -493, false)];
  const finish = a.sprite('FinishLine', scenery, art('finish.png'), {
    w: 88, h: 976, y: -363, ay: 0, active: false, color: rgba(255, 255, 255, 145),
  });
  sprite(finish)._type = 2;

  const action = a.node('Action', canvas, { w: 592, h: 1280, y: -363 * sy, sx, sy: sx });
  const stands = ['pillar.png', 'stump.png'].map((file, index) => ref(a.sprite(
    index ? 'TreeStump' : 'IceColumn', action, art(file), {
      x: 150, y: -50, ay: 0, w: index ? 136 : 139, h: index ? 351 : 353, active: !index,
    })));
  const gun = a.sprite('Shooter', action, art('shooter.png'), {
    x: -296, y: 219, w: 198, h: 121, ax: 0, ay: 103 / 121,
  });
  const flash = a.sprite('MuzzleFlash', action, art('flash.png'), { w: 30, h: 29, active: false });
  const bullet = a.sprite('Bullet', action, art('bullet.png'), { w: 42, h: 16, active: false });
  const streaks = a.node('Wind', action, { w: 592, h: 640, active: false });
  const white = frame('foodDeliveryFeed/white.png');
  for (const [i, y] of [528, 456, 381, 316, 229, 164, 88].entries()) {
    a.sprite('Streak' + (i + 1), streaks, white, {
      y, w: 66 + (i * 41) % 77, h: 2.4, color: rgba(255, 255, 255, 183),
    });
  }
  const cans = ['lime.png', 'berry.png'].map((file, index) => ref(a.sprite(
    index ? 'RedCan' : 'GreenCan', action, art(file), { x: 150, y: 343, w: 94, h: 155, active: !index })));
  const ring = a.node('ImpactRing', action, { w: 86, h: 86, active: false });
  const impact = a.component(ring, 'cc.Graphics', { _lineWidth: 2.6, _strokeColor: rgba(255, 238, 145) });
  const expressions = ['sad.png', 'happy.png'].map((file, index) => ref(a.sprite(
    index ? 'ThumbsUp' : 'Tears', action, art(file), { x: 74, y: 154, w: 114, h: 83, active: false })));

  const surface = canvasSize('ShotSurface', canvas);
  const hud = canvasSize('HUD', canvas);
  const back = copySubtree(shared, a, hud, 'BackButton');
  const header = a.node('Header', hud, { w: 500, h: 222, ay: 1, y: 584 * sy });
  a.widget(header, 17, { _top: 56 / 1280, _isAbsTop: false });
  const plate = (name, file, y, w, h, color) => {
    const node = a.sprite(name, header, frame(file), { w, h, y, color });
    sprite(node)._type = 1;
    return node;
  };
  const titleBar = plate('TitlePlate', 'rhythmHammerFeed/title.png', -61, 496, 124);
  const stage = a.label('StageTitle', titleBar, '第1关 飞翔瓶子挑战', {
    w: 455, h: 66, size: 36, outlineWidth: 5, outlineColor: rgba(65, 39, 30),
  });
  const stock = plate('ShotPlate', 'spiceDuelFeed/choice.png', -127, 161, 48, rgba(150, 127, 104));
  const shots = a.label('RemainingShots', stock, '次数：3次', { w: 150, h: 43, size: 27, outlineWidth: 2 });
  const goal = plate('GoalPlate', 'rhythmHammerFeed/hint.png', -189, 346, 62);
  a.label('GoalCaption', goal, '挑战飞过1000米', { w: 291, h: 46, size: 29, outlineWidth: 4 });
  const meters = a.label('Distance', hud, '0.0m', {
    w: 645, h: 96, size: 86, lineHeight: 86, y: 333 * sy, outline: false, bold: false,
  });
  Object.assign(o[meters.component], { _font: resource('meters.fnt', 'cc.BitmapFont'), _isSystemFontUsed: false });
  a.widget(meters.node, 18, { _verticalCenter: 333 / 1280, _isAbsVerticalCenter: false });
  const supply = copySubtree(base, a, hud, 'ExtraChanceButton');
  o[supply]._lpos = vec(0, -668);
  Object.assign(o[component(supply, 'cc.Widget').__id__], { _alignFlags: 20, _bottom: 80, _horizontalCenter: 0 });
  Object.assign(sprite(supply), { _type: 1, _sizeMode: 0,
    _spriteFrame: { __uuid__: frame('spiceDuelFeed/choice.png'), __expectedType__: 'cc.SpriteFrame' } });
  const icon = a.sprite('SpareShots', supply, art('extra.png'), { w: 75, h: 75, y: 13 });
  o[supply]._children = [ref(icon), ...o[supply]._children.filter(r => r.__id__ !== icon)];
  Object.assign(o[label(child(supply, 'Label')).__id__], { _string: '次数+3', _overflow: 2, _enableWrapText: false });

  const result = copySubtree(base, a, canvas, 'ResultOverlay');
  const panel = child(result, 'ResultPanel');
  const resultLabel = name => label(child(panel, name));
  const next = child(panel, 'NextButton');
  const revive = child(panel, 'ReviveButton');
  o[resultLabel('Kicker').__id__]._string = '飞翔瓶子挑战';
  o[resultLabel('ResultDetail').__id__]._string = '最远距离　{distance}m\n挑战目标　超过{goal}米\n剩余射击次数　{shots}次';
  o[label(child(revive, 'Caption')).__id__]._string = '复活 +3';
  const pause = copySubtree(shared, a, canvas, 'ExitConfirmation');
  const script = compressUuid(read('scripts/flyingCanFeedGameScene.ts.meta').uuid);
  a.component(canvas, script, {
    surface: ref(surface), scenery: ref(scenery), skies, floors, finish: ref(finish), action: ref(action),
    stands, gun: ref(gun), flash: ref(flash), bullet: ref(bullet), streaks: ref(streaks), cans,
    impact: ref(impact), expressions, header: ref(header), stageLabel: ref(stage.component), shotsLabel: ref(shots.component),
    distanceLabel: ref(meters.component), supplyButton: button(supply), backButton: button(back),
    sound: ref(sound), clips: ['fire', 'clang', 'oops', 'good'].map(name => resource(name + '.wav', 'cc.AudioClip')),
    pauseOverlay: ref(pause), pauseBack: button(child(pause, 'PauseBackButton')),
    continueButton: button(child(pause, 'ContinueButton')), exitButton: button(child(pause, 'ExitButton')),
    resultOverlay: ref(result), resultTitle: resultLabel('ResultTitle'), resultDetail: resultLabel('ResultDetail'),
    nextButton: button(next), nextLabel: label(child(next, 'Caption')), reviveButton: button(revive),
    replayButton: button(child(panel, 'ReplayButton')), homeButton: button(child(panel, 'HomeButton')),
    successTitle: '挑战成功', failureTitle: '挑战失败', finalCaption: '再玩一轮',
  });
  o[1]._globals = ref(appendSceneGlobals(base, o));
  fitFeedResultOverlay(o, sceneName);
  return o;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const write = (file, value) => fs.writeFileSync(asset(file), JSON.stringify(value, null, 2) + '\n');
  write(scenePath, buildFlyingCanScene());
  if (process.argv.includes('--lobby')) {
    const file = 'gamescene/NewMainScene.scene';
    const lobby = read(file);
    appendPreviewLobbyCard(lobby, 'flyingCan', 'flyingCanFeed/preview.jpg');
    write(file, lobby);
  }
}
