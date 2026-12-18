const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('/Applications/Cocos/Creator/3.8.5/CocosCreator.app/Contents/Resources/app.asar.unpacked/node_modules/typescript');

class NodeStub {
    static EventType = { TOUCH_START: 'down', TOUCH_END: 'up', TOUCH_CANCEL: 'cancel' };
    active = true;
    isValid = true;
    callbacks = new Map();
    position = { x: 0, y: 0 };
    on(event, callback, owner) { this.callbacks.set(event, callback.bind(owner)); }
    off(event) { this.callbacks.delete(event); }
    emit(event, id = 0) { return this.callbacks.get(event)?.({ getID: () => id }); }
    setPosition(x, y) { this.position = { x, y }; }
    setScale(x, y) { this.scale = { x, y }; }
}
function makeScene(feedActive = true) {
    const f = { music: false, restarts: 0, home: 0, scheduled: 0, cancelled: 0, completed: 0,
        rewards: [], hits: 0, releases: 0, busy: false, muted: false };
    const state = { active: feedActive, entered: false, exited: false };
    const audio = {
        setSoundEvent() {}, playEffect() {}, playEffectByName() {}, canPlaySound: () => !f.muted,
        playMusic() { f.music = true; }, restartMusic() { f.music = true; f.restarts++; },
        pauseBgmForVideo() { f.music = false; },
    };
    const feed = {
        init() {}, isActive: () => feedActive, getState: () => state,
        addListener(fn) { f.listener = fn; fn(state); }, removeListener() { f.listener = null; },
        activateFromFirstTouch() { f.changeFeed(true, false); },
        reportSceneReadyAfterStableRender(options) { f.ready = options; },
        completeSession() { f.completed++; },
    };
    f.changeFeed = (entered, exited) => { Object.assign(state, { entered, exited }); f.listener(state); };
    const cc = {
        _decorator: { ccclass: () => type => type, property: () => () => {} },
        Component: class { node = new NodeStub(); }, Node: NodeStub, Button: { EventType: { CLICK: 'click' } },
        Game: { EVENT_HIDE: 'hide', EVENT_SHOW: 'show' }, game: new NodeStub(),
        view: { setDesignResolutionSize() {} }, ResolutionPolicy: { FIXED_WIDTH: 1 },
    };
    const sdk = {
        isFullscreenAdBusy: () => f.busy,
        showRewardedVideo: () => new Promise(resolve => f.rewards.push(resolve)),
        vibrateShort() { f.hits++; },
    };
    const adc = {
        onEnterGame() {}, scheduleFeedEntryInterstitial() { f.scheduled++; }, cancelFeedEntryInterstitial() { f.cancelled++; },
    };
    const dependencies = {
        cc, AudioManager: { default: audio }, FeedAcquisitionService: { FeedAcquisitionService: feed },
        EnvTool: { EnvTool: { getMiniGameApi: () => null } }, SdkUtils: { SdkUtils: sdk }, ADController: { adc }, gamePrefabMgr: { soundName: {} },
        GameSceneBundle: { GameSceneName: { Main: 'Main' }, GameSceneBundle: { loadScene: async () => { f.home++; } } },
    };
    function load(name) {
        const exports = {};
        const source = fs.readFileSync('assets/scripts/' + name + '.ts', 'utf8');
        const compiled = ts.transpileModule(source, { compilerOptions: {
            module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators: true,
        } });
        vm.runInNewContext(compiled.outputText, { exports, console, require: path => dependencies[path.split('/').pop()] });
        return exports;
    }
    dependencies.marbleBottleRules = load('marbleBottleRules');
    const Controller = load('marbleBottleFeedGameScene').marbleBottleFeedGameScene;
    const c = new Controller();
    for (const key of ['surface', 'bottle', 'bow', 'leftString', 'rightString', 'hud', 'resultOverlay', 'exitOverlay']) c[key] = new NodeStub();
    c.arrow = { node: new NodeStub(), opacity: 255 };
    c.releaseAudio = { play() { f.releases++; }, stop() {} };
    c.balls = Array.from({ length: 18 }, () => new NodeStub());
    for (const key of ['resultTitle', 'resultDetail']) c[key] = { string: '' };
    for (const key of ['backButton', 'slowdownButton', 'homeButton', 'replayButton', 'exitButton', 'continueButton']) {
        c[key] = { node: new NodeStub(), interactable: true };
    }
    c.onLoad();
    c.start();
    return { c, f, events: cc.game };
}
function advance(c, seconds) {
    for (let i = 0; i < Math.ceil(seconds * 60); i++) c.update(1 / 60);
}
function checkScene() {
    const objects = JSON.parse(fs.readFileSync('assets/gamescene/MarbleBottleFeedGameScene.scene', 'utf8'));
    const controller = objects.find(o => o.surface && o.balls);
    const resolve = ref => objects[ref.__id__];
    assert.equal(controller.balls.length, 18);
    assert.equal(controller.balls.map(resolve).filter(b => b._active).length, 4);
    for (const key of ['bow', 'leftString', 'rightString', 'bottle']) {
        assert.equal(resolve(controller[key]).__type__, 'cc.Node');
    }
    assert.equal(resolve(controller.arrow).__type__, 'cc.UIOpacity');
    assert.equal(resolve(resolve(controller.arrow).node)._name, 'Arrow');
    assert.equal(resolve(controller.releaseAudio)._clip.__expectedType__, 'cc.AudioClip');
    const goal = objects.find(o => o._name === 'Goal');
    assert.equal(goal._components.map(resolve).find(c => c.__type__ === 'cc.Label')._string, '射进10颗弹珠');
    assert(!objects.some(o => ['Cue', 'TapHint', 'CountLabel', 'RemainingLabel'].includes(o._name)));
}
async function main() {
    checkScene();
    const { c, f, events } = makeScene();
    const press = key => c[key].node.emit('click');
    const tap = () => { c.surface.emit('down'); c.surface.emit('up'); };
    assert(f.ready.isReady());
    assert.deepEqual(Array.from(f.ready.requiredVisibleNodes), [c.surface, c.bottle, c.bow, c.arrow.node]);
    assert(f.music);
    const initialX = c.balls[0].position.x;
    advance(c, 1 / 60);
    assert(c.balls[0].position.x < initialX);
    advance(c, 12.1);
    assert.equal(c.round.remaining, 18);
    const approaching = ball => ball.active && ball.position.x > 43 && ball.position.x < 47;
    for (let i = 0; i < 80 && !c.balls.some(approaching); i++) {
        c.update(1 / 60);
    }
    const shown = c.balls.findIndex(approaching);
    assert(shown >= 0);
    const previewX = c.balls[shown].position.x;
    c.surface.emit('down', 3);
    assert.equal(c.round.balls[shown].x, previewX, 'feed entry keeps the visible marble positions');
    advance(c, .2);
    assert.equal(c.round.bend, 1);
    assert(c.bow.scale.x < 1 && c.bow.scale.y > 1 && c.leftString.angle < 0 && c.rightString.angle > 0);
    assert.equal(c.arrow.node.position.y, -200);
    c.surface.emit('down', 5);
    c.surface.emit('up', 5);
    assert.equal(f.releases, 0, 'another finger cannot fire the bow');
    c.surface.emit('up', 3);
    assert.equal(f.releases, 1);
    assert.equal(c.round.remaining, 18);
    assert.equal(f.hits, 0);
    assert.equal(f.scheduled, 1);
    const restarts = f.restarts;
    tap();
    assert.equal(f.restarts, restarts);
    advance(c, .12);
    assert.equal(c.round.balls[shown].state, 'rising', 'arrow hits the marble shown in the preview');
    assert.equal(f.hits, 1);
    assert.equal(c.round.remaining, 17);
    press('backButton');
    assert(c.exitOverlay.active && !f.music);
    const beforePause = c.round.balls[shown].y;
    advance(c, 1);
    tap();
    assert.equal(c.round.balls[shown].y, beforePause);
    press('continueButton');
    assert(f.music && !c.exitOverlay.active);
    events.emit('hide');
    assert(!f.music);
    advance(c, .2);
    assert.equal(c.round.balls[shown].y, beforePause);
    events.emit('show');
    advance(c, .7);
    assert.equal(c.round.pocketed, 1);
    assert.equal(c.arrow.opacity, 255);
    assert.equal(c.arrow.node.position.y, -144);
    c.surface.emit('down');
    c.surface.emit('cancel');
    c.surface.emit('up');
    assert.equal(c.round.bend, 0);
    c.surface.emit('down');
    events.emit('hide');
    events.emit('show');
    c.surface.emit('up');
    c.surface.emit('down');
    press('backButton');
    press('continueButton');
    c.surface.emit('up');
    c.surface.emit('down');
    f.busy = true;
    advance(c, .1);
    f.busy = false;
    c.surface.emit('up');
    assert.equal(f.releases, 1, 'a cancelled draw cannot be released after pausing or an ad');
    c.surface.emit('down');
    let reward = press('slowdownButton');
    assert(!c.round.drawing);
    assert(!f.music);
    const x = c.round.balls[0].x;
    advance(c, 1);
    assert.equal(c.round.balls[0].x, x);
    f.rewards.shift()(false);
    await reward;
    assert.equal(c.round.speedMultiplier, 1);
    for (let i = 1; i <= 2; i++) {
        reward = press('slowdownButton');
        f.rewards.shift()(true);
        await reward;
        assert.equal(c.round.speedMultiplier, .72 ** i);
    }
    reward = press('slowdownButton');
    f.changeFeed(false, true);
    f.rewards.shift()(true);
    await reward;
    assert.equal(c.round.speedMultiplier, .72 ** 2, 'exiting invalidates pending reward');
    const positions = c.round.balls.map(ball => ball.x);
    advance(c, 4);
    assert.deepEqual(c.round.balls.map(ball => ball.x), positions);
    f.changeFeed(true, false);
    advance(c, 50);
    assert(c.resultOverlay.active && !c.hud.active);
    assert.equal(c.resultTitle.string, '挑战失败');
    press('replayButton');
    assert(c.hud.active && !c.resultOverlay.active);
    assert.equal(c.round.speedMultiplier, 1);
    assert.equal(c.round.remaining, 18);
    assert.equal(c.round.pocketed, 0);
    for (let i = 0; i < 1200 && !c.resultOverlay.active; i++) {
        if (c.round.balls.some(ball => ball.state === 'lane' && ball.x > 15 && ball.x <= 18)) tap();
        c.update(1 / 60);
    }
    assert(c.resultOverlay.active && !c.hud.active);
    assert.equal(c.resultTitle.string, '挑战成功');
    assert.equal(f.hits, 11);
    assert.equal(c.balls.filter(ball => ball.active && ball.position.y > 200).length, 10);
    await press('homeButton');
    assert.equal(f.home, 1);
    c.onDestroy();
    assert.equal(c.surface.callbacks.size, 0);
    assert.equal(events.callbacks.size, 0);
    assert.equal(f.listener, null);
    assert.equal(f.completed, 1);

    const normal = makeScene(false);
    advance(normal.c, .9);
    normal.f.muted = true;
    normal.c.surface.emit('down');
    normal.c.surface.emit('up');
    advance(normal.c, .15);
    assert.equal(normal.f.releases, 0, 'muting effects does not prevent shooting');
    assert.equal(normal.c.round.remaining, 17);
    assert.equal(normal.f.scheduled, 0);
    normal.c.backButton.node.emit('click');
    await normal.c.exitButton.node.emit('click');
    assert.equal(normal.f.home, 1);
    normal.c.onDestroy();
    assert.equal(normal.f.completed, 0);

    const firstAd = makeScene();
    assert(firstAd.c.slowdownButton.interactable);
    reward = firstAd.c.slowdownButton.node.emit('click');
    assert.equal(firstAd.f.scheduled, 1);
    firstAd.f.rewards.shift()(true);
    await reward;
    assert.equal(firstAd.c.round.speedMultiplier, .72);
    firstAd.c.onDestroy();
    console.log('PASS preview/first touch, pause, ads, stale rewards, success/failure, replay/home and listener cleanup');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
