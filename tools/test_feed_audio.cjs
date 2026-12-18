// Verify actual scene startup/lifecycle code with audio spies, without playing ads or sound.
// Run from the project root: node tools/test_feed_audio.cjs
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require(process.env.FEED_AUDIO_TEST_TYPESCRIPT_PATH ||
  '/Applications/Cocos/Creator/3.8.5/CocosCreator.app/Contents/Resources/app.asar.unpacked/node_modules/typescript');

class Node {
  isValid = true;
  on() {}
  static EventType = { TOUCH_START: 'start' };
}

const scenes = [
  ['brickChopFeedGameScene', 'getUserBgm'],
];

async function fixture(descriptor, active = true) {
  const [name, music] = descriptor;
  const calls = [], errors = [], cache = {};
  let scheduled = 0, rewardedBusy = false, listener;
  let state = { active, entered: false, exited: false, sceneReadyReported: false };
  const audio = new Proxy({}, { get: (_, method) => (...args) => calls.push({ method, args }) });
  const feed = {
    init() {}, getState: () => state, isActive: () => state.active,
    addListener(fn) { listener = fn; },
    reportSceneReadyAfterStableRender: async () => true,
  };
  const cc = {
    _decorator: { ccclass: () => type => type, property: () => () => {} },
    Component: class {}, Node, Button: { EventType: { CLICK: 'click' } },
    Game: { EVENT_HIDE: 'hide', EVENT_SHOW: 'show' }, game: { on() {} },
    view: { setDesignResolutionSize() {} }, ResolutionPolicy: { FIXED_WIDTH: 1 },
  };
  function load(file) {
    if (cache[file]) return cache[file];
    const exports = {}; cache[file] = exports;
    const code = ts.transpileModule(fs.readFileSync('assets/scripts/' + file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators: true },
    }).outputText;
    vm.runInNewContext(code, { exports,
      console: { log() {}, warn() {}, error: (...args) => errors.push(args) },
      require(path) {
        if (path === 'cc') return cc;
        if (path.endsWith('brickChopRules')) return load('brickChopRules.ts');
        if (path.endsWith('AudioManager')) return { default: audio };
        if (path.endsWith('FeedAcquisitionService')) return { FeedAcquisitionService: feed };
        if (path.endsWith('ADController')) return { adc: {
          onEnterGame() {}, cancelFeedEntryInterstitial() {}, scheduleFeedEntryInterstitial() { scheduled++; },
        } };
        if (path.endsWith('SdkUtils')) return { SdkUtils: { isRewardedVideoBusy: () => rewardedBusy } };
        if (path.endsWith('gamePrefabMgr')) return { soundName: { getUserBgm: 'getUserBgm' } };
        return {};
      },
    }, { filename: file });
    return exports;
  }
  const controller = new (load(name + '.ts')[name])();
  controller.node = new Node();
  for (const field of ['surface', 'hand', 'exitOverlay', 'resultOverlay', 'hud']) controller[field] = new Node();
  controller.bricks = [new Node()];
  controller.hitLabel = { string: '' };
  controller.actions = () => [];
  controller.render = () => {};
  controller.onLoad();
  await controller.start();
  assert.deepEqual(errors, [], name + ' startup errors');
  return {
    controller, calls, music,
    scheduled: () => scheduled,
    playing: () => calls.filter(c => c.method === 'playMusic' || c.method === 'restartMusic'),
    pauses: () => calls.filter(c => c.method === 'pauseBgmForVideo'),
    entered: () => !controller.blocked(),
    notify(update) { state = { ...state, ...update }; listener(state); },
    hide() { controller.onHide(); }, show() { controller.onShow(); },
    rewarded(value) { rewardedBusy = value; },
  };
}

async function main() {
  let checks = 0;
  for (const descriptor of scenes) {
    const [name] = descriptor;
    const f = await fixture(descriptor);
    assert.equal(f.playing().length, 1, name + ' must play during preview startup');
    assert.equal(f.playing()[0].args[0], f.music);
    assert.equal(f.pauses().length, 0);
    assert.equal(f.entered(), false);
    assert.equal(f.scheduled(), 0);
    checks++;

    // Readiness notifications and real entry must not repeatedly restart an already playing BGM.
    f.notify({ sceneReadyReported: true });
    assert.equal(f.calls.filter(c => c.method === 'restartMusic').length, 0);
    assert.equal(f.scheduled(), 0);
    f.notify({ entered: true });
    assert.equal(f.entered(), true);
    assert.equal(f.scheduled(), 1);
    assert.equal(f.calls.filter(c => c.method === 'restartMusic').length, 1);
    checks++;

    // Returning to the visible feed card is not the same as backgrounding the application.
    f.notify({ entered: false, exited: true });
    assert.equal(f.entered(), false);
    assert.equal(f.pauses().length, 0);
    assert.equal(f.playing().at(-1).args[0], f.music);
    checks++;

    f.hide();
    assert.equal(f.pauses().length, 1);
    const beforeHiddenEvent = f.playing().length;
    f.notify({ sceneReadyReported: true });
    assert.equal(f.playing().length, beforeHiddenEvent, name + ' must stay quiet in background');
    assert.equal(f.pauses().length, 2);
    f.show();
    assert.equal(f.playing().length, beforeHiddenEvent + 1, name + ' resume even without feedEnter');
    assert.equal(f.playing().at(-1).args[0], f.music);
    checks++;

    f.rewarded(true);
    const beforeAd = f.playing().length;
    f.notify({ entered: true, exited: false });
    f.show();
    assert.equal(f.playing().length, beforeAd, name + ' must not override rewarded-ad pause');
    f.rewarded(false);
    f.controller.adInFlight = true;
    f.notify({ entered: false });
    f.show();
    assert.equal(f.playing().length, beforeAd, name + ' must respect the scene ad guard');
    f.controller.adInFlight = false;
    f.show();
    assert.equal(f.playing().length, beforeAd + 1);
    checks++;

    const normal = await fixture(descriptor, false);
    assert.equal(normal.playing().length, 1, name + ' normal entry retains original music');
    assert.equal(normal.playing()[0].args[0], normal.music);
    assert.equal(normal.scheduled(), 0);
    checks++;
    console.log('PASS', name, 'preview BGM, feed entry/exit, background, rewarded-ad guards, normal entry');
  }
  console.log(`\n${checks} feed audio lifecycle checks passed (mock playback; not device audio verification).`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
