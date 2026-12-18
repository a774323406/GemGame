// Offline API/controller simulation; does not call Douyin or modify player data.
// Run from the project root: node tools/test_feed_revisit_disabled.cjs
const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const ts = require(process.env.NAIL_TEST_TYPESCRIPT_PATH ||
  '/Applications/Cocos/Creator/3.8.5/CocosCreator.app/Contents/Resources/app.asar.unpacked/node_modules/typescript');

function fixture(enabledOverride, contentIdOverride, launchOptions) {
  const calls = [], warnings = [], storage = new Map(), cache = {};
  const noop = () => {};
  const cc = {
    _decorator: { ccclass: () => type => type, property: () => noop },
    Component: class { scheduleOnce(callback) { callback(); } },
    Button: class { static EventType = { CLICK: 'click' }; },
    Node: class { static EventType = { TOUCH_END: 'touch-end' }; },
    game: { on: noop }, Game: { EVENT_SHOW: 'show' },
    sys: { localStorage: {
      getItem(key) { calls.push('storage.get'); return storage.get(key) ?? null; },
      setItem(key, value) { calls.push('storage.set'); storage.set(key, value); },
      removeItem(key) { calls.push('storage.remove'); storage.delete(key); },
    } },
  };
  const api = {
    login(options) { calls.push('login'); options.success({ isLogin: true }); },
    checkFeedSubscribeStatus(options) { calls.push('checkFeedSubscribeStatus'); options.success({ status: false }); },
    requestFeedSubscribe(options) { calls.push('requestFeedSubscribe'); options.success({ success: true }); },
    storeFeedData(options) { calls.push(['storeFeedData', options.contentID]); options.success(); },
    getEnvInfoSync() { return { microapp: { envType: 'production' } }; },
    getLaunchOptionsSync() {
      return launchOptions || { scene: '103041', query: {
        feed_game_scene: '0', feed_game_channel: '2', feed_game_content_id: 'CONTENT14868790274',
      } };
    },
    onFeedStatusChange: noop,
    reportScene(options) { calls.push(['reportScene', options.sceneId]); options.success(); },
  };
  const env = {
    isByteDanceMiniGame() { calls.push('checkEnvironment'); return true; },
    getMiniGameApi() { calls.push('getApi'); return api; },
  };
  function load(file) {
    if (cache[file]) return cache[file];
    const exports = {}; cache[file] = exports;
    const code = ts.transpileModule(fs.readFileSync('assets/scripts/' + file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators: true },
    }).outputText;
    vm.runInNewContext(code, {
      exports, setTimeout, clearTimeout,
      console: { log: noop, warn: (...args) => warnings.push(args), error: (...args) => warnings.push(args) },
      require(name) {
        if (name === 'cc') return cc;
        if (name.endsWith('EnvTool')) return { EnvTool: env };
        if (name.endsWith('FeedRevisitConfig')) return load('framework/Platform/FeedRevisitConfig.ts');
        if (name.endsWith('FeedAcquisitionService')) return load('framework/Platform/FeedAcquisitionService.ts');
        if (name.endsWith('AudioManager')) return { default: { setSoundEvent: noop, playDefaultBgm: noop } };
        if (name.endsWith('FeedRevisitService')) return load('framework/Platform/FeedRevisitService.ts');
        if (name.endsWith('SidebarRewardService')) return { SidebarRewardService: {
          addListener: noop, init: noop, checkAvailability: noop,
        } };
        if (name.endsWith('ShareRewardService')) return { ShareRewardService: { refreshDailyState: noop } };
        return {};
      },
    });
    if (file.endsWith('FeedRevisitConfig.ts') && enabledOverride !== undefined) {
      exports.FEED_REVISIT_ENABLED = enabledOverride;
      if (contentIdOverride !== undefined) exports.FEED_REVISIT_CONTENT_ID = contentIdOverride;
    }
    return exports;
  }
  return { load, calls, warnings, storage };
}

