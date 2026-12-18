// Offline retirement contract: no network, SDK, ads, or player storage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require(process.env.RETIREMENT_TEST_TYPESCRIPT_PATH ||
  '/Applications/Cocos/Creator/3.8.5/CocosCreator.app/Contents/Resources/app.asar.unpacked/node_modules/typescript');

function loadTypeScript(file, requireStub = () => ({})) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      experimentalDecorators: true,
    },
  }).outputText;
  vm.runInNewContext(code, { exports, require: requireStub, console });
  return exports;
}

const removedFiles = [
  ...['duckGrab', 'truckStack', 'airdropRescue', 'jellyCrush', 'ropeDuck'].flatMap(game => [
    `assets/gamescene/${game[0].toUpperCase() + game.slice(1)}FeedGameScene.scene`,
    `assets/scripts/${game}FeedGameScene.ts`,
    `assets/scripts/${game}Rules.ts`,
    `assets/res/${game}Feed`,
  ]).flatMap(file => [file, file + '.meta']),
  ...['assets/gamescene/JuggleBallGameScene.scene', 'assets/scripts/juggleBallGameScene.ts',
    'assets/res/juggleBallGame'].flatMap(file => [file, file + '.meta']),
  ...['juggle_ball', 'jelly_crush', 'rope_duck'].map(game => `tools/build_${game}_scene.mjs`),
  'assets/gamescene/PenguinStackFeedGameScene.scene',
  'assets/scripts/penguinStackFeedGameScene.ts',
  'assets/scripts/penguinStackRules.ts',
  'assets/res/penguinStackFeed',
  'assets/gamescene/ShootingGlassBottlesGame.scene',
  'assets/gamescene/ShootingGlassBottlesGame.scene.meta',
  'assets/scripts/shootingGlassBottlesGame.ts',
  'assets/scripts/shootingGlassBottlesGame.ts.meta',
  'assets/res/shootingGlassBottles',
  'assets/res/shootingGlassBottles.meta',
  'assets/res/sound/shoot.mp3',
  'assets/res/sound/glassbroke.mp3',
  'tools/build_shooting_scene.mjs',
  'tools/build_shooting_assets.py',
  ...['RhythmCatFeedGameScene']
    .flatMap(name => [`assets/gamescene/${name}.scene`, `assets/gamescene/${name}.scene.meta`]),
  ...['rhythmCatChart', 'rhythmCatRules', 'rhythmCatInput', 'rhythmCatTimeline', 'rhythmCatFeedGameScene']
    .flatMap(name => [`assets/scripts/${name}.ts`, `assets/scripts/${name}.ts.meta`]),
  'assets/res/rhythmCatFeed',
  'assets/res/rhythmCatFeed.meta',
  'tools/rhythm_cat_authoring.mjs',
  'tools/build_rhythm_cat_scene.mjs',
  ...['ArcheryGameScene', 'NailHammerFeedGameScene', 'BalloonWheelFeedGameScene']
    .flatMap(name => [`assets/gamescene/${name}.scene`, `assets/gamescene/${name}.scene.meta`]),
  ...['archeryGameScene', 'nailHammerFeedGameScene', 'balloonWheelFeedGameScene', 'balloonWheelRules']
    .flatMap(name => [`assets/scripts/${name}.ts`, `assets/scripts/${name}.ts.meta`]),
  'assets/gamescene/MainScene.scene',
  'assets/gamescene/MainScene.scene.meta',
  'assets/gamescene/MilkTeaFeedGameScene.scene',
  'assets/gamescene/MilkTeaFeedGameScene.scene.meta',
  'assets/gamescene/PenRefillFeedGameScene.scene',
  'assets/gamescene/PenRefillFeedGameScene.scene.meta',
  'assets/scripts/mainScene.ts',
  'assets/scripts/mainScene.ts.meta',
  'assets/scripts/milkTeaFeedGameScene.ts',
  'assets/scripts/milkTeaFeedGameScene.ts.meta',
  'assets/scripts/penRefillFeedGameScene.ts',
  'assets/scripts/penRefillFeedGameScene.ts.meta',
  'assets/res/milkTeaFeed.meta',
  'assets/res/penRefillFeed.meta',
  'assets/gamescene/WhiteGooseFeedGameScene.scene',
  'assets/gamescene/WhiteGooseFeedGameScene.scene.meta',
  'assets/gamescene/MathExamFeedGameScene.scene',
  'assets/gamescene/MathExamFeedGameScene.scene.meta',
  'assets/gamescene/MotoRaceGameScene.scene',
  'assets/gamescene/MotoRaceGameScene.scene.meta',
  'assets/gamescene/ClayPigeonGameScene.scene',
  'assets/gamescene/ClayPigeonGameScene.scene.meta',
  'assets/gamescene/DriftFeedGameScene.scene',
  'assets/gamescene/DriftFeedGameScene.scene.meta',
  ...['whiteGooseFeedGameScene', 'whiteGooseRoundRules', 'mathExamFeedGameScene', 'mathExamRules',
    'handwrittenDigits', 'inkEraser', 'motoRaceArt', 'motoRaceGameScene', 'motoRaceRenderer',
    'motoRaceRules', 'clayPigeonGameScene', 'clayPigeonRules', 'driftFeedGameScene']
    .flatMap(name => [`assets/scripts/${name}.ts`, `assets/scripts/${name}.ts.meta`]),
  'assets/scripts/drift',
  'assets/scripts/drift.meta',
  'assets/res/whiteGooseFeed', 'assets/res/whiteGooseFeed.meta',
  'assets/res/mathExamFeed', 'assets/res/mathExamFeed.meta',
  'assets/res/motoRace', 'assets/res/motoRace.meta',
  'assets/res/clayPigeon', 'assets/res/clayPigeon.meta',
  'assets/res/driftFeed', 'assets/res/driftFeed.meta',
  'assets/res/newMain/preview_white_goose.png', 'assets/res/newMain/preview_white_goose.png.meta',
  'assets/res/newMain/title_white_goose.jpg', 'assets/res/newMain/title_white_goose.jpg.meta',
];
for (const file of removedFiles) {
  assert.equal(fs.existsSync(file), false, `${file} must not ship`);
}

