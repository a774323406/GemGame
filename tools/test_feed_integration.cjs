// Node-side controller simulations and serialized scene checks, not a device preview.
// Run from the project root: node tools/test_feed_integration.cjs
const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const ts = require(process.env.NAIL_TEST_TYPESCRIPT_PATH ||
  '/Applications/Cocos/Creator/3.8.5/CocosCreator.app/Contents/Resources/app.asar.unpacked/node_modules/typescript');
const scripts = 'assets/scripts/';
const feedIds = JSON.parse(fs.readFileSync('assets/res/config.json', 'utf8'));

class Emitter {
  listeners = [];
  on(type, fn, owner) { this.listeners.push({ type, fn, owner }); }
  off(type, fn, owner) { this.listeners = this.listeners.filter(x => x.type !== type || x.fn !== fn || x.owner !== owner); }
  emit(type, ...args) { for (const x of [...this.listeners]) if (x.type === type) x.fn.apply(x.owner, args); }
}
class Vec3 {
  constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); }
  clone() { return new Vec3(this.x, this.y, this.z); }
  static ONE = new Vec3(1, 1, 1);
}
class Component { unscheduleAllCallbacks() {} }
class Sprite {}
class UITransform {}
class UIOpacity {}

function fixture({ query, remoteJson, storage = new Map() } = {}) {
  let now = 1_700_000_000_000, nextTimer = 0, timers = [], busy = false, shown = 0, scheduled = 0;
  let state = { active: true, mode: 'acquisition', entered: false, exited: false, contentId: '', sceneReadyReported: true };
  let feedListener, firstTouches = 0;
  const animations = [];
  const game = new Emitter(), director = new Emitter();
  let currentScene = { name: 'DuckGrabFeedGameScene', isValid: true };
  director.getScene = () => currentScene;
  const audio = new Proxy({}, { get: () => () => {} });
  const cc = {
    sys: { localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) } },
    _decorator: { ccclass: () => type => type, property: () => () => {} },
    Component, Sprite, UITransform, UIOpacity, Vec3, Color: class {},
    Node: class { static EventType = { TOUCH_START: 'touch-start' }; },
    Button: class { static EventType = { CLICK: 'click' }; },
    input: new Emitter(), Input: { EventType: { TOUCH_START: 'touch-start' } },
    game, director, Game: { EVENT_HIDE: 'hide', EVENT_SHOW: 'show' },
    Director: { EVENT_AFTER_SCENE_LAUNCH: 'scene-launched' },
    tween(target) {
      const chain = { to(duration, values) { animations.push({ target, duration, values }); return chain; }, start() { return chain; } };
      return chain;
    },
    Tween: { stopAllByTarget() {} },
  };
  const sdk = {
    EVENT_AD_PAUSE_CHANGED: 'ad-pause',
    EVENT_INTERSTITIAL_ENDED: 'interstitial-ended',
    isFullscreenAdBusy: () => busy,
    isRewardedVideoBusy: () => busy,
    showInterstitialAd(close, fail, onShown) { shown++; onShown(); close(); return true; },
  };
  const feed = {
    getState: () => state, isActive: () => state.active, getContentId: () => state.contentId,
    removeListener() { feedListener = null; },
    completeSession() { state = { ...state, active: false, entered: false }; },
    activateFromFirstTouch() {
      firstTouches++; state = { ...state, entered: true, exited: false }; feedListener?.(state);
    },
  };
  const cache = {};
  function load(file) {
    if (cache[file]) return cache[file];
    const exports = {}; cache[file] = exports;
    const code = ts.transpileModule(fs.readFileSync(scripts + file, 'utf8'), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators: true,
    } }).outputText;
    vm.runInNewContext(code, {
      exports, console: { log() {}, info() {}, warn() {}, error() {} },
      Date: class extends Date { static now() { return now; } },
      setTimeout(fn, delay) { const id = ++nextTimer; timers.push({ id, at: now + delay, fn }); return id; },
      clearTimeout(id) { timers = timers.filter(t => t.id !== id); },
      require(name) {
        if (name === 'cc') return cc;
        if (name.endsWith('EnvTool')) return { EnvTool: {
          isByteDanceMiniGame: () => true,
          getMiniGameApi: () => ({ getLaunchOptionsSync: () => ({ query }) }),
        } };
        if (name.endsWith('ResourceManager')) return { ResourceManager: { ins: {
          loadRemoteJson: remoteJson, loadBundleJson: async () => feedIds,
        } } };
        if (name.endsWith('FeedConfigMgr')) return load('framework/Platform/FeedConfigMgr.ts');
        if (name.endsWith('FeedRevisitConfig')) return load('framework/Platform/FeedRevisitConfig.ts');
        if (name.endsWith('GameSceneBundle')) return load('framework/GameSceneBundle.ts');
        if (name.endsWith('ADController')) return load('framework/Platform/ADController.ts');
        if (name.endsWith('SdkUtils')) return { SdkUtils: sdk };
        if (name.endsWith('GameConfig')) return { GameConfig: {
          showAd: true, isRemoteConfig: !!remoteJson, cdnOrigin: 'https://example.com', remoteConfigPath: 'config.json',
        } };
        if (query && name.endsWith('FeedAcquisitionService')) return load('framework/Platform/FeedAcquisitionService.ts');
        if (name.endsWith('FeedAcquisitionService')) return { FeedAcquisitionService: feed };
        if (name.endsWith('AudioManager')) return { default: audio };
        if (name.endsWith('gamePrefabMgr')) return { default: {}, soundName: {}, uiName: {} };
        if (name.endsWith('PlayData')) return { default: { Instance: { ispause: false } } };
        return {};
      },
    });
    return exports;
  }
  const adc = load('framework/Platform/ADController.ts').adc;
  const schedule = adc.scheduleFeedEntryInterstitial.bind(adc);
  adc.scheduleFeedEntryInterstitial = callback => { scheduled++; schedule(callback); };
  function advance(seconds) {
    const end = now + seconds * 1000;
    while (true) {
      timers.sort((a, b) => a.at - b.at || a.id - b.id);
      if (!timers.length || timers[0].at > end) break;
      const timer = timers.shift(); now = timer.at; timer.fn();
    }
    now = end;
  }
  return {
    load, advance, adc, game, director, animations, cc,
    shown: () => shown, scheduled: () => scheduled, firstTouches: () => firstTouches,
    destroyScene() { currentScene = null; },
    setState(value) { state = { ...state, ...value }; },
    enter() { state = { ...state, entered: true, exited: false }; feedListener?.(state); },
    exit() { state = { ...state, entered: false, exited: true }; feedListener?.(state); },
    busy(value) { busy = value; },
  };
}

