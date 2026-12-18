import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { EXTRA_SECONDS, QuickCatchRound, TARGET_COUNT } from '../assets/scripts/quickCatchRules.ts';
import { SceneAuthor, compressUuid, copySubtree, ref, rgba } from './feed_scene_authoring.mjs';
import { appendSceneGlobals, fitFeedResultOverlay } from './feed_result_layout.mjs';
import { appendPreviewLobbyCard } from './lobby_card_style.mjs';

const sceneName = 'QuickCatchFeedGameScene';
const scenePath = 'gamescene/' + sceneName + '.scene';
const asset = file => new URL('../assets/' + file, import.meta.url);
const read = file => JSON.parse(fs.readFileSync(asset(file), 'utf8'));
const meta = file => read('res/quickCatchFeed/' + file + '.meta');
const frame = file => meta(file).subMetas.f9941;
const clip = file => ({ __uuid__: meta(file).uuid, __expectedType__: 'cc.AudioClip' });
const screen = { w: 750, h: 1624 };
const unit = screen.w / 592;

export function buildQuickCatchScene() {
  const base = read('gamescene/ProduceRangeFeedGameScene.scene');
  const author = new SceneAuthor([], 'quickCatch');
  const objects = author.objects;
  const component = (node, type) => objects[node]._components.find(r => objects[r.__id__].__type__ === type);
  const child = (node, name) => objects[node]._children.find(r => objects[r.__id__]._name === name).__id__;
  const button = node => component(node, 'cc.Button');
  const label = node => component(node, 'cc.Label');
  const sprite = node => component(node, 'cc.Sprite');
  const picture = (name, parent, filename, options = {}) => {
    const { uuid, userData } = frame(filename + '.png');
    return author.sprite(name, parent, uuid, { w: userData.width * unit, h: userData.height * unit, ...options });
  };
  const sliced = (name, parent, uuid, options) => {
    const id = author.sprite(name, parent, uuid, options);
    objects[sprite(id).__id__]._type = 1;
    return id;
  };

  author.add({ ...structuredClone(base[0]), _name: sceneName });
  author.add({ ...structuredClone(base[1]), _name: sceneName, _id: read(scenePath + '.meta').uuid,
    _children: [], _components: [], _globals: null });
  const canvas = author.node('Canvas', 1, { ...screen, x: 375, y: 812 });
  author.widget(canvas, 45);
  const copy = name => copySubtree(base, author, canvas, name);
  const camera = copy('Camera');
  author.component(canvas, 'cc.Canvas', { _cameraComponent: component(camera, 'cc.Camera'), _alignCanvasWithScreen: true });
  const music = author.component(canvas, 'cc.AudioSource', {
    _clip: clip('pond-loop.mp3'), _volume: .59, _loop: true, _playOnAwake: false,
  });
  const sound = author.component(author.node('Effects', canvas), 'cc.AudioSource', {
    _clip: null, _volume: 1, _loop: false, _playOnAwake: false,
  });
  const water = author.sprite('Water', canvas, frame('water.jpg').uuid, screen);
  const beach = author.sprite('Beach', canvas, frame('beach.jpg').uuid, { ...screen, active: false });
  author.widget(water, 45);
  author.widget(beach, 45);

  // All orbit and reach distances share the pivot measured in the 592 × 1280 recording.
  const offset = .5 - 580 / 1280;
  const field = author.node('Playfield', canvas, { ...screen, y: offset * screen.h });
  author.widget(field, 18, { _verticalCenter: offset, _isAbsVerticalCenter: false });
  const basket = picture('Basket', field, 'basket', { y: -6 * unit });
  const pond = picture('Pond', field, 'pond', { y: -11 * unit, active: false });
  const animals = ['jellyfish', 'fish', 'frog', 'seahorse', 'crab'].map(file => ({
    __uuid__: frame(file + '.png').uuid, __expectedType__: 'cc.SpriteFrame',
  }));
  const round = new QuickCatchRound();
  const targets = Array.from({ length: TARGET_COUNT }, (_, i) => {
    const angle = round.angleAt(i) * Math.PI / 180;
    const node = picture('Target' + (i + 1), field, 'jellyfish', {
      x: -Math.sin(angle) * 296, y: -Math.cos(angle) * 296, sx: i >= 4 ? -1 : 1,
    });
    author.opacity(node);
    return sprite(node);
  });
  const reach = author.node('Reach', field, { y: -404 * unit, ay: 1, w: 168, h: 435 });
  const scoop = picture('Scoop', reach, 'scoop', { ay: 1 });
  const spear = picture('Spear', reach, 'spear', { ay: 1, active: false });
  const hand = picture('Hand', reach, 'hand', { ay: 1, x: 3, y: -20 * unit, active: false });
  const surface = author.node('PlaySurface', canvas, screen);
  author.widget(surface, 45);

  const hud = author.node('HUD', canvas, screen);
  author.widget(hud, 45);
  const header = author.node('Header', hud, { w: 750, h: 422, y: 812, ay: 1 });
  author.widget(header, 17);
  const back = picture('BackButton', hud, 'back', { x: -318, y: 668, w: 90, h: 92 });
  author.widget(back, 9, { _left: 12, _top: 98 / screen.h, _isAbsTop: false });
  author.button(back);
  const banner = sliced('TitleBanner', header, frame('banner.png').uuid, { y: -133, w: 506, h: 130 });
  const stage = author.label('Stage', banner, '第1关  手速大挑战', {
    w: 430, h: 86, size: 48, outlineWidth: 6, outlineColor: rgba(75, 42, 38),
  });
  const timerPlate = sliced('TimerPlate', header, frame('timer.png').uuid, { y: -198, w: 171, h: 51 });
  const timer = author.label('Time', timerPlate, '时间  60s', { w: 152, h: 43, size: 29, outline: false });
  const hintPlate = sliced('HintPlate', header, read('res/rhythmHammerFeed/hint.png.meta').subMetas.f9941.uuid,
    { y: -260, w: 356, h: 63 });
  const hint = author.label('Goal', hintPlate, '将所有水母捞进网兜', {
    w: 306, h: 48, size: 27, outlineColor: rgba(48, 32, 20), outlineWidth: 4,
  });
  const gold = { color: rgba(255, 215, 48), outlineWidth: 4, outlineColor: rgba(34, 25, 19), align: 0 };
  author.label('ScoreTitle', header, '当前得分', { ...gold, x: -244, y: -349, w: 185, h: 54, size: 36 });
  const score = author.label('Score', header, '0', { ...gold, x: -223, y: -398, w: 227, h: 56, size: 44 });
  const combo = author.label('Combo', header, '连击×2', {
    x: 222, y: -357, w: 230, h: 70, size: 44, outlineWidth: 5, active: false,
  });
  function power(name, x, iconName, caption, badgeName) {
    const id = sliced(name, hud, frame('button.png').uuid, { x, y: -669, w: 128, h: 126 });
    author.widget(id, 20, { _bottom: 80, _horizontalCenter: x });
    author.button(id);
    picture('Icon', id, iconName, { y: 12 });
    const text = author.label('Caption', id, caption, { y: -35, w: 112, h: 41, size: 27, outlineWidth: 4 });
    const badge = copySubtree(base, author, id, badgeName);
    return { button: button(id), caption: ref(text.component), badge: ref(badge) };
  }
  const slow = power('SlowdownButton', -155, 'slow', '减速', 'SlowdownAdBadge');
  const extra = power('AddTimeButton', 155, 'time', '加时', 'ExtraAdBadge');
  const result = copy('ResultOverlay');
  const panel = child(result, 'ResultPanel');
  const resultLabel = name => label(child(panel, name));
  const revive = child(panel, 'ReviveButton');
  const next = child(panel, 'NextButton');
  const replay = child(panel, 'ReplayButton');
  objects[resultLabel('Kicker').__id__]._string = '手速大挑战';
  objects[resultLabel('ResultTitle').__id__]._string = '挑战成功';
  objects[resultLabel('ResultDetail').__id__]._string = '水母全部入网';
  objects[label(child(revive, 'Caption')).__id__]._string = `复活 +${EXTRA_SECONDS}秒`;
  objects[revive]._active = false;
  objects[next]._active = true;
  const pause = copy('ExitConfirmation');
  const script = compressUuid(read('scripts/quickCatchFeedGameScene.ts.meta').uuid);
  author.component(canvas, script, {
    surface: ref(surface), water: ref(water), beach: ref(beach), field: ref(field),
    basket: ref(basket), pond: ref(pond), animals, targets, reach: ref(reach),
    scoop: ref(scoop), spear: ref(spear), hand: ref(hand),
    header: ref(header), stageLabel: ref(stage.component), timerLabel: ref(timer.component),
    goalLabel: ref(hint.component), scoreLabel: ref(score.component), comboLabel: ref(combo.component),
    slowButton: slow.button, slowCaption: slow.caption, slowBadge: slow.badge, timeButton: extra.button,
    backButton: button(back), pauseOverlay: ref(pause), continueButton: button(child(pause, 'ContinueButton')),
    exitButton: button(child(pause, 'ExitButton')), resultOverlay: ref(result),
    resultTitle: resultLabel('ResultTitle'), resultDetail: resultLabel('ResultDetail'),
    nextButton: button(next), reviveButton: button(revive), replayButton: button(replay),
    replayCaption: label(child(replay, 'Caption')), homeButton: button(child(panel, 'HomeButton')),
    music: ref(music), sound: ref(sound), reachClip: clip('reach.wav'), collectClip: clip('collect.wav'),
  });
  objects[1]._globals = ref(appendSceneGlobals(base, objects));
  fitFeedResultOverlay(objects, sceneName);
  return objects;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const write = (file, data) => fs.writeFileSync(asset(file), JSON.stringify(data, null, 2) + '\n');
  write(scenePath, buildQuickCatchScene());
  if (process.argv.includes('--lobby')) {
    const file = 'gamescene/NewMainScene.scene';
    const lobby = read(file);
    appendPreviewLobbyCard(lobby, 'quickCatch', 'quickCatchFeed/preview.jpg');
    write(file, lobby);
  }
}
