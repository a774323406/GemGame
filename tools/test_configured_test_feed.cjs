// Exercise LoadScene's normal routing with real feed/config classes and simulated host I/O.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const ts = require(process.env.NAIL_TEST_TYPESCRIPT_PATH ||
  '/Applications/Cocos/Creator/3.8.5/CocosCreator.app/Contents/Resources/app.asar.unpacked/node_modules/typescript');

const scripts = path.resolve(__dirname, '../assets/scripts');
const configFile = path.resolve(scripts, '../config/config.json');
const cdn = 'https://cdn-res1.ziyouxi.com/test/other/';
const pair = { feedRoutes: { test: { oldId: 'CONTENT501', newId: 'CONTENT502' } } };
const noop = () => {};
const compiled = new Map();

function compile(file) {
  if (!compiled.has(file)) {
    compiled.set(file, ts.transpileModule(fs.readFileSync(file + '.ts', 'utf8'), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators: true,
    } }).outputText);
  }
  return compiled.get(file);
}

function launch({ env, query = {}, remote = pair, storage = new Map(), remoteConfig }) {
  const calls = [], scenes = [], modules = new Map();
  let status;
  const api = {
    getEnvInfoSync: () => ({ microapp: { envType: env } }),
    getLaunchOptionsSync: () => ({ query }),
    onFeedStatusChange: fn => { status = fn; },
    offFeedStatusChange: () => { status = undefined; },
  };
  const resources = {
    async loadRemoteJson(url) {
      calls.push(url);
      status?.({ type: 'feedEnter' });
      if (remote instanceof Error) throw remote;
      return remote;
    },
    async loadBundleJson(bundle, key) {
      calls.push(bundle + '/' + key);
      return JSON.parse(fs.readFileSync(configFile));
    },
  };
  const cc = {
    _decorator: { ccclass: () => ctor => ctor, property: () => noop },
    Component: class {}, Node: { EventType: { TOUCH_END: 'touch-end' } },
    sys: { localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) } },
  };
  const imports = {
    cc, 'cc/env': { PREVIEW: !env },
    EnvTool: { EnvTool: { isByteDanceMiniGame: () => !!env, getMiniGameApi: () => api } },
    ResourceManager: { ResourceManager: { ins: resources } },
    gamePrefabMgr: { default: { Instance: { resetLoadState: noop, loadBundle: noop, loadDefaultAssets: noop } } },
    AudioManager: { default: { playDefaultBgm: noop } },
    ADController: {}, SdkUtils: {},
  };
  const window = { location: { search: '?' + new URLSearchParams(query) } };
  window.parent = window;
  function load(file) {
    if (modules.has(file)) return modules.get(file);
    const exports = {};
    modules.set(file, exports);
    vm.runInNewContext(compile(file), {
      exports, window, URLSearchParams, Date, setTimeout, clearTimeout,
      console: { log: noop, info: noop, warn: noop, error: noop },
      require(id) {
        return imports[id] || imports[path.basename(id)] || load(path.resolve(path.dirname(file), id));
      },
    });
    return exports;
  }
  const settings = load(path.join(scripts, 'GameConfig')).GameConfig;
  if (remoteConfig !== undefined) settings.isRemoteConfig = remoteConfig;
  const service = load(path.join(scripts, 'framework/Platform/FeedAcquisitionService')).FeedAcquisitionService;
  const Loader = load(path.join(scripts, 'loadScene')).loadScene;
  const loader = new Loader();
  loader.node = { off: noop };
  load(path.join(scripts, 'framework/GameSceneBundle')).GameSceneBundle.loadScene = async name => scenes.push(name);
  service.init();
  return loader.loadRes().then(() => ({ scenes, calls, state: service.getState() }));
}

test('Creator preview resolves the supplied ID using the actual local JSON', async () => {
  const result = await launch({ query: { feed_game_content_id: 'CONTENT16964219906' } });
  assert.deepEqual(result.scenes, ['Test']);
  assert.deepEqual(result.calls, ['config/config']);
});

for (const [env, id, file] of [
  ['development', 'CONTENT501', 'testConfig/config.json'], ['preview', 'CONTENT502', 'testConfig/config.json'],
  ['gray', 'CONTENT501', 'config/config1.0.0.json'], ['production', 'CONTENT502', 'config/config1.0.0.json'],
]) {
  test(env + ' uses its CDN file and accepts an ID unique to the remote table', async () => {
    const r = await launch({ env, query: { feed_game_content_id: id } });
    assert.deepEqual(r.scenes, ['Test']);
    assert.equal(r.state.contentId, id);
    assert.equal(r.state.entered, true, 'preserve feedEnter while fetching an ID-only preview');
    assert.equal(r.calls[0].split('?')[0], cdn + file);
    assert.equal(new URL(r.calls[0]).searchParams.has('_cfg_t'), ['development', 'preview'].includes(env));
  });
}

test('a published acquisition card keeps working from its own last valid config', async () => {
  const storage = new Map();
  const params = { env: 'production', storage, query: { feed_game_scene: 0, feed_game_channel: 2, feed_game_content_id: 'CONTENT502' } };
  assert.deepEqual((await launch(params)).scenes, ['Test']);
  for (const remote of [{}, new Error('offline')]) {
    assert.deepEqual((await launch({ ...params, remote })).scenes, ['Test']);
  }
  const preview = await launch({ ...params, env: 'preview', remote: {} });
  assert.deepEqual(preview.scenes, ['NewMainScene']);
});