const { GameSceneName } = loadTypeScript(
  'assets/scripts/framework/GameSceneBundle.ts',
  name => name === 'cc' ? {} : { ResourceManager: {} },
);
const sceneNames = Object.values(GameSceneName);
for (const game of ['DuckGrab', 'TruckStack', 'AirdropRescue', 'JellyCrush', 'RopeDuck']) {
  assert(!sceneNames.includes(game + 'FeedGameScene'), `${game} still registered`);
}
assert(!sceneNames.includes('JuggleBallGameScene'));
for (const sceneName of sceneNames) {
  assert(fs.existsSync(`assets/gamescene/${sceneName}.scene`), `Missing scene ${sceneName}`);
}

// These sprites moved with their original metadata and must still resolve in live scenes.
for (const [asset, owner] of [
  ['back-button', 'ProduceRange'], ['title-plaque', 'KnifeClimb'],
  ['slowdown-button', 'FoodDelivery'], ['extra-chance-button', 'BrickChop'],
]) {
  const file = `assets/res/feedShared/${asset}.png`;
  assert(fs.statSync(file).size > 0);
  const frame = JSON.parse(fs.readFileSync(file + '.meta', 'utf8')).subMetas.f9941.uuid;
  const objects = JSON.parse(fs.readFileSync(`assets/gamescene/${owner}FeedGameScene.scene`, 'utf8'));
  assert(objects.some(o => o._spriteFrame?.__uuid__ === frame), `${owner} lost ${asset}`);
}

