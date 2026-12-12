import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { SceneAuthor, compressUuid, copySubtree, ref, rgba, vec } from './feed_scene_authoring.mjs';
import { appendSceneGlobals, fitFeedResultOverlay } from './feed_result_layout.mjs';
import { appendPreviewLobbyCard } from './lobby_card_style.mjs';

const sceneName = 'RhythmHammerFeedGameScene';
const asset = name => new URL('../assets/' + name, import.meta.url);
const read = name => JSON.parse(fs.readFileSync(asset(name), 'utf8'));
const art = file => read('res/rhythmHammerFeed/' + file + '.meta').subMetas.f9941.uuid;
const clip = file => ({ __uuid__: read('res/rhythmHammerFeed/' + file + '.meta').uuid, __expectedType__: 'cc.AudioClip' });
const scenePath = 'gamescene/' + sceneName + '.scene';

export function buildRhythmHammerScene() {
  const base = read('gamescene/SpiceDuelFeedGameScene.scene');
  const slowSource = read('gamescene/MarbleBottleFeedGameScene.scene');
  const a = new SceneAuthor([], 'rhythmHammer');
  const o = a.objects;
  const uuid = read(scenePath + '.meta').uuid;
  const script = compressUuid(read('scripts/rhythmHammerFeedGameScene.ts.meta').uuid);
  const screen = { w: 750, h: 1624 };
  const component = (node, type) => o[node]._components.find(r => o[r.__id__].__type__ === type);
  const child = (node, name) => o[node]._children.find(r => o[r.__id__]._name === name).__id__;
  const label = node => component(node, 'cc.Label');
  const button = node => component(node, 'cc.Button');
  const sourceScale = screen.w / 592;
  const topAt = rawY => screen.h * (.5 - rawY / 1280);

  a.add({ ...structuredClone(base[0]), _name: sceneName });
  a.add({ ...structuredClone(base[1]), _name: sceneName, _id: uuid, _children: [], _components: [], _globals: null });
  const canvas = a.node('Canvas', 1, { ...screen, x: 375, y: 812 });
  a.widget(canvas, 45);
  const camera = copySubtree(base, a, canvas, 'Camera');
  a.component(canvas, 'cc.Canvas', { _cameraComponent: component(camera, 'cc.Camera'), _alignCanvasWithScreen: true });
  const sound = a.component(canvas, 'cc.AudioSource', { _clip: null, _volume: 1, _loop: false, _playOnAwake: false });

  const beach = a.sprite('Beach', canvas, art('beach.jpg'), screen);
  a.widget(beach, 45);
  const rail = a.node('NailRail', canvas, { w: 750, h: 400, y: topAt(852) });
  a.widget(rail, 18, { _verticalCenter: .5 - 852 / 1280, _isAbsVerticalCenter: false });
  const nailFrame = art('nail.png');
  const nailSlots = Array.from({ length: 5 }, (_, i) => ref(a.sprite('Nail' + (i + 1), rail, nailFrame, {
    x: -351 + 210 * i, y: (852 - 748) * sourceScale, w: 54 * sourceScale, h: 190 * sourceScale, ay: 1, active: i === 0,
  })));
  const plankFrame = art('plank.png');
  const planks = [0, -750].map((x, i) => ref(a.sprite('Plank' + (i + 1), rail, plankFrame, {
    x, w: 751, h: 50 * sourceScale, ay: 1,
  })));
  // The down pose is cut from the footage. Rotate about its original off-screen pivot.
  const hammerPivot = a.node('HammerPivot', rail, {
    x: (597.5 - 296) * sourceScale, y: (852 - 853.5) * sourceScale, w: 80, h: 80, rotation: -55,
  });
  a.sprite('Hammer', hammerPivot, art('hammer.png'), {
    x: (446 - 597.5) * sourceScale, y: (853.5 - 776.5) * sourceScale, w: 292 * sourceScale, h: 153 * sourceScale,
  });
  const surface = a.node('TapSurface', canvas, screen);
  a.widget(surface, 45);

  const hud = a.node('HUD', canvas, screen);
  a.widget(hud, 45);
  const topCenter = (node, y) => a.widget(node, 17, { _top: y / 1280, _isAbsTop: false });
  const sign = (name, file, rawY, w, h) => {
    const node = a.sprite(name, hud, art(file), { w, h, y: topAt(rawY) - h / 2 });
    o[component(node, 'cc.Sprite').__id__]._type = 1;
    topCenter(node, rawY);
    return node;
  };
  const ink = rgba(66, 43, 33);
  const banner = sign('TitlePlate', 'title.png', 54, 458, 110);
  a.label('GameTitle', banner, '节奏锤子', { w: 392, h: 80, size: 49, outlineColor: ink, outlineWidth: 6 });
  const hint = sign('HintPlate', 'hint.png', 180, 353, 61);
  a.label('TimingHint', hint, '对准钉帽落锤', { w: 315, h: 50, size: 32, outlineColor: ink, outlineWidth: 4 });
  const goal = a.sprite('GoalPlate', hud, art('goal.png'), { x: -281, y: topAt(268), w: 167, h: 88 });
  a.widget(goal, 9, { _left: 10, _top: 233 / 1280, _isAbsTop: false });
  a.label('GoalCaption', goal, '目标', { y: 48, w: 130, h: 52, size: 39, outlineColor: rgba(42, 87, 113), outlineWidth: 4 });
  const score = a.label('Score', goal, '0/18', { y: -6, w: 147, h: 56, size: 38, outlineColor: rgba(46, 81, 110), outlineWidth: 3 });
  const combo = a.label('Combo', hud, '连击{n}！', {
    x: -55, y: topAt(556), w: 460, h: 112, size: 76, rotation: 12, outlineColor: ink, outlineWidth: 6, active: false,
  });
  a.widget(combo.node, 18, { _horizontalCenter: -55, _verticalCenter: .5 - 556 / 1280, _isAbsVerticalCenter: false });
  const opacity = a.opacity(combo.node);
  const back = copySubtree(base, a, hud, 'BackButton');
  o[back]._lpos = vec(-313, 669);
  const slow = copySubtree(slowSource, a, hud, 'SlowdownButton');
  o[slow]._lpos = vec(0, -668);
  Object.assign(o[component(slow, 'cc.Widget').__id__], { _alignFlags: 20, _bottom: 80 });
  const slowLabel = child(slow, 'Label');
  o[label(slowLabel).__id__]._string = '降速';
  o[component(slowLabel, 'cc.UITransform').__id__]._contentSize.width = 108;
  const slowBadge = child(slow, 'SlowdownAdBadge');

  const result = copySubtree(base, a, canvas, 'ResultOverlay');
  const panel = child(result, 'ResultPanel');
  const resultLabel = name => label(child(panel, name));
  const revive = child(panel, 'ReviveButton');
  o[resultLabel('Kicker').__id__]._string = '节奏锤子';
  o[resultLabel('ResultDetail').__id__]._string = '本轮敲中 {hits}/{target} 枚\n最高连击 {combo}';
  o[label(child(revive, 'Caption')).__id__]._string = '复活';
  const pause = copySubtree(base, a, canvas, 'ExitConfirmation');
  a.component(canvas, script, {
    surface: ref(surface), beach: ref(beach), planks, nailSlots, hammerPivot: ref(hammerPivot),
    score: ref(score.component), combo: ref(combo.component), comboOpacity: ref(opacity), sound: ref(sound),
    hitClip: clip('strike.wav'), emptyClip: clip('empty.wav'),
    slowButton: button(slow), slowLabel: label(slowLabel), slowBadge: ref(slowBadge), backButton: button(back),
    pauseOverlay: ref(pause), pauseBack: button(child(pause, 'PauseBackButton')),
    continueButton: button(child(pause, 'ContinueButton')), exitButton: button(child(pause, 'ExitButton')),
    resultOverlay: ref(result), resultTitle: resultLabel('ResultTitle'), resultDetail: resultLabel('ResultDetail'),
    reviveButton: button(revive), replayButton: button(child(panel, 'ReplayButton')), homeButton: button(child(panel, 'HomeButton')),
    successTitle: '挑战成功', failureTitle: '挑战失败',
  });
  o[1]._globals = ref(appendSceneGlobals(base, o));
  fitFeedResultOverlay(o, sceneName);
  return o;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const write = (file, data) => fs.writeFileSync(asset(file), JSON.stringify(data, null, 2) + '\n');
  write(scenePath, buildRhythmHammerScene());
  if (process.argv.includes('--lobby')) {
    const file = 'gamescene/NewMainScene.scene';
    const lobby = read(file);
    appendPreviewLobbyCard(lobby, 'rhythmHammer', 'rhythmHammerFeed/preview.jpg');
    write(file, lobby);
  }
}
