import fs from 'node:fs';
import { SceneAuthor, compressUuid, copySubtree, ref, rgba, vec } from './feed_scene_authoring.mjs';
import { appendSceneGlobals, fitFeedResultOverlay } from './feed_result_layout.mjs';
import { lobbyCardTitles } from './lobby_card_style.mjs';

export const SCENE = 'SpiceDuelFeedGameScene';
export const SCENE_UUID = '0c79c729-8cb0-5511-a2c3-3aab35dc6a45';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const asset = name => read('assets/res/spiceDuelFeed/' + name + '.meta').uuid;
const art = name => asset(name) + '@f9941';
const component = (o, id, type) => o[id]._components.find(r => o[r.__id__].__type__ === type);
const child = (o, id, name) => o[id]._children.find(r => o[r.__id__]._name === name).__id__;

export function buildSpiceDuelScene() {
  const duck = read('assets/gamescene/DuckGrabFeedGameScene.scene');
  const airdrop = read('assets/gamescene/AirdropRescueFeedGameScene.scene');
  const a = new SceneAuthor([], 'spiceDuel'), o = a.objects;
  a.add({ ...structuredClone(duck[0]), _name: SCENE });
  a.add({ ...structuredClone(duck[1]), _name: SCENE, _id: SCENE_UUID, _children: [], _components: [], _globals: null });
  const screen = { w: 750, h: 1624 };
  const canvas = a.node('Canvas', 1, { ...screen, x: 375, y: 812 });
  a.widget(canvas, 45);
  const camera = copySubtree(duck, a, canvas, 'Camera');
  a.component(canvas, 'cc.Canvas', { _cameraComponent: component(o, camera, 'cc.Camera'), _alignCanvasWithScreen: true });
  const counter = a.sprite('SnackCounter', canvas, art('counter.jpg'), screen);
  a.widget(counter, 45);

  const board = a.node('SnackBagAndHands', canvas, { w: 750, h: 700, y: -24 });
  const bag = { x: -56, y: 38, ay: 1, w: 300, rotation: -7 };
  a.sprite('PouchRim', board, art('pouch-rim.png'), { ...bag, h: 25 });
  const tips = [111, 107, 94, 105, 93, 96, 84];
  const tilts = [-3, -6, -2, -8, -4, -6, -3];
  const strips = tips.map((y, i) => ref(a.sprite('Strip' + (i + 1), board, art('strip.png'), {
    x: bag.x + (i - 3) * 32, y, ay: 1, w: 25, h: 218, rotation: tilts[i],
  })));
  const pouch = a.sprite('PouchFront', board, art('pouch-front.png'), { ...bag, h: 460 });
  a.label('PacketPrint', board, '辣条', {
    x: -71, y: -85, rotation: bag.rotation, w: 225, h: 94, size: 62, color: rgba(63, 53, 48), outline: false,
  });

  // Each pose is authored around its pinch point; the cuff/arm continues out of frame.
  const hands = [], openPoses = [], pinchPoses = [], winPoses = [], turnArrows = [];
  function side(name, x, poses) {
    const hand = a.node(name, board, { x, y: 192, w: 340, h: 190 });
    const human = x > 0;
    hands.push(ref(hand));
    for (const [index, p] of poses.entries()) {
      const pose = a.node(['Open', 'Pinching', 'ThumbsUp'][index], hand, { w: 340, h: 190, active: index === 0 });
      a.sprite('Forearm', pose, art(human ? 'player-forearm.png' : 'robot-forearm.png'), {
        x: human ? p.w * (1 - p.ax) - 12 : -p.w * p.ax + 10, y: p.tailY,
        w: 285, h: p.tailH, ax: human ? 0 : 1,
      });
      a.sprite('Hand', pose, art(p.file), { w: p.w, h: p.h, ax: p.ax, ay: p.ay });
      [openPoses, pinchPoses, winPoses][index].push(ref(pose));
    }
    const open = poses[0];
    const arrow = a.label('TurnArrow', hand, '▼', {
      x: human ? 90 : -77, y: open.h * (1 - open.ay) + 22, w: 38, h: 32,
      size: 24, color: rgba(33, 132, 80), outline: false, active: human,
    });
    turnArrows.push(ref(arrow.node));
  }
  side('PlayerHand', 157, [
    { file: 'hand-open.png', w: 366, h: 144, ax: .15, ay: .164, tailY: 76, tailH: 70 },
    { file: 'hand-pinch.png', w: 351, h: 134, ax: .032, ay: .10, tailY: 59, tailH: 70 },
    { file: 'hand-win.png', w: 340, h: 193, ax: .12, ay: .27, tailY: 1, tailH: 77 },
  ]);
  side('MechanicalHand', -201, [
    { file: 'robot-open.png', w: 343, h: 154, ax: .807, ay: .14, tailY: 76, tailH: 70 },
    { file: 'robot-pinch.png', w: 303, h: 139, ax: .964, ay: .122, tailY: 54, tailH: 70 },
    { file: 'robot-win.png', w: 309, h: 199, ax: .928, ay: .31, tailY: 1, tailH: 81 },
  ]);
  const pullSound = a.component(board, 'cc.AudioSource', {
    _clip: { __uuid__: asset('pull.mp3'), __expectedType__: 'cc.AudioClip' }, _loop: false, _playOnAwake: false, _volume: 1,
  });

  const hud = a.node('HUD', canvas, screen);
  a.widget(hud, 45);
  const ink = rgba(52, 44, 40), cream = rgba(255, 252, 237);
  const label = (name, parent, text, opts) => a.label(name, parent, text, { color: ink, outline: false, ...opts });
  const back = copySubtree(duck, a, hud, 'BackButton');
  const rule = label('Rule', hud, '拿到最后一根辣条就赢', { y: 400, w: 665, h: 69, size: 40 });
  a.widget(rule.node, 18, { _verticalCenter: .25, _isAbsVerticalCenter: false });
  const controls = a.node('TakeControls', hud, { w: 180, h: 264, x: 256, y: -209 });
  a.widget(controls, 34, { _right: 29, _verticalCenter: -.129, _isAbsVerticalCenter: false });
  const takeButtons = [], takeOpacity = [];
  for (const [i, title] of ['拿一根', '拿两根'].entries()) {
    const button = a.sprite(i ? 'TakeTwoButton' : 'TakeOneButton', controls, art('choice.png'), {
      y: i ? -30 : 63, w: 176, h: 72,
    });
    label('Caption', button, title, { y: 1, w: 150, h: 55, size: 33, color: cream, outline: true, outlineColor: rgba(128, 74, 24), outlineWidth: 1.5 });
    takeOpacity.push(ref(a.opacity(button)));
    takeButtons.push(ref(a.button(button)));
  }

  const stepUndo = copySubtree(duck, a, hud, 'SlowdownButton');
  o[stepUndo]._name = 'StepUndoButton';
  o[component(o, stepUndo, 'cc.Sprite').__id__]._spriteFrame.__uuid__ = art('step-undo.png');
  const caption = child(o, stepUndo, 'Label');
  o[caption]._name = 'Caption';
  o[component(o, caption, 'cc.Label').__id__]._string = '反悔';
  o[child(o, stepUndo, 'SlowdownAdBadge')]._name = 'StepUndoAdBadge';
  // Keep the badge below the pouch on short screens and the control above the bottom inset.
  const undoTop = .865;
  const undoHeight = o[component(o, stepUndo, 'cc.UITransform').__id__]._contentSize.height;
  o[stepUndo]._lpos = vec(0, screen.h * (.5 - undoTop) - undoHeight / 2);
  Object.assign(o[component(o, stepUndo, 'cc.Widget').__id__], {
    _alignFlags: 17, _top: undoTop, _isAbsTop: false, _bottom: 0,
  });
  const stepUndoButton = component(o, stepUndo, 'cc.Button').__id__;
  const stepUndoOpacity = a.opacity(stepUndo);
  o[stepUndoButton]._interactable = false;
  o[stepUndoOpacity]._opacity = 145;

  const result = copySubtree(airdrop, a, canvas, 'ResultOverlay');
  const panel = child(o, result, 'ResultPanel');
  const resultLabel = name => component(o, child(o, panel, name), 'cc.Label');
  const button = node => component(o, node, 'cc.Button');
  const undo = child(o, panel, 'ReviveButton');
  o[component(o, child(o, undo, 'Caption'), 'cc.Label').__id__]._string = '悔棋';
  o[resultLabel('Kicker').__id__]._string = '辣条对决';
  o[resultLabel('ResultTitle').__id__]._string = '挑战成功';
  o[resultLabel('ResultDetail').__id__]._string = '你拿到了最后一根辣条';
  const pause = copySubtree(duck, a, canvas, 'ExitConfirmation');
  const pauseBack = copySubtree(duck, a, pause, 'BackButton');
  o[pauseBack]._name = 'PauseBackButton';
  const script = read('assets/scripts/spiceDuelFeedGameScene.ts.meta').uuid;
  a.component(canvas, compressUuid(script), {
    counter: ref(counter), pouchFront: ref(pouch), strips, hands, openPoses, pinchPoses, winPoses, pullSound: ref(pullSound),
    hud: ref(hud), turnArrows, takeButtons, takeOpacity, backButton: button(back),
    stepUndoButton: ref(stepUndoButton), stepUndoOpacity: ref(stepUndoOpacity),
    exitOverlay: ref(pause), pauseBack: button(pauseBack), continueButton: button(child(o, pause, 'ContinueButton')),
    exitButton: button(child(o, pause, 'ExitButton')), resultOverlay: ref(result),
    resultTitle: resultLabel('ResultTitle'), resultDetail: resultLabel('ResultDetail'), undoButton: button(undo),
    replayButton: button(child(o, panel, 'ReplayButton')), homeButton: button(child(o, panel, 'HomeButton')),
    winDetail: '你拿到了最后一根辣条', loseDetail: '机械手拿到了最后一根辣条',
  });
  o[1]._globals = ref(appendSceneGlobals(duck, o));
  fitFeedResultOverlay(o, SCENE);
  return o;
}