const feedConfig = loadTypeScript('assets/scripts/framework/Platform/FeedRevisitConfig.ts');
assert.equal(Object.hasOwn(feedConfig, 'FEED_MILK_TEA_CONTENT_ID'), false);
assert.equal(Object.hasOwn(feedConfig, 'FEED_PEN_REFILL_CONTENT_ID'), false);
assert.equal(Object.hasOwn(feedConfig, 'FEED_RHYTHM_CAT_CONTENT_ID'), false);
assert.equal(Object.hasOwn(feedConfig, 'FEED_SHOOTING_CONTENT_ID'), false);
assert.equal(feedConfig.FEED_REVISIT_CONTENT_ID, '', 'retired revisit ID must not be scheduled');
for (const key of ['FEED_ARCHERY_CONTENT_ID', 'FEED_NAIL_HAMMER_CONTENT_ID', 'FEED_BALLOON_WHEEL_CONTENT_ID']) {
  assert.equal(Object.hasOwn(feedConfig, key), false);
}
for (const key of ['FEED_WHITE_GOOSE_CONTENT_ID', 'FEED_MATH_EXAM_CONTENT_ID', 'FEED_MOTO_RACE_CONTENT_ID',
  'FEED_CLAY_PIGEON_CONTENT_ID', 'FEED_DRIFT_CONTENT_ID']) {
  // Legacy constants may remain for compatibility but must never select a feed.
  assert.equal(feedConfig.isConfiguredFeedAcquisitionContentId(feedConfig[key]), false, key);
}
for (const key of ['FEED_DUCK_GRAB_CONTENT_ID', 'FEED_TRUCK_STACK_CONTENT_ID', 'FEED_AIRDROP_RESCUE_CONTENT_ID',
  'FEED_JUGGLE_CONTENT_ID', 'FEED_JUGGLE_LEVEL2_CONTENT_ID', 'FEED_JELLY_CRUSH_CONTENT_ID', 'FEED_ROPE_DUCK_CONTENT_ID']) {
  assert.equal(Object.hasOwn(feedConfig, key), false, `${key} must be retired`);
}
let contentId, mode = 'acquisition';
const { loadScene } = loadTypeScript('assets/scripts/loadScene.ts', name => {
  if (name === 'cc') return { Component: class {}, _decorator: { ccclass: () => t => t, property: () => () => {} } };
  if (name.endsWith('FeedAcquisitionService')) return { FeedAcquisitionService: { getState: () => ({ active: true, mode, contentId }) } };
  if (name.endsWith('FeedRevisitConfig')) return feedConfig;
  if (name.endsWith('GameSceneBundle')) return { GameSceneName };
  return {};
});
const loader = new loadScene();
loader.warnUnknownFeedContentId = () => {};
for (mode of ['acquisition', 'revisit']) {
  for (contentId of ['CONTENT16964270338', 'CONTENT17505945858', 'CONTENT17525452802',
    'CONTENT17932033538', 'CONTENT14759731202', 'CONTENT18008986882', 'CONTENT17375180802',
    'CONTENT14389077506', 'CONTENT14868790274', 'CONTENT14816266754', 'CONTENT15383195906', 'CONTENT14389313538',
    'CONTENT15981329666', 'CONTENT16249091586', 'CONTENT16277328898', 'CONTENT16248468738', 'CONTENT16072604162', '', 'unknown']) {
    assert.equal(feedConfig.isConfiguredFeedAcquisitionContentId(contentId), false, contentId);
    assert.equal(loader.resolveFeedEntry().sceneName, 'NewMainScene', 'retired or unknown feed IDs must return to the lobby');
  }
}

const scene = JSON.parse(fs.readFileSync('assets/gamescene/NewMainScene.scene', 'utf8'));
const content = scene.find(item => item?.__type__ === 'cc.Node' && item._name === 'Content');
assert(content, 'NewMainScene Content node is missing');
const cardNames = content._children.map(ref => scene[ref.__id__]._name);
const playableCards = sceneNames.filter(name => name !== 'NewMainScene').map(name =>
  name === 'GameScene' ? 'PuzzleGameCard' : name.replace(/(?:Feed)?GameScene$/, 'Card'));
assert.deepEqual(cardNames.sort(), playableCards.sort(), 'each registered game needs exactly one lobby card');

for (const [index, entry] of scene.entries()) {
  const validate = value => {
    if (Array.isArray(value)) return value.forEach(validate);
    if (!value || typeof value !== 'object') return;
    if (Number.isInteger(value.__id__)) {
      assert(value.__id__ >= 0 && value.__id__ < scene.length,
        `NewMainScene object ${index} has invalid reference ${value.__id__}`);
      return;
    }
    Object.values(value).forEach(validate);
  };
  validate(entry);
}

const { soundName, SOUND_ASSET_UUIDS } = loadTypeScript('assets/scripts/gamePrefabMgr.ts');
for (const name of ['getUserBgm', 'down', 'fail', 'pingPongHit']) {
  assert.equal(soundName[name], name);
  assert(fs.statSync(`assets/res/sound/${name}.mp3`).size > 0);
}
for (const retiredSound of ['whiteGooseBgm', 'whiteGooseCall1', 'whiteGooseCall2', 'whiteGooseCall3']) {
  assert.equal(Object.hasOwn(soundName, retiredSound), false, `${retiredSound} must be retired`);
  assert.equal(Object.hasOwn(SOUND_ASSET_UUIDS, retiredSound), false, `${retiredSound} UUID must be retired`);
}

console.log('PASS retired games and legacy main are absent; surviving lobby/assets resolve');
