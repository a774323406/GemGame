import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SceneAuthor, compressUuid, copySubtree, ref, rgba, vec } from './feed_scene_authoring.mjs';
import { appendSceneGlobals, fitFeedResultOverlay } from './feed_result_layout.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
export const SCENE = 'MeadowScopeFeedGameScene';
const screen = { w: 750, h: 1624 };
const controllerFile = 'meadowScopeFeedGameScene.ts';

export function uuid(name) {
  const h = createHash('sha256').update('GemGame/meadowScope/' + name).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function frame(relative) {
  const file = path.join(project, 'assets/res', relative + '.meta');
  return JSON.parse(fs.readFileSync(file, 'utf8')).subMetas.f9941.uuid;
}

// Sampled rows of the same wide field. Two source pixels overlap at each join.
const unit = 750 / 592;
const landscape = [
  { name: 'RidgeAndSky', file: 'ridge.jpg', top: -300, bottom: 441 },
  { name: 'Treeline', file: 'treeline.png', top: 439, bottom: 513 },
  { name: 'Meadow', file: 'meadow.jpg', top: 511, bottom: 1102 },
  { name: 'TimberDeck', file: 'deck.jpg', top: 1100, bottom: 1460 },
];

// Each position is the ground contact point, the editor origin for both the carriage and its rail.
const targets = [
  { name: 'FarWest', x: -293, y: 163, w: 18, h: 23, rail: 103 },
  { name: 'FarEast', x: 52, y: 163, w: 18, h: 23, rail: 85 },
  { name: 'MiddleWest', x: -281, y: 110, w: 23, h: 30, rail: 150 },
  { name: 'MiddleEast', x: 70, y: 110, w: 23, h: 30, rail: 83 },
  { name: 'NearEast', x: 190, y: 110, w: 23, h: 30, rail: 103 },
  { name: 'NearBoard', x: -35.5, y: -91, w: 138, h: 145, rail: 0 },
];

export function buildMeadowScopeScene() {
  const sourceFile = path.join(project, 'assets/gamescene/ProduceRangeFeedGameScene.scene');
  const source = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
  const a = new SceneAuthor([], 'meadowScope');
  const o = a.objects;
  const art = name => frame('meadowScopeFeed/' + name);
  const white = frame('foodDeliveryFeed/white.png');
  const round = frame('texture/UIs/Circle.png');
  const copy = (name, parent) => copySubtree(source, a, parent, name);
  const component = (id, type) => o[id]._components.find(link => o[link.__id__].__type__ === type);
  const child = (id, name) => o[id]._children.find(link => o[link.__id__]._name === name).__id__;
  const button = id => component(id, 'cc.Button');
  const sprite = id => component(id, 'cc.Sprite');
  const label = id => component(id, 'cc.Label');
  const ink = rgba(30, 45, 47);
  const print = (name, parent, text, options) => a.label(name, parent, text, {
    outlineColor: ink, outlineWidth: 3, ...options,
  });

  a.add({ ...structuredClone(source[0]), _name: SCENE });
  a.add({ ...structuredClone(source[1]), _name: SCENE, _id: uuid(SCENE), _children: [], _components: [], _globals: null });
  const canvas = a.node('Canvas', 1, { ...screen, x: 375, y: 812 });
  a.widget(canvas, 45);
  const camera = copy('Camera', canvas);
  a.component(canvas, 'cc.Canvas', { _cameraComponent: component(camera, 'cc.Camera'), _alignCanvasWithScreen: true });
  function audioSource(name, file, volume, loop) {
    const sound = a.node(name, canvas);
    const clip = JSON.parse(fs.readFileSync(path.join(project, 'assets/res/meadowScopeFeed', file + '.meta'), 'utf8'));
    return a.component(sound, 'cc.AudioSource', {
      _clip: { __uuid__: clip.uuid, __expectedType__: 'cc.AudioClip' }, _volume: volume, _loop: loop, _playOnAwake: false,
    });
  }
  const shotAudio = audioSource('ShotAudio', 'shot-report.wav', 0.88, false);
  const fieldMusic = audioSource('FieldMusic', 'field-music.mp3', 0.86, true);

  const stand = art('foot.png');
  const gong = art('gong.png');
  const board = art('board.png');
  function targetView(parent, t) {
    const root = a.node(t.name, parent, { x: t.x, y: t.y, w: t.w, h: t.h, ay: 0 });
    const baseW = t.rail ? t.w * 0.84 : t.w;
    const baseH = t.rail ? baseW * 35 / 160 : 35;
    a.sprite('CastShadow', root, round, {
      x: t.w * 0.19, y: baseH * 0.03, w: t.w * 1.28, h: baseH * 0.85, rotation: -4, color: rgba(40, 50, 20, 58),
    });
    a.sprite('ContactShadow', root, round, {
      x: t.w * 0.04, w: baseW, h: baseH * 0.39, color: rgba(34, 42, 24, 72),
    });
    if (t.rail) {
      const rail = a.node('Rail', root, { w: t.rail, h: baseH * 0.65, ay: 0 });
      a.sprite('RailBar', rail, white, { y: baseH * 0.61, w: t.rail, h: 2.4, color: rgba(41, 43, 37) });
      a.sprite('RailEdge', rail, white, { y: baseH * 0.79, w: t.rail, h: 0.8, color: rgba(127, 119, 100) });
      for (const side of [-1, 1]) {
        a.sprite(side < 0 ? 'LeftStop' : 'RightStop', rail, stand, {
          x: side * (t.rail / 2 - baseW * 0.28), y: 0, ay: 0, w: baseW * 0.67, h: baseH * 1.4,
        });
      }
    }
    a.sprite('Base', root, t.rail ? stand : art('board-foot.png'), { w: baseW, h: baseH, ay: 0 });
    a.sprite('Plate', root, t.rail ? gong : board, { y: t.rail ? baseH * 0.55 : baseH, w: t.w, h: t.h, ay: 0 });
    return root;
  }

  const world = a.node('Field', canvas, screen);
  for (const { name, file, top, bottom } of landscape) {
    a.sprite(name, world, art(file), { w: 1276 * unit, h: (bottom - top) * unit, y: (640 - (top + bottom) / 2) * unit });
  }
  const plates = targets.map(t => ref(targetView(world, t)));
  // The cutout includes the hand and both viewport edges from the reference frame.
  const launcher = a.sprite('Launcher', canvas, art('launcher.png'), {
    x: 375, y: -812, w: 210 * unit, h: 521 * unit, ax: 1, ay: 0,
  });
  a.widget(launcher, 36);
  const scopeOverlay = a.node('ScopeOverlay', canvas, { ...screen, active: false });
  a.widget(scopeOverlay, 45);
  const scopeOpacity = a.opacity(scopeOverlay);
  const sightSize = { w: 519 * unit, h: 623 * unit };
  const optic = a.node('Optic', scopeOverlay, { x: -7, y: -3, ...sightSize });
  const lensMark = a.node('LensReticle', optic, { x: 9, ...sightSize });
  // The etched dot is the hit-test origin. The opening in the source artwork
  // sits slightly above and left of it. Let the stencil end under the metal rim.
  const outside = a.node('OutsideLens', lensMark, {
    x: -7.55 * unit, y: 8.84 * unit, w: 374 * unit, h: 374 * unit,
  });
  a.component(outside, 'cc.Mask', { _type: 1, _inverted: true, _segments: 96, _alphaThreshold: 0.1 });
  const shade = a.sprite('OuterShade', outside, white, { w: 846, h: 1720, color: rgba(0, 0, 0, 158) });
  a.widget(shade, 45, { _target: ref(scopeOverlay), _top: -48, _bottom: -48, _left: -48, _right: -48 });
  a.sprite('ScopeHousing', lensMark, art('scope.png'), {
    ...sightSize, ax: 279.7 / 519, ay: 283.6 / 623,
  });

  function cross(parent, length, gap, thickness, color, name) {
    const span = length - gap;
    const midpoint = (length + gap) / 2;
    for (const sign of [-1, 1]) {
      a.sprite(name + (sign < 0 ? 'West' : 'East'), parent, white, { x: sign * midpoint, w: span, h: thickness, color });
      a.sprite(name + (sign < 0 ? 'South' : 'North'), parent, white, { y: sign * midpoint, w: thickness, h: span, color });
    }
  }

  const surface = a.node('DragSurface', canvas, screen);
  a.widget(surface, 45);
  const hud = a.node('HUD', canvas, screen);
  a.widget(hud, 45);
  const wideReticle = a.node('WideReticle', hud, { w: 45, h: 45 });
  cross(wideReticle, 23, 7, 6, ink, 'Edge');
  cross(wideReticle, 22, 8, 2.5, rgba(250, 246, 225), 'Line');
  a.sprite('CenterOutline', wideReticle, round, { w: 9, h: 9, color: ink });
  a.sprite('Center', wideReticle, round, { w: 4, h: 4, color: rgba(255, 238, 195) });
  const hitMarker = a.node('HitMarker', hud, { w: 53, h: 53, rotation: 45, active: false });
  cross(hitMarker, 31, 11, 9, rgba(56, 30, 19), 'Outline');
  cross(hitMarker, 29, 12, 4, rgba(255, 202, 111), 'Mark');
  const glint = a.sprite('ImpactGlint', hitMarker, frame('texture/UIs/sparkle3.png'), {
    w: 48, h: 48, rotation: -24, color: rgba(255, 243, 198),
  });
  const hitGlint = a.opacity(glint);

  const back = copy('BackButton', hud);
  // Reserve a fixed central area for the moving eyepiece. On shorter phones
  // the outer bands shrink and carry the ammo and controls toward the edges.
  const upperHud = a.node('UpperHudArea', hud, { y: 555, w: 750, h: 514 });
  a.widget(upperHud, 45, { _bottom: 1110 });
  const header = a.node('RoundHeader', upperHud, { y: 67, w: 500, h: 150, ay: 1 });
  a.widget(header, 17, { _top: 0.37, _isAbsTop: false });
  const hudType = { y: -28, h: 46, size: 23, outlineWidth: 1, outlineColor: rgba(44, 81, 99, 150) };
  const stageLabel = print('Stage', header, '第1关', { ...hudType, x: -107, w: 90 });
  const scoreLabel = print('Hits', header, '命中 0/3', { ...hudType, x: 2, w: 122 });
  const ammoLabel = print('Remaining', header, '余弹 6', { ...hudType, x: 109, w: 90 });
  const token = art('shot.png');
  const ammoSlots = Array.from({ length: 6 }, (_, i) => sprite(a.sprite('Round' + (i + 1), header, token, {
    x: (i - 2.5) * 48, y: -106, w: 29, h: 60.8,
  })));

  const lowerHud = a.node('LowerHudArea', hud, { y: -566, w: 750, h: 492 });
  a.widget(lowerHud, 45, { _top: 1132 });
  const dock = a.node('ActionDock', lowerHud, { y: -34.4, w: 560, h: 350, ay: 0 });
  a.widget(dock, 20, { _bottom: 0.43, _isAbsBottom: false });
  const action = a.sprite('ActionButton', dock, art('action-disc.png'), { y: 89, w: 178, h: 178 });
  a.button(action);
  const fireIcon = a.sprite('FireIcon', action, art('fire-icon.png'), { y: -178 / 141, w: 115 * 178 / 141, h: 105 * 178 / 141, active: false });
  const actionCaption = print('ActionCaption', dock, '开镜', { y: 210, w: 210, h: 48, size: 33, outlineWidth: 2 });
  const hint = print('Hint', dock, '拖动寻找目标，开镜后微调', { y: 314, w: 460, h: 42, size: 23, outlineWidth: 2 });

  function toolButton(name, x) {
    const id = copy(name, hud);
    const w = o[component(id, 'cc.Widget').__id__];
    Object.assign(w, { _horizontalCenter: x, _bottom: 86 });
    o[id]._lpos = vec(x, -662);
    return id;
  }
  const slow = toolButton('SlowdownButton', -224);
  const supply = toolButton('ExtraChanceButton', 224);
  const result = copy('ResultOverlay', canvas);
  const panel = child(result, 'ResultPanel');
  const resultLabel = name => label(child(panel, name));
  const resultButton = name => button(child(panel, name));
  o[resultLabel('Kicker').__id__]._string = '山野靶场';
  o[resultLabel('ResultDetail').__id__]._string = '本关命中 0 / 3 靶';
  const replay = child(panel, 'ReplayButton');
  const pause = copy('ExitConfirmation', canvas);
  a.component(canvas, compressUuid(uuid(controllerFile)), {
    surface: ref(surface), field: ref(world), worldTargets: plates, scopeOpacity: ref(scopeOpacity),
    optic: ref(optic), lensReticle: ref(lensMark), hitMarker: ref(hitMarker), hitGlint: ref(hitGlint),
    shotAudio: ref(shotAudio), fieldMusic: ref(fieldMusic), launcher: ref(launcher),
    wideReticle: ref(wideReticle), hud: ref(hud), stageLabel: ref(stageLabel.component),
    scoreLabel: ref(scoreLabel.component), ammoLabel: ref(ammoLabel.component), hint: ref(hint.component),
    actionCaption: ref(actionCaption.component), slowCaption: label(child(slow, 'Label')),
    replayCaption: label(child(replay, 'Caption')), resultTitle: resultLabel('ResultTitle'),
    resultDetail: resultLabel('ResultDetail'), ammoSlots, actionButton: button(action),
    slowButton: button(slow), supplyButton: button(supply), backButton: button(back),
    resumeButton: button(child(pause, 'ContinueButton')), exitButton: button(child(pause, 'ExitButton')),
    nextButton: resultButton('NextButton'), reviveButton: resultButton('ReviveButton'),
    replayButton: button(replay), homeButton: resultButton('HomeButton'),
    slowBadge: ref(child(slow, 'SlowdownAdBadge')), pauseOverlay: ref(pause), resultOverlay: ref(result),
    fireIcon: ref(fireIcon),
  });
  o[1]._globals = ref(appendSceneGlobals(source, o));
  fitFeedResultOverlay(o, SCENE);
  return o;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const flag = process.argv.indexOf('--output-dir');
  const out = flag < 0 ? path.join(project, 'assets/gamescene') : path.resolve(process.argv[flag + 1]);
  fs.mkdirSync(out, { recursive: true });
  const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
  const meta = (name, importer, ver, files) => ({ ver, importer, imported: true, uuid: uuid(name), files, subMetas: {}, userData: {} });
  write(path.join(out, SCENE + '.scene'), buildMeadowScopeScene());
  write(path.join(out, SCENE + '.scene.meta'), meta(SCENE, 'scene', '1.1.50', ['.json']));
  for (const script of [controllerFile, 'meadowScopeRules.ts', 'meadowScopeView.ts']) {
    write(path.join(project, 'assets/scripts', script + '.meta'), meta(script, 'typescript', '4.0.24', []));
  }
}