export function appendSpiceDuelCard(o) {
  const controller = o.find(item => item.gameList && item.puzzleButton);
  const contentId = o[controller.gameList.__id__]._content.__id__;
  const children = o[contentId]._children;
  let card = children.find(r => o[r.__id__]._name === 'SpiceDuelCard')?.__id__;
  const layout = o[component(o, contentId, 'cc.Layout').__id__];
  const rowHeight = layout._cellSize.height + layout._spacingY;
  if (card === undefined) {
    const first = o[children[0].__id__]._lpos, index = children.length;
    card = copySubtree(o, new SceneAuthor(o, 'spiceDuelLobby'), contentId, 'TruckStackCard');
    o[card]._name = 'SpiceDuelCard';
    o[card]._lpos = vec(first.x + index % layout._constraintNum * (layout._cellSize.width + layout._spacingX),
      first.y - Math.floor(index / layout._constraintNum) * rowHeight);
  }
  const artNode = child(o, child(o, card, 'ArtworkMask'), 'Artwork');
  o[component(o, artNode, 'cc.Sprite').__id__]._spriteFrame = { __uuid__: art('preview.jpg'), __expectedType__: 'cc.SpriteFrame' };
  const titleNode = child(o, child(o, card, 'TitlePlaque'), 'GameName');
  o[component(o, titleNode, 'cc.Label').__id__]._string = lobbyCardTitles.SpiceDuelCard;
  controller.spiceDuelButton = component(o, card, 'cc.Button');
  o[component(o, contentId, 'cc.UITransform').__id__]._contentSize.height =
    layout._paddingTop + Math.ceil(children.length / layout._constraintNum) * rowHeight - layout._spacingY + layout._paddingBottom;
}