async function main() {
  const tests = [];
  const test = (name, fn) => tests.push([name, fn]);
  test('all remaining result overlays/dims stretch to Canvas and block input', async () => {
    const { fitFeedResultOverlay, appendSceneGlobals } = await import('./feed_result_layout.mjs');
    const names = [
      'DuckGrabFeedGameScene',
      'FoodDeliveryFeedGameScene',
      'BrickChopFeedGameScene',
      'MarbleBottleFeedGameScene',
      'KnifeClimbFeedGameScene',
      'OrbitPeelFeedGameScene',
      'SnackPinchFeedGameScene',
      'IceFishingFeedGameScene',
      'ProduceRangeFeedGameScene',
      'SpiceDuelFeedGameScene',
    ];
    for (const name of names) {
      const data = JSON.parse(fs.readFileSync(`assets/gamescene/${name}.scene`, 'utf8'));
      const component = (node, type) => node._components.map(ref => data[ref.__id__]).find(x => x.__type__ === type);
      const overlay = data.find(x => x.__type__ === 'cc.Node' && x._name === 'ResultOverlay');
      assert.equal(data[overlay._parent.__id__]._name, 'Canvas');
      assert(component(overlay, 'cc.BlockInputEvents'));
      const layers = [overlay, ...overlay._children.map(ref => data[ref.__id__]).filter(x => /^(ResultDim|ResultDimBackground|DimBackground)$/.test(x._name))];
      for (const node of layers) {
        const widget = component(node, 'cc.Widget');
        assert(widget?._enabled, name + '/' + node._name);
        assert.equal(widget._alignFlags, 45); assert.equal(widget._alignMode, 2); assert.equal(widget._target, null);
        for (const side of ['_left', '_right', '_top', '_bottom']) assert.equal(widget[side], 0);
        assert.equal(node._lscale.x, 1); assert.equal(node._lscale.y, 1);
        for (const [width, height] of [[750, 1334], [750, 1624], [750, 1800], [1024, 1366]]) {
          assert.equal(width - widget._left - widget._right, width);
          assert.equal(height - widget._top - widget._bottom, height);
        }
      }
      const before = JSON.stringify(data); fitFeedResultOverlay(data, name); assert.equal(JSON.stringify(data), before, 'layout migration must be idempotent');
      const globals = []; appendSceneGlobals(data, globals);
      assert(!globals.some(x => /Widget|Sprite|BlockInput/.test(x.__type__)), 'scene generation must not copy trailing UI as globals');
      const ids = data.filter(x => x._id).map(x => x._id); assert.equal(new Set(ids).size, ids.length);
      function refs(value) {
        if (!value || typeof value !== 'object') return;
        if ('__id__' in value) assert(data[value.__id__], `${name}: invalid reference`);
        for (const child of Object.values(value)) refs(child);
      }
      refs(data);
    }
  });
  test('the fixed duck ID works directly and retired IDs return to the lobby', () => {
    const f = fixture();
    const config = f.load('framework/Platform/FeedRevisitConfig.ts');
    const loader = new (f.load('loadScene.ts').loadScene)();
    const cases = [
      ['CONTENT17564162818', 'DuckGrabFeedGameScene'],
      ['CONTENT14860954626', 'NewMainScene'],
      ['CONTENT17553413890', 'NewMainScene'],
    ];
    // Replaced primary and extra IDs must no longer launch the retired entry.
    for (const contentId of [
      'CONTENT17566929922', 'CONTENT14759731202', 'CONTENT17564163074', 'CONTENT17567696898',
      'CONTENT17604403714', 'CONTENT17566930178', 'CONTENT17566930434',
      'CONTENT14960528898','CONTENT15271990018','CONTENT15383250178',
      'CONTENT15252968962','CONTENT15773045506','CONTENT15218705666',
      'CONTENT15687335682','CONTENT15441408514','CONTENT15644009218',
      'CONTENT15740648962','CONTENT15740674562',
      'CONTENT16249041666','CONTENT15825828354','CONTENT15960888834','CONTENT15936572162','CONTENT15897954818','CONTENT15927306754','CONTENT15927307010','CONTENT15825829378',
      'CONTENT15981329666','CONTENT16249091586','CONTENT16277328898','CONTENT16248468738','CONTENT16072604162',
    ]) cases.push([contentId, 'NewMainScene']);
    for (const [contentId, scene] of cases) {
      assert.equal(config.isFixedFeedAcquisitionContentId(contentId), scene !== 'NewMainScene', contentId);
      f.setState({ contentId }); assert.equal(loader.resolveFeedEntry().sceneName, scene, contentId);
    }
    f.setState({ contentId: 'xx' });
    assert.equal(loader.resolveFeedEntry().sceneName, 'NewMainScene', 'shared placeholder must not route');
    f.setState({ mode: 'revisit', contentId: 'CONTENT14868790274' });
    assert.equal(loader.resolveFeedEntry().sceneName, 'NewMainScene');
  });
  test('both variants of all ten entries use the configured scenes', async () => {
    const scenes = {
      heart: 'GameScene', brickChop: 'BrickChopFeedGameScene', foodDelivery: 'FoodDeliveryFeedGameScene',
      knifeClimb: 'KnifeClimbFeedGameScene', marbleBottle: 'MarbleBottleFeedGameScene',
      snackPinch: 'SnackPinchFeedGameScene', orbitPeel: 'OrbitPeelFeedGameScene',
      spiceDuel: 'SpiceDuelFeedGameScene', produceRange: 'ProduceRangeFeedGameScene',
      iceFishing: 'IceFishingFeedGameScene',
    };
    const f = fixture();
    const { FeedConfigMgr } = f.load('framework/Platform/FeedConfigMgr.ts');
    const loader = new (f.load('loadScene.ts').loadScene)();
    const { entries, source } = await FeedConfigMgr.load();
    assert.equal(source, 'local');
    assert.equal(entries.size, 20);
    assert(!entries.has('CONTENT17553413890'));
    for (const [key, scene] of Object.entries(scenes)) {
      for (const variant of ['old', 'new']) {
        const contentId = feedIds[key][variant];
        f.setState({ contentId, configEntry: null });
        assert.equal(loader.resolveFeedEntry().sceneName, 'NewMainScene', 'no hardcoded fallback');
        const configEntry = entries.get(contentId);
        assert.equal(configEntry.key, key);
        assert.equal(configEntry.variant, variant);
        f.setState({ configEntry });
        assert.equal(loader.resolveFeedEntry().sceneName, scene, contentId);
      }
    }
  });
  test('a remote ID change is shared by preload and routing, with validated fallback', async () => {
    const storage = new Map();
    const changed = { ...feedIds, heart: { old: '', new: 'CONTENT_CHANGED' } };
    async function launch(query, data) {
      let requests = 0;
      const f = fixture({ query, storage, remoteJson: async () => { requests++; return data; } });
      const { FeedAcquisitionService: service } = f.load('framework/Platform/FeedAcquisitionService.ts');
      service.beginStartup();
      const config = await service.loadEntryConfig();
      service.resolveConfiguredEntry(config);
      const loader = new (f.load('loadScene.ts').loadScene)();
      return [requests, config?.source, loader.resolveFeedEntry().sceneName];
    }
    const query = { feed_game_content_id: changed.heart.new };
    assert.deepEqual(await launch(query, changed), [1, 'remote', 'GameScene']);
    assert.deepEqual(await launch({ feed_game_content_id: feedIds.heart.old }, changed), [1, 'remote', 'NewMainScene']);
    const conflict = { ...changed, foodDelivery: changed.heart };
    const marked = { ...query, feed_game_scene: 0, feed_game_channel: 2 };
    assert.deepEqual(await launch(marked, conflict), [1, 'cache', 'GameScene']);
    storage.clear();
    assert.deepEqual(await launch({ ...marked, feed_game_content_id: feedIds.heart.new }, {}), [1, 'local', 'GameScene']);
    assert.deepEqual(await launch({ feed_game_content_id: 'CONTENT17564162818' }, changed), [0, undefined, 'DuckGrabFeedGameScene']);
    assert.deepEqual(await launch({ ...query, feed_game_channel: 1 }, changed), [0, undefined, 'NewMainScene']);
    assert.deepEqual(await launch({ ...query, feed_game_scene: 3, feed_game_channel: 1 }, changed), [0, undefined, 'NewMainScene']);
  });
  for (const [name, run] of tests) { await run(); console.log('PASS ' + name); }
  console.log(`\n${tests.length} feed integration checks passed.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
