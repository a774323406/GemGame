const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(projectRoot, file), 'utf8');
const scene = JSON.parse(read('assets/gamescene/NewMainScene.scene'));

const SCRIPT_TYPE = '1f91ddFDG1Lm7fHg+TF56kS';
const SCENE_UUID = 'e2f66be5-60ce-4ebc-90a4-d99841dd2b9a';
const BACKGROUND_FRAME = '7e26244b-852b-46ce-8b26-8d2d5c6aa1b4@f9941';
const PREVIEW_BORDER_FRAME = '75720185-3cba-42e9-bfa6-155295a8045a@f9941';

const object = ref => scene[ref.__id__];
const nodes = scene
  .map((entry, id) => ({ entry, id }))
  .filter(({ entry }) => entry.__type__ === 'cc.Node');
const nodeByName = name => nodes.find(({ entry }) => entry._name === name);
const component = (nodeId, type) => scene[nodeId]._components
  .map(object)
  .find(entry => entry.__type__ === type);

assert.equal(scene[0].__type__, 'cc.SceneAsset');
assert.equal(scene[0]._name, 'NewMainScene');
assert.equal(scene[1].__type__, 'cc.Scene');
assert.equal(scene[1]._id, SCENE_UUID);

for (const [index, entry] of scene.entries()) {
  const walk = value => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== 'object') return;
    if (Number.isInteger(value.__id__)) {
      assert(value.__id__ >= 0 && value.__id__ < scene.length,
        `invalid __id__ ${value.__id__} from object ${index}`);
      return;
    }
    Object.values(value).forEach(walk);
  };
  walk(entry);
}

const canvas = nodeByName('Canvas');
assert(canvas, 'Canvas is missing');
const background = nodeByName('LobbyBackground');
assert(background, 'LobbyBackground is missing');
const backgroundTransform = component(background.id, 'cc.UITransform');
const backgroundSprite = component(background.id, 'cc.Sprite');
const backgroundWidget = component(background.id, 'cc.Widget');
assert.deepEqual(
  [backgroundTransform._contentSize.width, backgroundTransform._contentSize.height],
  [750, 1624],
  'long-screen background must use its native 750x1624 size',
);
assert.equal(backgroundSprite._spriteFrame.__uuid__, BACKGROUND_FRAME);
assert.equal(backgroundSprite._sizeMode, 1, 'LobbyBackground must use editor Sprite Size Mode = TRIMMED');
assert.equal(backgroundSprite._isTrimmedMode, true, 'LobbyBackground trim must stay enabled');
assert.equal(backgroundWidget._alignFlags, 18, 'background must stay top-centered without stretch constraints');
assert.equal(backgroundWidget._top, 0);

const controller = component(canvas.id, SCRIPT_TYPE);
assert(controller, 'newMainScene controller is missing');

const gameListNode = nodeByName('GameList');
assert(gameListNode, 'GameList is missing');
const titlePlaque = nodes.find(({ entry }) =>
  entry._name === 'TitlePlaque' && entry._parent.__id__ === gameListNode.id);
assert(titlePlaque, 'top title plaque is missing');
assert.equal(titlePlaque.entry._lpos.x, 0, 'title must be centered on GameList');
const titleWidget = component(titlePlaque.id, 'cc.Widget');
assert.equal(titleWidget._alignFlags, 17, 'title must follow the responsive list top and horizontal center');
assert.equal(titleWidget._top, -166.554);

const gameListTransform = component(gameListNode.id, 'cc.UITransform');
const gameListWidget = component(gameListNode.id, 'cc.Widget');
assert.equal(gameListWidget._alignFlags, 21, 'GameList must use top, bottom and center Widget constraints');
assert(gameListWidget._top >= 0 && gameListWidget._bottom >= 0,
  'GameList must keep non-negative safe-area insets');