test('GameConfig.isRemoteConfig controls the source independently of the host', async () => {
  const editor = await launch({ remoteConfig: true, query: { feed_game_content_id: 'CONTENT501' } });
  assert.deepEqual(editor.scenes, ['Test']);
  assert.equal(editor.calls[0].split('?')[0], cdn + 'testConfig/config.json');
  const bundled = await launch({ env: 'preview', remoteConfig: false, query: { feed_game_content_id: 'CONTENT16964219906' } });
  assert.deepEqual(bundled.scenes, ['Test']);
  assert.deepEqual(bundled.calls, ['config/config']);
});

test('a cold phone with no valid CDN config or cache opens the lobby without fetching a bundle', async () => {
  for (const remote of [{}, new Error('offline')]) {
    const result = await launch({ env: 'preview', query: { feed_game_content_id: 'CONTENT16964219906' }, remote });
    assert.deepEqual(result.scenes, ['NewMainScene']);
    assert.equal(result.calls.length, 1);
  }
});

test('recognizes the project’s Content ID format and skips unrelated launch parameters', async () => {
  const id = 'CONTENTtest_v2-1';
  const result = await launch({ env: 'preview', query: { feed_game_content_id: id },
    remote: { feedRoutes: { test: { oldId: id, newId: '' } } } });
  assert.deepEqual(result.scenes, ['Test']);
  for (const query of [{ contentId: 'product-123' },
    { feed_game_content_id: 'xx', feed_game_scene: 0, feed_game_channel: 2 }]) {
    const result = await launch({ env: 'preview', query });
    assert.deepEqual(result.scenes, ['NewMainScene']);
    assert.deepEqual(result.calls, []);
  }
});

test('the config request stops even when the mini-game XHR adapter ignores xhr.timeout', async () => {
  const exports = {};
  let timer, aborted = false;
  class SilentXHR {
    open() {}
    send() {}
    abort() { aborted = true; }
  }
  vm.runInNewContext(compile(path.join(scripts, 'framework/ResourceManager')), {
    exports, require: () => ({}), XMLHttpRequest: SilentXHR,
    setTimeout: (fn, ms) => { timer = { fn, ms }; return 1; }, clearTimeout: noop,
  });
  const request = exports.ResourceManager.ins.loadRemoteJson('https://example.test/config.json', 3000);
  assert.equal(timer?.ms, 3000);
  timer.fn();
  await assert.rejects(request, /timeout/);
  assert.equal(aborted, true);
});

test('ordinary, unrelated-channel, revisit and existing gameplay entries retain their routing', async () => {
  for (const [query, scene] of [
    [{}, 'NewMainScene'],
    [{ feed_game_content_id: 'CONTENT502', feed_game_channel: 7 }, 'NewMainScene'],
    [{ feed_game_content_id: 'CONTENT502', feed_game_scene: 3, feed_game_channel: 1 }, 'NewMainScene'],
    [{ feed_game_content_id: 'CONTENT14759731202' }, 'JuggleBallGameScene'],
  ]) {
    const r = await launch({ env: 'production', query });
    assert.deepEqual(r.scenes, [scene]);
    assert.deepEqual(r.calls, []);
  }
  const unknown = await launch({ env: 'production', query: { feed_game_content_id: 'CONTENT999' } });
  assert.deepEqual(unknown.scenes, ['NewMainScene']);
  assert.equal(unknown.state.active, false);
});

test('the authored Test canvas waits for its splash and button before reporting feed readiness', async () => {
  const scene = JSON.parse(fs.readFileSync(path.resolve(scripts, '../gamescene/Test.scene')));
  const canvas = scene.find(node => node._name === 'Canvas');
  const hook = canvas._components.map(ref => scene[ref.__id__]).find(c => !c.__type__.startsWith('cc.'));
  assert.ok(hook, 'Test needs a scene-ready component on Canvas');
  const { compressUuid } = await import('./feed_scene_authoring.mjs');
  const source = path.join(scripts, 'TestFeedScene.ts');
  assert.equal(hook.__type__, compressUuid(JSON.parse(fs.readFileSync(source + '.meta')).uuid));
  let readyOptions;
  const exports = {};
  const cc = { Component: class {}, Node: class {}, _decorator: { ccclass: () => c => c, property: () => noop } };
  const service = { isAcquisition: () => true, reportSceneReadyAfterStableRender: options => { readyOptions = options; } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(source, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, experimentalDecorators: true, target: ts.ScriptTarget.ES2020,
  } }).outputText, { exports, require: id => id === 'cc' ? cc :
    id.endsWith('EnvTool') ? { EnvTool: { isByteDanceMiniGame: () => true } } : { FeedAcquisitionService: service } });
  const instance = new exports.TestFeedScene();
  for (const [key, ref] of Object.entries(hook)) {
    if (ref && Number.isInteger(ref.__id__)) instance[key] = scene[ref.__id__];
  }
  instance.start();
  assert.equal(readyOptions.owner, canvas);
  assert.deepEqual(Array.from(readyOptions.requiredVisibleNodes, n => n._name), ['SpriteSplash', 'Button']);
});
