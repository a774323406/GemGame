import { appendPreviewLobbyCard } from './lobby_card_style.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { SceneAuthor, compressUuid, copySubtree, ref, rgba, vec } from './feed_scene_authoring.mjs';
import { appendSceneGlobals, fitFeedResultOverlay } from './feed_result_layout.mjs';
import { BOW, LANE_EDGE, LANE_Y, MARBLE_COUNT, MARBLE_TARGET, MarbleBottleRound } from '../assets/scripts/marbleBottleRules.ts';

const SCENE = 'MarbleBottleFeedGameScene';
export function uuid(name) {
  const hex = crypto.createHash('sha256').update('GemGame/marbleBottle/' + name).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
export const SCENE_UUID = uuid(SCENE);
const art = name => uuid(name + '.png') + '@f9941';
const readScene = name => JSON.parse(fs.readFileSync('assets/gamescene/' + name + '.scene', 'utf8'));
const frame = path => JSON.parse(fs.readFileSync('assets/res/' + path + '.meta', 'utf8')).uuid + '@f9941';
const component = (objects, node, type) => objects[node]._components.find(r => objects[r.__id__].__type__ === type);
const child = (objects, node, name) => objects[node]._children.find(r => objects[r.__id__]._name === name).__id__;

export function buildMarbleBottleScene() {
  const base = readScene('BrickChopFeedGameScene');
  const food = readScene('FoodDeliveryFeedGameScene');
  const author = new SceneAuthor([], 'marbleBottle');
  const objects = author.objects;
  author.add({ ...structuredClone(base[0]), _name: SCENE });
  author.add({ ...structuredClone(base[1]), _name: SCENE, _id: SCENE_UUID, _children: [], _components: [], _globals: null });
  const screen = { w: 750, h: 1624 };
  const canvas = author.node('Canvas', 1, { ...screen, x: 375, y: 812 });
  author.widget(canvas, 45);
  const camera = copySubtree(base, author, canvas, 'Camera');
  author.component(canvas, 'cc.Canvas', { _cameraComponent: component(objects, camera, 'cc.Camera'), _alignCanvasWithScreen: true });

  const white = frame('foodDeliveryFeed/white.png');
  const background = author.sprite('Background', canvas, white, { ...screen, color: rgba(222, 210, 173) });
  author.widget(background, 45);
  const surface = author.node('TapSurface', canvas, screen);
  author.widget(surface, 45);
  const bottle = author.sprite('Bottle', canvas, art('bottle'), { y: 167, w: 100, h: 350 });
  const bow = author.sprite('Bow', canvas, art('bow'), {
    y: BOW.gripY, w: BOW.width, h: BOW.height, ay: 1 - BOW.gripInset / BOW.height,
  });
  const string = { y: BOW.stringY, w: BOW.halfSpan, h: 3, color: rgba(69, 47, 25) };
  const leftString = author.sprite('LeftString', canvas, white, { ...string, ax: 1 });
  const rightString = author.sprite('RightString', canvas, white, { ...string, ax: 0 });
  const arrow = author.sprite('Arrow', canvas, art('arrow'), { y: BOW.tipY, w: 38, h: 168, ay: 1 });
  const arrowOpacity = author.opacity(arrow);
  const releaseAudio = author.component(bow, 'cc.AudioSource', {
    _clip: { __uuid__: uuid('release.wav'), __expectedType__: 'cc.AudioClip' },
    _volume: .7, _loop: false, _playOnAwake: false,
  });
  const palette = ['marble-pink', 'marble-amber', 'marble-violet', 'marble-cyan', 'marble-red', 'marble'];
  const balls = Array.from({ length: MARBLE_COUNT }, (_, i) => {
    const x = MarbleBottleRound.previewX(i, 0);
    return author.sprite('Marble' + (i + 1), canvas, art(palette[i % palette.length]), {
      x, y: LANE_Y, w: 26, h: 26, active: Math.abs(x) <= LANE_EDGE,
    });
  });
  // The near edge of the opening overlaps marbles as they enter the neck.
  author.sprite('BottleLip', canvas, art('lip'), { y: 3, w: 52, h: 20 });

  const hud = author.node('HUD', canvas, screen);
  author.widget(hud, 45);
  const back = copySubtree(base, author, hud, 'BackButton');
  objects[back]._lpos = vec(-313, 669);
  const goal = author.label('Goal', hud, `射进${MARBLE_TARGET}颗弹珠`, {
    y: 584, w: 410, h: 62, size: 36, color: rgba(28, 21, 14), bold: false, outline: false,
  });
  author.widget(goal.node, 17, { _top: 197 });
  const slow = copySubtree(food, author, hud, 'SlowdownButton');
  objects[slow]._lpos = vec(0, -648);
  author.widget(slow, 20, { _bottom: 100 });
  const slowLabel = child(objects, slow, 'Label');
  objects[component(objects, slowLabel, 'cc.Label').__id__]._string = '减速';
  objects[component(objects, slowLabel, 'cc.UITransform').__id__]._contentSize.width = 100;

  const result = copySubtree(base, author, canvas, 'ResultOverlay');
  const panel = child(objects, result, 'ResultPanel');
  const resultLabel = name => component(objects, child(objects, panel, name), 'cc.Label');
  objects[resultLabel('Kicker').__id__]._string = '弹珠入瓶';
  objects[resultLabel('ResultDetail').__id__]._string = '本次入瓶 0/10';
  const replayCaption = child(objects, child(objects, panel, 'ReplayButton'), 'Caption');
  objects[component(objects, replayCaption, 'cc.Label').__id__]._string = '再玩一次';
  const pause = copySubtree(base, author, canvas, 'ExitConfirmation');
  for (const name of ['ContinueButton', 'ExitButton']) {
    const caption = child(objects, child(objects, pause, name), 'Caption');
    Object.assign(objects[component(objects, caption, 'cc.UITransform').__id__]._contentSize, { width: 420, height: 90 });
  }
  const button = (parent, name) => component(objects, child(objects, parent, name), 'cc.Button');
  author.component(canvas, compressUuid(uuid('marbleBottleFeedGameScene.ts')), {
    surface: ref(surface), bow: ref(bow), leftString: ref(leftString), rightString: ref(rightString),
    arrow: ref(arrowOpacity), releaseAudio: ref(releaseAudio), bottle: ref(bottle), balls: balls.map(ref), hud: ref(hud),
    resultOverlay: ref(result), exitOverlay: ref(pause), resultTitle: resultLabel('ResultTitle'), resultDetail: resultLabel('ResultDetail'),
    backButton: component(objects, back, 'cc.Button'), slowdownButton: component(objects, slow, 'cc.Button'),
    replayButton: button(panel, 'ReplayButton'), homeButton: button(panel, 'HomeButton'),
    continueButton: button(pause, 'ContinueButton'), exitButton: button(pause, 'ExitButton'),
  });
  objects[1]._globals = ref(appendSceneGlobals(base, objects));
  fitFeedResultOverlay(objects, SCENE);
  return objects;
}

export function appendMarbleBottleCard(objects) {
  appendPreviewLobbyCard(objects, 'marbleBottle', 'marbleBottleFeed/preview.jpg');
}