const baseListHeight = 1334 - gameListWidget._top - gameListWidget._bottom;
const tallListHeight = 1624 - gameListWidget._top - gameListWidget._bottom;
assert(Math.abs(gameListTransform._contentSize.height - tallListHeight) < 0.001,
  'serialized editor layout must match the 750x1624 target');
assert(Math.abs(tallListHeight - baseListHeight - 290) < 0.001,
  'GameList must gain the complete long-screen height');
const scrollView = component(gameListNode.id, 'cc.ScrollView');
assert(scrollView, 'GameList must use ScrollView');
assert.equal(scrollView.horizontal, false);
assert.equal(scrollView.vertical, true);
assert.equal(scrollView.cancelInnerEvents, true);
assert.equal(scrollView._horizontalScrollBar, null);
assert.equal(scrollView._verticalScrollBar, null);
assert(!nodeByName('ScrollBar'), 'the new lobby must not contain a scrollbar');

const view = nodeByName('View');
const viewWidget = component(view.id, 'cc.Widget');
assert.equal(view.entry._parent.__id__, gameListNode.id);
assert.equal(viewWidget._alignFlags, 45, 'ScrollView mask must stretch with GameList');

const content = nodeByName('Content');
assert(content, 'Content is missing');
assert.equal(scrollView._content.__id__, content.id);
const layout = component(content.id, 'cc.Layout');
assert(layout, 'Content must use Layout');
assert.equal(layout._layoutType, 3);
assert.equal(layout._constraint, 2);
assert.equal(layout._constraintNum, 2);

const expectedCardTitles = {
  PuzzleGameCard: '拼豆手作铺',
  FoodDeliveryCard: '小店送外卖',
  BrickChopCard: '夜市劈砖擂台',
  MarbleBottleCard: '街角弹珠摊',
  KnifeClimbCard: '小吃不落地',
  OrbitPeelCard: '果皮转转削',
  VeggieSliceCard: '薄片小厨',
  SnackPinchCard: '点心捏捏铺',
  IceFishingCard: '冰湖捕鱼',
  ProduceRangeCard: '果蔬打靶摊',
  SpiceDuelCard: '辣条对决',
  FruitDartCard: '飞镖射水果',
  MeadowScopeCard: '山野靶场',
  RhythmHammerCard: '节奏锤子',
  FlyingCanCard: '飞翔瓶子挑战',
  QuickCatchCard: '手速大挑战',
};
const expectedCards = Object.keys(expectedCardTitles);
const contentChildren = content.entry._children.map(object).map(node => node._name);
assert.deepEqual(contentChildren, expectedCards, 'game cards/order changed');
const contentTransform = component(content.id, 'cc.UITransform');
assert.equal(contentTransform._contentSize.height, 18 + Math.ceil(contentChildren.length / 2) * 294 - 26 + 14,
  'all two-column rows must be fully scrollable');
expectedCards.forEach((name, index) => {
  const { x, y } = nodeByName(name).entry._lpos;
  assert.deepEqual([x, y], [index % 2 ? 139 : -139, -152 - Math.floor(index / 2) * 294],
    `${name} must occupy its two-column slot without gaps`);
});

const buildSource = read('tools/build_new_main_scene.mjs');
const visibleStrings = scene
  .filter(item => typeof item?._string === 'string')
  .map(item => item._string);
for (const oldTitle of ['奶茶接接乐', '神箭手', '气球转盘', '庙会抓鸭摊', '进货叠叠高', '小猪补给站',
  '双鸭赶大集', '果冻解压铺', '乒乓颠球摊']) {
  assert(!visibleStrings.includes(oldTitle) && !buildSource.includes(`title: '${oldTitle}'`),
    `old lobby title remains: ${oldTitle}`);
}