async function main() {
  const tests = [];
  const test = (name, run) => tests.push([name, run]);
  test('checked-in configuration disables revisit without changing acquisition IDs', () => {
    const f = fixture(), config = f.load('framework/Platform/FeedRevisitConfig.ts');
    assert.equal(config.FEED_REVISIT_ENABLED, false);
    assert.equal(config.FEED_SHOOTING_CONTENT_ID, undefined, 'retired bottle feed must not be registered');
    assert.equal(config.FEED_REVISIT_CONTENT_ID, '', 'retired revisit ID must be cleared');
    assert.equal(config.FEED_NAIL_HAMMER_CONTENT_ID, undefined, 'retired nail feed must not be registered');
    assert.equal(config.FEED_DUCK_GRAB_CONTENT_ID, 'CONTENT17564162818');
    const entries = JSON.parse(fs.readFileSync('assets/res/config.json', 'utf8'));
    for (const { old, new: next } of Object.values(entries)) {
      assert.equal(config.isFixedFeedAcquisitionContentId(old), false);
      assert.equal(config.isFixedFeedAcquisitionContentId(next), false);
    }
  });
  test('repeated home initialization makes no revisit API or storage calls', async () => {
    const f = fixture(), service = f.load('framework/Platform/FeedRevisitService.ts').FeedRevisitService;
    assert.equal(service.isEnabled(), false);
    for (let i = 0; i < 3; i++) {
      const result = await service.initialize();
      assert.equal(result.available, false);
      assert.equal(result.shouldShowSubscribeEntry, false);
    }
    assert.deepEqual(f.calls, []); assert.deepEqual(f.warnings, []);
  });
  test('old subscribe/settlement/reward entry points are silent no-ops even with cached state', async () => {
    const f = fixture(), service = f.load('framework/Platform/FeedRevisitService.ts').FeedRevisitService;
    service.loggedIn = true; service.subscribed = true;
    f.storage.set('gem_sort_feed_revisit_content_id_v1', 'CONTENT14389313538');
    f.storage.set('gem_sort_feed_revisit_ready_at_v1', '1900000000000');
    const before = [...f.storage];
    assert.equal(await service.requestSubscribeFromUserGesture(), 'disabled');
    assert.equal(await service.ensureImportantEventScheduled(), false);
    service.scheduleNextImportantEvent();
    service.scheduleNextImportantEvent('CONTENT14256097026');
    service.scheduleNextImportantEvent('CONTENT14389313538');
    assert.equal(service.claimChallengeReward('CONTENT14389313538', JSON.stringify({
      event: 'shooting_bottle_challenge', readyAt: 1900000000000,
    })), false);
    await Promise.resolve();
    assert.deepEqual(f.calls, []); assert.deepEqual(f.warnings, []);
    assert.deepEqual([...f.storage], before);
  });
  test('acquisition launch and 7001 scene-ready reporting still work while revisit is off', () => {
    const f = fixture(), service = f.load('framework/Platform/FeedAcquisitionService.ts').FeedAcquisitionService;
    const state = service.getState();
    assert.equal(state.active, true); assert.equal(state.mode, 'acquisition');
    assert.equal(state.contentId, 'CONTENT14868790274');
    service.reportSceneReady(); service.reportSceneReady();
    assert.deepEqual(f.calls.filter(Array.isArray), [['reportScene', 7001]]);
    assert.deepEqual(f.warnings, []);
  });
  test('feed markers still activate when a new preview uses another scene and encoded query data', () => {
    const { snackPinch } = JSON.parse(fs.readFileSync('assets/res/config.json', 'utf8'));
    const f = fixture(undefined, undefined, {
      scene: '999999',
      query: `feed_game_scene=0&feed_game_channel=2&feed_game_content_id=${snackPinch.old}`,
    });
    const service = f.load('framework/Platform/FeedAcquisitionService.ts').FeedAcquisitionService;
    const state = service.getState();
    assert.equal(state.active, true);
    assert.equal(state.mode, 'acquisition');
    assert.equal(state.contentId, snackPinch.old);
  });
  test('fallback lobby reports ready once for retired feed entries', () => {
    const f = fixture(), Main = f.load('newMainScene.ts').newMainScene;
    new Main().start();
    new Main().start();
    assert.deepEqual(f.calls.filter(Array.isArray), [['reportScene', 7001]]);
  });
  test('retained revisit implementation requires an explicitly configured new ID to initialize', async () => {
    const f = fixture(true, 'CONTENT99999999999'), service = f.load('framework/Platform/FeedRevisitService.ts').FeedRevisitService;
    const result = await service.initialize();
    await Promise.resolve();
    assert.equal(result.available, true); assert.equal(result.shouldShowSubscribeEntry, true);
    assert(f.calls.includes('login')); assert(f.calls.includes('checkFeedSubscribeStatus'));
    assert.deepEqual(f.calls.filter(Array.isArray), [['storeFeedData', 'CONTENT99999999999']]);
    assert.deepEqual(f.warnings, []);
  });
  for (const [name, run] of tests) { await run(); console.log('PASS ' + name); }
  console.log(`\n${tests.length} revisit suspension checks passed.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
