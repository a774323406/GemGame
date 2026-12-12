// Node-side controller simulations and serialized scene checks, not a device preview.
// Run from the project root: node tools/test_feed_integration.cjs
const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const ts = require(process.env.NAIL_TEST_TYPESCRIPT_PATH ||
  '/Applications/Cocos/Creator/3.8.5/CocosCreator.app/Contents/Resources/app.asar.unpacked/node_modules/typescript');
const scripts = 'assets/scripts/';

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

function fixture() {
  let now = 1_700_000_000_000, nextTimer = 0, timers = [], busy = false, shown = 0, scheduled = 0;
  let state = { active: true, mode: 'acquisition', entered: false, exited: false, contentId: '', sceneReadyReported: true };
  let feedListener, firstTouches = 0;
  const animations = [];
  const game = new Emitter(), director = new Emitter();
  let currentScene = { name: 'BrickChopFeedGameScene', isValid: true };
  director.getScene = () => currentScene;
  const audio = new Proxy({}, { get: () => () => {} });
  const cc = {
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
      exports, console: { log() {}, warn() {}, error() {} },
      Date: class extends Date { static now() { return now; } },
      setTimeout(fn, delay) { const id = ++nextTimer; timers.push({ id, at: now + delay, fn }); return id; },
      clearTimeout(id) { timers = timers.filter(t => t.id !== id); },
      require(name) {
        if (name === 'cc') return cc;
        if (name.endsWith('FeedRevisitConfig')) return load('framework/Platform/FeedRevisitConfig.ts');
        if (name.endsWith('GameSceneBundle')) return load('framework/GameSceneBundle.ts');
        if (name.endsWith('ADController')) return load('framework/Platform/ADController.ts');
        if (name.endsWith('SdkUtils')) return { SdkUtils: sdk };
        if (name.endsWith('GameConfig')) return { GameConfig: { showAd: true } };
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
    const names = ['JuggleBallGameScene',
      'FoodDeliveryFeedGameScene',
      'BrickChopFeedGameScene', 'RopeDuckFeedGameScene', 'JellyCrushFeedGameScene', 'MarbleBottleFeedGameScene', 'KnifeClimbFeedGameScene', 'OrbitPeelFeedGameScene', 'VeggieSliceFeedGameScene', 'SnackPinchFeedGameScene',
      'IceFishingFeedGameScene', 'ProduceRangeFeedGameScene', 'SpiceDuelFeedGameScene', 'FruitDartFeedGameScene',
      'MeadowScopeFeedGameScene', 'RhythmHammerFeedGameScene'];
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
      if (name === 'JuggleBallGameScene') assert(component(overlay, 'cc.Sprite'), 'juggle dim must be an editor-visible sprite');
    }
  });
  test('new Content IDs route to the requested games; juggle selects the correct level', () => {
    const f = fixture();
    const config = f.load('framework/Platform/FeedRevisitConfig.ts');
    const loader = new (f.load('loadScene.ts').loadScene)();
    const juggle = new (f.load('juggleBallGameScene.ts').juggleBallGameScene)(); juggle.feedMode = true;
    const cases = [
      [config.FEED_JUGGLE_CONTENT_ID, 'JuggleBallGameScene', 1],
      [config.FEED_JUGGLE_LEVEL2_CONTENT_ID, 'JuggleBallGameScene', 2],
      [config.FEED_PUZZLE_LEVEL1_CONTENT_ID, 'GameScene'],
      [config.FEED_FOOD_DELIVERY_CONTENT_ID, 'FoodDeliveryFeedGameScene'],
      [config.FEED_BRICK_CHOP_CONTENT_ID, 'BrickChopFeedGameScene'],
      [config.FEED_ROPE_DUCK_CONTENT_ID, 'RopeDuckFeedGameScene'],
      [config.FEED_JELLY_CRUSH_CONTENT_ID, 'JellyCrushFeedGameScene'],
      [config.FEED_MARBLE_BOTTLE_CONTENT_ID, 'MarbleBottleFeedGameScene'],
      [config.FEED_ORBIT_PEEL_CONTENT_ID, 'OrbitPeelFeedGameScene'],
      [config.FEED_VEGGIE_SLICE_CONTENT_ID, 'VeggieSliceFeedGameScene'],
      [config.FEED_SNACK_PINCH_CONTENT_ID, 'SnackPinchFeedGameScene'],
      [config.FEED_KNIFE_CLIMB_CONTENT_ID, 'KnifeClimbFeedGameScene'],
      [config.FEED_RHYTHM_HAMMER_CONTENT_ID, 'RhythmHammerFeedGameScene'],
      [config.FEED_MEADOW_SCOPE_CONTENT_ID, 'MeadowScopeFeedGameScene'],
      [config.FEED_FRUIT_DART_CONTENT_ID, 'FruitDartFeedGameScene'],
      ['CONTENT16082560258', 'NewMainScene'],
      ['CONTENT14860954626', 'NewMainScene'],
    ];
    // Replaced primary and extra IDs must no longer launch the retired entry.
    for (const contentId of [
      'CONTENT17489819906','CONTENT17539465474','CONTENT17554025474','CONTENT17553720066','CONTENT17553409794',
      'CONTENT16964270594','CONTENT17318860802','CONTENT17597184258','CONTENT17584441090','CONTENT17584441346',
      'CONTENT16964270338','CONTENT17505945858','CONTENT17525452802',
      'CONTENT14960528898','CONTENT15271990018','CONTENT15383250178',
      'CONTENT15252968962','CONTENT15773045506','CONTENT15218705666',
      'CONTENT15687335682','CONTENT15441408514','CONTENT15644009218',
      'CONTENT15740648962','CONTENT15740674562',
      'CONTENT16249041666','CONTENT15825828354','CONTENT15960888834','CONTENT15936572162','CONTENT15897954818','CONTENT15927306754','CONTENT15927307010','CONTENT15825829378',
      'CONTENT15981329666','CONTENT16249091586','CONTENT16277328898','CONTENT16248468738','CONTENT16072604162',
    ]) {
      cases.push([contentId, 'NewMainScene']);
    }
    for (const [contentId, scene, level] of cases) {
      assert.equal(config.isConfiguredFeedAcquisitionContentId(contentId), scene !== 'NewMainScene', contentId);
      f.setState({ contentId }); assert.equal(loader.resolveFeedEntry().sceneName, scene, contentId);
      if (level) assert.equal(juggle.resolveEntryLevel(), level);
    }
    f.setState({ contentId: 'xx' });
    assert.equal(config.isConfiguredFeedAcquisitionContentId('xx'), false);
    assert.equal(loader.resolveFeedEntry().sceneName, 'NewMainScene', 'shared placeholder must not route');
    config.FEED_MARBLE_BOTTLE_CONTENT_ID = 'CONTENT_MARBLE_TEST';
    f.setState({ contentId: 'CONTENT_MARBLE_TEST' });
    assert.equal(loader.resolveFeedEntry().sceneName, 'MarbleBottleFeedGameScene');
    config.FEED_KNIFE_CLIMB_CONTENT_ID = 'CONTENT_KNIFE_TEST';
    f.setState({ contentId: 'CONTENT_KNIFE_TEST' });
    assert.equal(loader.resolveFeedEntry().sceneName, 'KnifeClimbFeedGameScene');
    config.FEED_ORBIT_PEEL_CONTENT_ID = 'CONTENT_PEEL_TEST';
    f.setState({ contentId: 'CONTENT_PEEL_TEST' });
    assert.equal(loader.resolveFeedEntry().sceneName, 'OrbitPeelFeedGameScene');
    config.FEED_VEGGIE_SLICE_CONTENT_ID = 'CONTENT_SLICE_TEST';
    f.setState({ contentId: 'CONTENT_SLICE_TEST' });
    assert.equal(loader.resolveFeedEntry().sceneName, 'VeggieSliceFeedGameScene');
    config.FEED_SNACK_PINCH_CONTENT_ID = 'CONTENT_PINCH_TEST';
    f.setState({ contentId: 'CONTENT_PINCH_TEST' });
    assert.equal(loader.resolveFeedEntry().sceneName, 'SnackPinchFeedGameScene');
    for (const [key, scene] of [
      ['FEED_ICE_FISHING_CONTENT_ID', 'IceFishingFeedGameScene'],
      ['FEED_PRODUCE_RANGE_CONTENT_ID', 'ProduceRangeFeedGameScene'],
      ['FEED_SPICE_DUEL_CONTENT_ID', 'SpiceDuelFeedGameScene'],
    ]) {
      const contentId = config[key] === 'xx' ? 'CONTENT_TEST_' + key : config[key];
      config[key] = contentId;
      f.setState({ contentId });
      assert(config.isConfiguredFeedAcquisitionContentId(contentId));
      assert.equal(loader.resolveFeedEntry().sceneName, scene);
    }
    f.setState({ contentId: 'unknown' }); assert.equal(loader.resolveFeedEntry().sceneName, 'NewMainScene');
    f.setState({ mode: 'revisit', contentId: 'CONTENT14868790274' }); assert.equal(loader.resolveFeedEntry().sceneName, 'NewMainScene');
  });
  test('juggle sprite dim is not painted over with a fixed-size Graphics rectangle', () => {
    const f = fixture(), g = new (f.load('juggleBallGameScene.ts').juggleBallGameScene)();
    const overlay = { getComponent: type => type === Sprite ? {} : null }; g.sceneResultOverlay = overlay;
    g.getGraphics = node => { assert.notEqual(node, overlay); return null; };
    g.drawSceneArtwork();
  });
  test('juggle results keep fullscreen content transparent and show explicit outcomes', () => {
    const f = fixture(), g = new (f.load('juggleBallGameScene.ts').juggleBallGameScene)();
    let clears = 0;
    const panel = { setScale(...values) { this.scale = values; }, getComponent: () => ({ clear() { clears++; } }) };
    g.sceneResultPanel = panel;
    g.sceneResultOverlay = { active: false, getComponent: type => type === Sprite ? {} : null };
    g.sceneResultTitle = {};
    g.sceneResultDetail = {};
    g.sceneResultActionLabel = {};
    g.sceneResultHomeButton = { node: { getComponent: type => type === Sprite ? {} : null } };
    g.getGraphics = node => { assert.notEqual(node, panel, 'result panel must never receive painted artwork'); assert.notEqual(node, g.sceneResultHomeButton.node, 'authored button artwork must not receive Graphics'); return null; };
    g.drawSceneArtwork();
    assert.equal(clears, 1);
    g.score = 12;
    g.showResult(false, '继续努力');
    assert.equal(g.sceneResultTitle.string, '挑战失败');
    assert.equal(g.sceneResultOverlay.active, true);
    assert.equal(g.sceneResultHomeButton.node.active, true);
    assert.deepEqual(panel.scale, [1, 1, 1]);
    assert(!f.animations.some(animation => animation.target === panel));
    g.showResult(true, '目标达成');
    assert.equal(g.sceneResultTitle.string, '挑战成功');
    assert.equal(g.sceneResultHomeButton.node.active, false);
  });
  for (const [name, run] of tests) { await run(); console.log('PASS ' + name); }
  console.log(`\n${tests.length} feed integration checks passed.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