const sharedStyleCards = expectedCards;
const artworkMasks = nodes.filter(({ entry }) => entry._name === 'ArtworkMask');
assert.equal(artworkMasks.length, sharedStyleCards.length, 'each shared-style card needs one artwork mask');
for (const { id } of artworkMasks) {
  const transform = component(id, 'cc.UITransform');
  assert.deepEqual(
    [transform._contentSize.width, transform._contentSize.height],
    [202, 164],
    'all artwork viewports must use the same size',
  );
}

const artworkOutlines = nodes.filter(({ entry }) => entry._name === 'ArtworkOutline');
assert.equal(artworkOutlines.length, sharedStyleCards.length, 'each shared-style card needs one artwork outline');
for (const { id } of artworkOutlines) {
  assert.equal(
    component(id, 'cc.Sprite')._spriteFrame.__uuid__,
    PREVIEW_BORDER_FRAME,
    'artwork outlines must not use a transparent rounded-corner texture',
  );
}

const buttonProperties = [
  'puzzleButton',
  'foodDeliveryButton',
  'brickChopButton',
  'marbleBottleButton',
  'knifeClimbButton',
  'orbitPeelButton',
  'veggieSliceButton',
  'snackPinchButton',
  'iceFishingButton',
  'produceRangeButton',
  'spiceDuelButton',
  'fruitDartButton',
  'meadowScopeButton',
  'rhythmHammerButton',
  'flyingCanButton',
  'quickCatchButton',
];
buttonProperties.forEach((property, index) => {
  const button = object(controller[property]);
  assert.equal(button.__type__, 'cc.Button', `${property} is not a Button`);
  assert.equal(scene[button.node.__id__]._name, expectedCards[index]);
});
const foodCard = nodeByName('FoodDeliveryCard');
const foodPlaque = foodCard.entry._children.map(object).find(child => child._name === 'TitlePlaque');
assert(foodPlaque, 'FoodDeliveryCard title plaque is missing');
const sharedTitleMeta = JSON.parse(read('assets/res/newMain/card_title_blank.png.meta'));
assert.equal(component(scene.indexOf(foodPlaque), 'cc.Sprite')._spriteFrame.__uuid__,
  `${sharedTitleMeta.uuid}@f9941`);
for (const cardName of sharedStyleCards) {
  const card = nodeByName(cardName);
  const plaque = card.entry._children.map(object).find(child => child._name === 'TitlePlaque');
  assert(plaque, `${cardName} title plaque is missing`);
  assert.equal(component(scene.indexOf(plaque), 'cc.Sprite')._spriteFrame.__uuid__, `${sharedTitleMeta.uuid}@f9941`);
  const labels = plaque._children.map(object).filter(child => component(scene.indexOf(child), 'cc.Label'));
  assert.equal(labels.length, 1, `${cardName} must have one shared title label`);
  const label = component(scene.indexOf(labels[0]), 'cc.Label');
  assert.equal(label._string, expectedCardTitles[cardName], `${cardName} must display its shop name`);
  assert.equal(label._fontSize, 30, `${cardName} title font must match the shared card style`);
  assert.deepEqual(label._outlineColor, { __type__: 'cc.Color', r: 67, g: 42, b: 31, a: 255 });
  assert.equal(label._outlineWidth, 3, `${cardName} title outline must match the shared card style`);
}
const foodMask = foodCard.entry._children.map(object).find(child => child._name === 'ArtworkMask');
const foodArtNames = foodMask._children.map(object).map(child => child._name);
assert.deepEqual(foodArtNames, ['Artwork', 'CourierPreview', 'OrderPreview']);
const meadowMask = nodeByName('MeadowScopeCard').entry._children.map(object).find(node => node._name === 'ArtworkMask');
const meadowArt = meadowMask._children.map(object).find(node => node._name === 'Artwork');
const meadowPreview = JSON.parse(read('assets/res/meadowScopeFeed/preview.jpg.meta')).subMetas.f9941.uuid;
assert.equal(component(scene.indexOf(meadowArt), 'cc.Sprite')._spriteFrame.__uuid__, meadowPreview);
for (const property of ['settingButton', 'shareButton', 'sidebarButton']) {
  assert.equal(object(controller[property]).__type__, 'cc.Button', `${property} is not bound`);
}
assert.equal(object(controller.shareRedDot)._name, 'ShareRedDot');
assert.equal(controller.gameList.__id__, scene.indexOf(scrollView));

