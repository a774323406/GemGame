import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { appendSceneGlobals, fitFeedResultOverlay } from './feed_result_layout.mjs';
import { SceneAuthor, compressUuid, copySubtree, ref, rgba, vec } from './feed_scene_authoring.mjs';

export const SCENE = 'IceFishingFeedGameScene';
const gameTitle = '冰湖捕鱼';

export function uuid(name) {
  const hex = createHash('sha256').update('GemGame/iceFishing/' + name).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
export const SCENE_UUID = uuid(SCENE);

const art = name => uuid(name) + '@f9941';
const read = relative => JSON.parse(fs.readFileSync(new URL('../assets/' + relative, import.meta.url), 'utf8'));
const sharedFrame = path => read('res/' + path + '.meta').uuid + '@f9941';
const component = (objects, node, type) => objects[node]._components.find(r => objects[r.__id__].__type__ === type);
const child = (objects, node, name) => objects[node]._children.find(r => objects[r.__id__]._name === name).__id__;

// X is measured from the horizontal center, depth from the top of the painted lake.
// Entries within each school occupy different depths along a possible cast.
const schools = [
  [[-.33, .478], [-.25, .508], [-.30, .542]],
  [[.29, .445], [.22, .478], [.26, .522]],
  [[.045, .568], [-.025, .607], [.065, .646]],
  [[-.28, .674], [-.21, .717], [-.31, .763]],
  [[.32, .701], [.235, .747], [.29, .797]],
];

export function buildIceFishingScene() {
  const duck = read('gamescene/DuckGrabFeedGameScene.scene');
  const author = new SceneAuthor([], 'iceFishing');
  const objects = author.objects;
  author.add({ ...structuredClone(duck[0]), _name: SCENE });
  author.add({ ...structuredClone(duck[1]), _name: SCENE, _id: SCENE_UUID, _children: [], _components: [], _globals: null });
  const screen = { w: 750, h: 1624 };
  const canvas = author.node('Canvas', 1, { ...screen, x: screen.w / 2, y: screen.h / 2 });
  author.widget(canvas, 45);
  const camera = copySubtree(duck, author, canvas, 'Camera');
  const comp = (node, type) => component(objects, node, type);
  author.component(canvas, 'cc.Canvas', { _cameraComponent: comp(camera, 'cc.Camera'), _alignCanvasWithScreen: true });
  const sfx = author.component(canvas, 'cc.AudioSource', { _clip: null, _volume: 1, _loop: false, _playOnAwake: false });

  const lake = author.sprite('Lake', canvas, art('lake.jpg'), screen);
  author.widget(lake, 45);
  const surface = author.node('TapSurface', canvas, screen);
  author.widget(surface, 45);
  const field = author.node('FishingField', canvas, screen);
  author.widget(field, 45);
  const graphicsLayer = name => {
    const node = author.node(name, field, screen);
    author.widget(node, 45);
    return ref(author.component(node, 'cc.Graphics'));
  };
  const line = graphicsLayer('FishingLine');
  const fishNodes = [];
  for (const school of schools) {
    for (const [x, depth] of school) {
      const fish = author.sprite('Fish' + String(fishNodes.length + 1).padStart(2, '0'), field, art('fish.png'), {
        x: x * screen.w, y: (.5 - depth) * screen.h, w: 136, h: 74,
      });
      fishNodes.push(ref(fish));
    }
  }
  // The snowbank meets the water 40% down the painting.
  const fork = author.sprite('Fork', field, art('fork.png'), { y: .10 * screen.h - 52, w: 48, h: 115, ay: 0 });
  const effects = graphicsLayer('SplashEffects');
  const teal = rgba(22, 59, 69), ivory = rgba(255, 245, 218);
  const catchLabel = author.label('CatchLabel', field, '', {
    w: 320, h: 82, size: 40, color: ivory, outlineColor: teal, outlineWidth: 4,
  });

  const hud = author.node('HUD', canvas, screen);
  author.widget(hud, 45);
  const ink = rgba(42, 53, 68);
  const label = (name, parent, value, options) => author.label(name, parent, value, {
    color: rgba(), outlineColor: ink, outlineWidth: 4, ...options,
  });

  const headerY = screen.h / 2 - 143;
  const stage = label('Stage', hud, '第1关', { y: headerY, w: 296, h: 82, size: 54, outlineWidth: 6 });
  author.widget(stage.node, 17, { _top: 102 });
  const back = copySubtree(duck, author, hud, 'BackButton');
  objects[back]._lpos = vec(-313, headerY);

  const shoreScore = author.node('ShoreScore', hud, { x: -267, y: .222 * screen.h, w: 164, h: 110 });
  author.widget(shoreScore, 10, { _left: 26, _verticalCenter: .222, _isAbsVerticalCenter: false });
  label('ScoreCaption', shoreScore, '当前得分', {
    y: 30, w: 164, h: 47, size: 30, align: 0, color: rgba(255, 234, 152), outlineWidth: 5,
  });
  const score = label('Score', shoreScore, '0', {
    y: -23, w: 164, h: 68, size: 55, align: 0, color: rgba(255, 211, 66), outlineWidth: 5,
  });

  const board = author.sprite('CatchBoard', hud, art('catch-board.png'), {
    x: 259, y: .23 * screen.h, w: 176, h: 80,
  });
  author.widget(board, 34, { _right: 28, _verticalCenter: .23, _isAbsVerticalCenter: false });
  author.sprite('FishIcon', board, art('fish.png'), { x: -33, y: 1, w: 74, h: 74 * 74 / 136 });
  const fishCount = label('FishCount', board, '×15', {
    x: 37, y: 1, w: 74, h: 52, size: 35, color: rgba(85, 59, 38), outline: false,
  });
  // Stretch the slim shafts with the shore while preserving the metal tip proportions.
  const rackTop = .32, rackBottom = .61;
  const rackHeight = (1 - rackTop - rackBottom) * screen.h;
  const rack = author.node('RemainingCasts', hud, {
    x: 259, y: (rackBottom - rackTop) * screen.h / 2, w: 150, h: rackHeight,
  });
  author.widget(rack, 37, { _right: 41, _top: rackTop, _bottom: rackBottom, _isAbsTop: false, _isAbsBottom: false });
  const shaftFrame = sharedFrame('foodDeliveryFeed/white.png');
  const tipHeight = 35, shaftInset = tipHeight - 5;
  const castIcons = [];
  for (const [i, x] of [-50, -25, 0, 25, 50].entries()) {
    const icon = author.node('CastIcon' + (i + 1), rack, { x, w: 20, h: rackHeight });
    author.widget(icon, 21, { _horizontalCenter: x });
    const shaft = author.sprite('Shaft', icon, shaftFrame, {
      y: shaftInset / 2, w: 4, h: rackHeight - shaftInset, color: rgba(38, 63, 86),
    });
    author.widget(shaft, 21, { _bottom: shaftInset });
    const tip = author.sprite('ForkTip', icon, art('fork.png'), {
      y: -rackHeight / 2, w: tipHeight * 48 / 115, h: tipHeight, ay: 0,
    });
    author.widget(tip, 20);
    castIcons.push(ref(icon));
  }

  const hint = label('Hint', hud, '等鱼对齐再出叉', {
    y: headerY - 62, w: 260, h: 42, size: 27, outlineColor: ink, outlineWidth: 3,
  });
  author.widget(hint.node, 17, { _top: 184 });
  const slow = copySubtree(duck, author, hud, 'SlowdownButton');
  objects[slow]._lpos = vec(0, -screen.h / 2 + 144);
  Object.assign(objects[comp(slow, 'cc.Widget').__id__], { _alignFlags: 20, _bottom: 80 });
  const slowCaption = child(objects, slow, 'Label');
  Object.assign(objects[comp(slowCaption, 'cc.Label').__id__], { _string: '减速', _enableWrapText: false, _overflow: 2 });
  objects[comp(slowCaption, 'cc.UITransform').__id__]._contentSize.width = 106;

  const result = copySubtree(read('gamescene/KnifeClimbFeedGameScene.scene'), author, canvas, 'ResultOverlay');
  const panel = child(objects, result, 'ResultPanel');
  const panelLabel = name => comp(child(objects, panel, name), 'cc.Label');
  const next = child(objects, panel, 'NextButton');
  const revive = child(objects, panel, 'ReviveButton');
  objects[panelLabel('Kicker').__id__]._string = gameTitle;
  objects[panelLabel('ResultTitle').__id__]._string = '挑战成功';
  objects[panelLabel('ResultDetail').__id__]._string = '已捕获 15/15 条鱼';
  objects[comp(child(objects, revive, 'Caption'), 'cc.Label').__id__]._string = '复活 +2叉';
  objects[next]._active = true;
  objects[revive]._active = false;
  const pause = copySubtree(duck, author, canvas, 'ExitConfirmation');
  const button = node => comp(node, 'cc.Button');
  const clips = ['cast.wav', 'catch.wav', 'haul.wav'].map(name => ({ __uuid__: uuid(name), __expectedType__: 'cc.AudioClip' }));
  author.component(canvas, compressUuid(uuid('iceFishingFeedGameScene.ts')), {
    surface: ref(surface), field: ref(field), fishNodes, fork: ref(fork), line, effects, catchLabel: ref(catchLabel.component),
    hint: ref(hint.node), hud: ref(hud), stageLabel: ref(stage.component), fishLabel: ref(fishCount.component),
    castIcons, scoreLabel: ref(score.component), slowButton: button(slow), backButton: button(back),
    exitOverlay: ref(pause), continueButton: button(child(objects, pause, 'ContinueButton')), exitButton: button(child(objects, pause, 'ExitButton')),
    resultOverlay: ref(result), resultTitle: panelLabel('ResultTitle'), resultDetail: panelLabel('ResultDetail'),
    nextButton: button(next), reviveButton: button(revive), replayButton: button(child(objects, panel, 'ReplayButton')),
    homeButton: button(child(objects, panel, 'HomeButton')), sfx: ref(sfx), clips,
  });
  objects[1]._globals = ref(appendSceneGlobals(duck, objects));
  fitFeedResultOverlay(objects, SCENE);
  return objects;
}

export function appendIceFishingCard(objects) {
  const controller = objects.find(o => o.gameList && o.puzzleButton);
  const content = objects[controller.gameList.__id__]._content.__id__;
  const children = objects[content]._children;
  const layout = objects[component(objects, content, 'cc.Layout').__id__];
  const rowHeight = layout._cellSize.height + layout._spacingY;
  let card = children.find(r => objects[r.__id__]._name === 'IceFishingCard')?.__id__;
  if (card === undefined) {
    const index = children.length;
    const origin = objects[children[0].__id__]._lpos;
    const author = new SceneAuthor(objects, 'iceFishingLobby');
    card = copySubtree(objects, author, content, 'TruckStackCard');
    objects[card]._name = 'IceFishingCard';
    objects[card]._lpos = vec(
      origin.x + (index % layout._constraintNum) * (layout._cellSize.width + layout._spacingX),
      origin.y - Math.floor(index / layout._constraintNum) * rowHeight,
    );
  }
  const artwork = child(objects, child(objects, card, 'ArtworkMask'), 'Artwork');
  objects[component(objects, artwork, 'cc.Sprite').__id__]._spriteFrame = { __uuid__: art('preview.jpg'), __expectedType__: 'cc.SpriteFrame' };
  const title = child(objects, child(objects, card, 'TitlePlaque'), 'GameName');
  objects[component(objects, title, 'cc.Label').__id__]._string = gameTitle;
  controller.iceFishingButton = component(objects, card, 'cc.Button');
  const rows = Math.ceil(children.length / layout._constraintNum);
  objects[component(objects, content, 'cc.UITransform').__id__]._contentSize.height =
    layout._paddingTop + rows * rowHeight - layout._spacingY + layout._paddingBottom;
}
