// Node-side entry simulations; never requests a real Douyin feed or loads Cocos assets.
// Run from the project root: node tools/test_food_delivery_integration.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require(process.env.FOOD_DELIVERY_TEST_TYPESCRIPT_PATH ||
  '/Applications/Cocos/Creator/3.8.5/CocosCreator.app/Contents/Resources/app.asar.unpacked/node_modules/typescript');

const scripts = path.join(__dirname, '../assets/scripts');

class Emitter {
  constructor() { this.listeners = []; }
  on(type, fn, owner) { this.listeners.push({ type, fn, owner }); }
  off(type, fn, owner) {
    this.listeners = this.listeners.filter(item =>
      item.type !== type || item.fn !== fn || item.owner !== owner);
  }
  emit(type, ...args) {
    for (const item of [...this.listeners]) {
      if (item.type === type) item.fn.apply(item.owner, args);
    }
  }
}

function fixture() {
  const game = new Emitter();
  const feed = {
    active: true,
    state: { active: true, mode: 'acquisition', contentId: '' },
    getState() { return this.state; },
    isActive() { return this.active; },
    init() {},
  };
  class Component {}
  class Button { static EventType = { CLICK: 'click' }; }
  class Node { static EventType = { TOUCH_END: 'touch-end' }; }
  class ScrollView {}
  const cc = {
    _decorator: {
      ccclass: () => type => type,
      property: () => () => {},
    },
    assetManager: { getBundle: () => null, removeBundle() {}, loadAny() {} },
    director: { runScene() {} },
    SceneAsset: class {}, Component, Button, Node, ScrollView,
    Label: class {}, ProgressBar: class {}, UITransform: class {}, Color: class {},
    HorizontalTextAlignment: { CENTER: 1 },
    view: { setDesignResolutionSize() {} },
    ResolutionPolicy: { FIXED_WIDTH: 1 },
    game,
    Game: { EVENT_SHOW: 'show' },
  };
  const sidebar = {
    addListener() {}, removeListener() {}, init() {},
    checkAvailability: async () => {},
  };
  const cache = {};
  function load(file) {
    if (cache[file]) return cache[file];
    const exports = {};
    cache[file] = exports;
    const source = fs.readFileSync(path.join(scripts, file), 'utf8');
    const code = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        experimentalDecorators: true,
      },
    }).outputText;
    vm.runInNewContext(code, {
      exports,
      console: { log() {}, warn() {}, error() {} },
      require(name) {
        if (name === 'cc') return cc;
        if (name.endsWith('GameSceneBundle')) return load('framework/GameSceneBundle.ts');
        if (name.endsWith('FeedRevisitConfig')) return load('framework/Platform/FeedRevisitConfig.ts');
        if (name.endsWith('FeedAcquisitionService')) {
          return { FeedAcquisitionService: feed, FeedDirectPlayMode: {} };
        }
        if (name.endsWith('ResourceManager')) {
          return { ResourceManager: { ins: { loadBundle: async () => ({}), removeBundle() {} } } };
        }
        if (name.endsWith('SidebarRewardService')) return { SidebarRewardService: sidebar };
        if (name.endsWith('ShareRewardService')) {
          return { ShareRewardService: {
            refreshDailyState() {}, isHomeRewardAvailable: () => false,
            claimHomeMagicReward: () => false,
          } };
        }
        if (name.endsWith('ToolInventory')) {
          return { ToolInventory: { MAX_COUNT: 3, getCount: () => 0 } };
        }
        if (name.endsWith('AudioManager')) return { default: { setSoundEvent() {}, playDefaultBgm() {} } };
        if (name.endsWith('UIManager')) return { default: { instance: null } };
        if (name.endsWith('GameConfig')) return { GameConfig: {} };
        if (name.endsWith('gamePrefabMgr')) {
          return { default: { Instance: {} }, uiName: {}, soundName: {} };
        }
        if (name.endsWith('SdkUtils')) return { SdkUtils: { requireSDK() {}, share: async () => false } };
        if (name.endsWith('ADController')) return { adc: { initialize() {} } };
        return {};
      },
      setInterval: () => 1,
      clearInterval() {},
      setTimeout(fn) { fn(); return 1; },
      clearTimeout() {},
    });
    return exports;
  }
  return { load, feed, Button };
}