const sceneMeta = JSON.parse(read('assets/gamescene/NewMainScene.scene.meta'));
assert.equal(sceneMeta.uuid, SCENE_UUID);
const backgroundMeta = JSON.parse(read('assets/res/newMain/main_lobby_background.jpg.meta'));
const backgroundFrame = backgroundMeta.subMetas.f9941.userData;
assert.deepEqual(
  [backgroundFrame.rawWidth, backgroundFrame.rawHeight],
  [750, 1624],
  'background import metadata must match the long-screen artwork',
);
const bundleSource = read('assets/scripts/framework/GameSceneBundle.ts');
assert(bundleSource.includes('Main = "NewMainScene"'));
assert(bundleSource.includes(`[GameSceneName.Main]: "${SCENE_UUID}"`));
for (const retiredScene of ['WhiteGooseFeedGameScene', 'MathExamFeedGameScene', 'MotoRaceGameScene', 'ClayPigeonGameScene', 'DriftFeedGameScene']) {
  assert(!bundleSource.includes(retiredScene), `${retiredScene} remains in the scene bundle`);
}
assert(!bundleSource.includes('LegacyMain'));

const controllerSource = read('assets/scripts/newMainScene.ts');
assert(controllerSource.includes('view.setDesignResolutionSize(750, 1624, ResolutionPolicy.FIXED_WIDTH)'), 'Lobby must reset fixed-width policy on cold start and return');
for (const retiredName of ['whiteGooseButton', 'mathExamButton', 'motoRaceButton', 'clayPigeonButton', 'driftButton',
  'duckGrabButton', 'truckStackButton', 'airdropRescueButton', 'juggleButton', 'ropeDuckButton', 'jellyCrushButton']) {
  assert(!Object.hasOwn(controller, retiredName), `${retiredName} remains in the serialized controller`);
  assert(!controllerSource.includes(retiredName), `${retiredName} remains in the lobby controller`);
}

const loadingSource = read('assets/scripts/loadScene.ts');
assert(loadingSource.includes('feedEntry?.sceneName ?? GameSceneName.Main'));
assert(!loadingSource.includes('FIRST_DIRECT_GAME_ENTRY_KEY'));
assert(!loadingSource.includes('首次启动直接进入关卡'));

const rasterFiles = fs.readdirSync(path.join(projectRoot, 'assets/res/newMain'))
  .filter(filename => /\.(?:png|jpe?g)$/i.test(filename));
const rasterBytes = rasterFiles.reduce((total, filename) =>
  total + fs.statSync(path.join(projectRoot, 'assets/res/newMain', filename)).size, 0);
assert(rasterBytes < 1024 * 1024, `new lobby images exceed 1 MiB: ${rasterBytes}`);

const previewFiles = rasterFiles.filter(filename => /^preview_.*\.jpg$/i.test(filename));
assert.deepEqual(previewFiles, ['preview_puzzle.jpg']);
for (const filename of previewFiles) {
  const meta = JSON.parse(read(`assets/res/newMain/${filename}.meta`));
  const frame = meta.subMetas.f9941.userData;
  assert.deepEqual(
    [frame.rawWidth, frame.rawHeight],
    [246, 198],
    `${filename} must use the common source size`,
  );
}

console.log(JSON.stringify({
  sceneObjects: scene.length,
  cards: expectedCards.length,
  columns: layout._constraintNum,
  scrollbars: 0,
  baseListHeight,
  tallListHeight,
  rasterBytes,
  legacyMainRemoved: true,
}, null, 2));
