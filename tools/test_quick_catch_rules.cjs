const assert = require('node:assert/strict');
const { QuickCatchRound, CONTACT_TIME, ORBIT_SPEED, TARGET_COUNT } = require('../assets/scripts/quickCatchRules.ts');

// 71 ms + 19 ms reaches 90 ms, although 0.09 - 0.071 is slightly more than 0.019.
const contactMs = Math.round(CONTACT_TIME * 1000);
for (let first = 1; first < contactMs; first++) {
  const round = new QuickCatchRound();
  round.reach();
  assert.equal(round.tick(first / 1000), null);
  assert.equal(round.tick((contactMs - first) / 1000), 'hit', `contact split at ${first} ms`);
  assert.equal(round.tick(.5), null);
  assert.equal(round.hits, 1);
}

const last = new QuickCatchRound(4);
last.phaseAngle = 360 - ORBIT_SPEED * CONTACT_TIME;
last.remaining = CONTACT_TIME;
last.hits = TARGET_COUNT - 1;
last.reach();
last.tick(.071);
last.tick(.1);
assert.equal(last.phase, 'won', 'a final catch at the buzzer wins');

const late = new QuickCatchRound();
late.remaining = CONTACT_TIME - .001;
late.reach();
late.tick(.2);
assert.equal(late.phase, 'lost');
assert.equal(late.hits, 0);
assert(late.revive());
assert.equal(late.remaining, 15);
late.tick(15);
assert.equal(late.hits, 0, 'a timed-out stroke must not carry over');
assert(!late.revive());
console.log('PASS quick catch contact timing, timeout and revive');
