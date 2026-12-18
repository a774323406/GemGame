const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('/Applications/Cocos/Creator/3.8.5/CocosCreator.app/Contents/Resources/app.asar.unpacked/node_modules/typescript');
const source = fs.readFileSync('assets/scripts/marbleBottleRules.ts', 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
const exportsObject = {};
vm.runInNewContext(output.outputText, { exports: exportsObject });
const { MarbleBottleRound, BOW, LANE_Y, LANE_EDGE } = exportsObject;

let contacts = 0;
const fresh = () => new MarbleBottleRound(() => contacts++);
const tap = r => { assert(r.beginDraw()); assert(r.release()); };
let r = fresh();
assert.equal(r.balls.length, 18);
assert.equal(r.remaining, 18);
assert.equal(r.balls.filter(b => Math.abs(b.x) <= LANE_EDGE).length, 4);
assert.equal(r.balls[1].x - r.balls[0].x, 193);
assert(!r.release());
assert(r.beginDraw());
assert(!r.beginDraw());
r.tick(.18);
assert.equal(r.bend, 1);
assert.equal(r.arrowTipY, BOW.tipY - BOW.drawLength);
assert.equal(r.remaining, 18);
r.cancelDraw();
assert.equal(r.bend, 0);
assert(!r.release());
assert(r.beginDraw());
r.tick((r.balls[0].x - 16) / 151);
assert.equal(contacts, 0, 'holding the bow never fires');
assert(r.release());
assert(!r.release());
r.tick(.065);
assert(r.arrowTipY > BOW.tipY && r.arrowTipY < LANE_Y);
assert.equal(r.balls[0].state, 'lane');
assert.equal(r.remaining, 18, 'release alone cannot pocket a marble');
assert(!r.beginDraw());
r.tick(.05);
assert.equal(r.balls[0].state, 'rising');
assert.equal(contacts, 1);
assert.equal(r.remaining, 17);
assert.equal(r.pocketed, 0);
assert(r.arrowOpacity < .15);
r.tick(.08);
assert(r.balls[0].y > 9 && Math.abs(r.balls[0].x) < 4);
r.tick(.22);
assert.equal(r.balls[0].state, 'stored');
assert(r.balls[0].vy < 0, 'first impact rebounds from the closed end');
assert.equal(r.pocketed, 1);
assert.equal(r.arrowOpacity, 1);
assert.equal(r.arrowTipY, BOW.tipY);
r.tick(.9);
assert.equal(r.balls[0].y, 320);
assert.equal(contacts, 1, 'bounces never count as fresh hits');

r = fresh();
tap(r);
r.tick(.45);
assert(r.arrowTipY > 100, 'a missed arrow travels through the bottle');
assert.equal(r.remaining, 18);
assert(!r.beginDraw());
r.tick(.45);
assert.equal(r.arrowTipY, BOW.tipY);
assert.equal(contacts, 1);
const x = r.balls[0].x;
r.tick(NaN);
r.tick(-1);
assert.equal(r.balls[0].x, x);
r.slowDown();
r.slowDown();
assert.equal(r.speedMultiplier, .72 ** 2);
r.tick(.1);
assert(Math.abs(r.balls[0].x - x + 15.1 * .72 ** 2) < 1e-8);
tap(r);
r.tick(.31);
assert.equal(r.pocketed, 1, 'quick tap shoots without a minimum hold, even under slowdown');

for (const fps of [15, 30, 60, 120]) {
    for (const atRelease of [-12, -5, 0, 16, 30, 37, 45]) {
        const game = fresh();
        game.tick((game.balls[0].x - atRelease) / 151);
        tap(game);
        for (let i = 0; i < fps * .35; i++) game.tick(1 / fps);
        const state = atRelease < -8 || atRelease > 40 ? 'lane' : atRelease < 0 || atRelease > 32 ? 'falling' : 'stored';
        assert.equal(game.balls[0].state, state, 'contact at ' + atRelease + ', fps ' + fps);
        assert.equal(game.pocketed, state === 'stored' ? 1 : 0);
        if (state === 'falling') {
            assert(game.balls[0].y < LANE_Y);
            game.tick(.8);
            assert.equal(game.balls[0].state, 'gone');
        }
    }
}

function play(previewTime, firstShot, shotCount) {
    const round = fresh();
    round.startAtPreview(previewTime);
    const previous = new Set();
    let shot = 0;
    for (let frame = 0; frame < 1800 && round.phase === 'playing'; frame++) {
        const aligned = round.balls.find(ball => ball.state === 'lane' && ball.x >= 0 && ball.x <= 18);
        if (aligned && !previous.has(aligned)) {
            previous.add(aligned);
            if (previous.size >= firstShot && shot < shotCount) {
                tap(round);
                shot++;
            }
        }
        round.tick(1 / 60);
    }
    return { round, opportunities: previous.size };
}
for (const time of [0, .2, .605, 1.009, 1.03, 6.91, 24.1, 1001.123]) {
    let game = play(time, 1, 0);
    assert.equal(game.opportunities, 18, 'all 18 get a turn after any length of preview');
    assert.equal(game.round.phase, 'failure');
    assert.equal(game.round.remaining, 0);
    game = play(time, 9, 10);
    assert.equal(game.round.phase, 'success', 'a tenth pocket on the last marble wins');
    assert.equal(game.round.pocketed, 10);
    assert(!game.round.beginDraw());
    game.round.tick(.45);
    const stored = game.round.balls.filter(b => b.state === 'stored');
    assert.equal(stored.length, 10);
    for (const b of stored) {
        assert(Math.abs(b.x) <= 26 && b.y >= 148 && b.y <= 320, 'stack stays inside the bottle');
        assert(stored.every(a => a === b || Math.hypot(a.x - b.x, a.y - b.y) > 20), 'no overlapping centers');
    }
}
r = play(.2, 10, 9).round;
assert.equal(r.phase, 'failure');
assert.equal(r.pocketed, 9);
r = play(0, 1, 10).round;
assert.equal(r.phase, 'success');
assert(r.remaining > 0, 'victory ends the stream immediately at ten');
console.log('PASS bow, quick tap, timing, rim, rebound, slowdown, preview, 18 chances, last-ball win/loss and early victory');