async function main() {
  const f = fixture();
  const config = f.load('framework/Platform/FeedRevisitConfig.ts');
  const sceneBundle = f.load('framework/GameSceneBundle.ts');
  const loader = new (f.load('loadScene.ts').loadScene)();

  f.feed.state.contentId = config.FEED_FOOD_DELIVERY_CONTENT_ID;
  assert.equal(loader.resolveFeedEntry().sceneName, 'FoodDeliveryFeedGameScene');
  f.feed.state.contentId = 'UNKNOWN_CONTENT_ID';
  assert.equal(loader.resolveFeedEntry().sceneName, 'NewMainScene',
    'an unknown Content ID must return to the lobby');

  const { appendFoodDeliveryCard } = await import('./food_delivery_authoring.mjs');
  const menuScene = JSON.parse(fs.readFileSync(
    path.join(__dirname, '../assets/gamescene/NewMainScene.scene'), 'utf8'));
  const nodeId = name => menuScene.findIndex(item => item?.__type__ === 'cc.Node' && item._name === name);
  const contentId = nodeId('Content');
  const content = menuScene[contentId];
  const transformId = content._components
    .map(reference => reference.__id__)
    .find(id => menuScene[id].__type__ === 'cc.UITransform');
  const controllerId = menuScene.findIndex(item =>
    item?.puzzleButton && item?.duckGrabButton && item?.gameList);
  assert(content._children.some(ref => menuScene[ref.__id__]._name === 'FoodDeliveryCard'),
    'the formal scene must serialize the food-delivery card');
  // Simulate the two-card lobby while keeping forward references from its card labels valid.
  content._children = content._children.slice(0, 2);
  menuScene[transformId]._contentSize.height = 888;
  delete menuScene[controllerId].foodDeliveryButton;
  const originalLength = menuScene.length;
  const allowedMutations = new Set([contentId, transformId, controllerId]);
  const untouchedBefore = menuScene.slice(0, originalLength).map((item, id) =>
    allowedMutations.has(id) ? null : JSON.stringify(item));

  const buttonId = appendFoodDeliveryCard(menuScene);
  assert(buttonId >= originalLength, 'homepage append must return the new serialized Button index');
  assert.equal(menuScene[buttonId].__type__, 'cc.Button');
  assert.equal(content._children.length, 3);
  const cardId = content._children.at(-1).__id__;
  assert.equal(menuScene[cardId]._name, 'FoodDeliveryCard');
  assert.deepEqual(
    [menuScene[cardId]._lpos.x, menuScene[cardId]._lpos.y],
    [-139, -446],
    'the third card must start the second row without moving existing cards',
  );
  assert.equal(menuScene[transformId]._contentSize.height, 594);
  assert.equal(menuScene[controllerId].foodDeliveryButton.__id__, buttonId);
  const titlePlaqueId = menuScene[cardId]._children
    .map(reference => reference.__id__)
    .find(id => menuScene[id]?._name === 'TitlePlaque');
  const titleSpriteId = menuScene[titlePlaqueId]._components
    .map(reference => reference.__id__)
    .find(id => menuScene[id]?.__type__ === 'cc.Sprite');
  assert.equal(
    menuScene[titleSpriteId]._spriteFrame.__uuid__,
    'e625bd7b-cbf1-4b43-9552-b13edb0bc4f4@f9941',
    'the homepage card must use the shared blank title plaque',
  );
  assert.equal(menuScene[titlePlaqueId]._children.length, 1);
  const titleNode = menuScene[menuScene[titlePlaqueId]._children[0].__id__];
  const titleLabel = titleNode._components.map(ref => menuScene[ref.__id__])
    .find(component => component.__type__ === 'cc.Label');
  assert.equal(titleLabel._string, '小店送外卖');
  const courierPreviewId = menuScene.findIndex((item, id) =>
    id >= originalLength && item?.__type__ === 'cc.Node' && item._name === 'CourierPreview');
  const courierPreviewTransform = menuScene[menuScene[courierPreviewId]._components
    .map(reference => reference.__id__)
    .find(id => menuScene[id].__type__ === 'cc.UITransform')];
  assert.deepEqual(
    [courierPreviewTransform._contentSize.width, courierPreviewTransform._contentSize.height],
    [96, 101],
    'the homepage courier preview must preserve the rider artwork aspect ratio',
  );
  for (let id = 0; id < originalLength; id += 1) {
    if (!allowedMutations.has(id)) {
      assert.equal(JSON.stringify(menuScene[id]), untouchedBefore[id],
        `existing serialized object ${id} changed while appending the card`);
    }
  }
  const appendedLength = menuScene.length;
  assert.equal(appendFoodDeliveryCard(menuScene), buttonId,
    'rebuilding an already-migrated scene must return the existing button');
  assert.equal(menuScene.length, appendedLength, 'homepage migration must be idempotent');
  assert.equal(menuScene[menuScene[titlePlaqueId]._children[0].__id__], titleNode,
    'rebuilding the card must keep its editable shop name');

  const requests = [];
  let rejectNext = true;
  sceneBundle.GameSceneBundle.loadScene = async sceneName => {
    requests.push(sceneName);
    if (rejectNext) {
      rejectNext = false;
      throw new Error('simulated scene load failure');
    }
  };
  const buttonNode = new Emitter();
  buttonNode.isValid = true;
  const button = { node: buttonNode, interactable: true };
  const menu = new (f.load('newMainScene.ts').newMainScene)();
  menu.node = { isValid: true };
  menu.foodDeliveryButton = button;
  menu.onLoad();
  buttonNode.emit(f.Button.EventType.CLICK);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(button.interactable, true, 'failed navigation must unlock the new button');
  buttonNode.emit(f.Button.EventType.CLICK);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests, ['FoodDeliveryFeedGameScene', 'FoodDeliveryFeedGameScene']);
  menu.onDestroy();

  console.log('Food delivery entry integration checks passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
