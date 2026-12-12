export const ICE_FISH_PER_STAGE = 15;
export const ICE_CASTS_PER_STAGE = 5;
export const ICE_DIVE_SECONDS = .84;
const RETURN_SECONDS = .88;
const CAST_SECONDS = ICE_DIVE_SECONDS + RETURN_SECONDS;
const STAGE_TWO_SPEED = 1.30;
const SLOW_SPEED = .65;
// The 136×74 sprite faces right. Its body and tail root lie slightly
// forward of the center of the frame.
const BODY_FORWARD_OFFSET = 6;
const CONTACT_HALF_WIDTH = 56;
const FISH_HALF_HEIGHT = 21;

type FishingPhase = 'ready' | 'descending' | 'returning' | 'success' | 'failure';

export interface LakeFish {
    depth: number; // Fraction of the travel from the submerged resting tip to the bottom of the cast.
    reach: number;
    speed: number;
    crossing: number;
    heading: number;
    x: number;
    direction: number;
    state: 'swimming' | 'hooked' | 'landed';
    slot: number;
    hookedAt: number;
}

export type IceFishingEvent =
    | { kind: 'hook'; depth: number; count: number }
    | { kind: 'haul'; count: number; points: number };

// Each trio converges beneath the hole at successive depths. Members travelling
// in opposite directions separate again, giving the player a visible timing cue.
const SHOALS = [
    { castAt: 0,     reach: 297, speed: 112, heading:  1, depths: [.19, .43, .70] },
    { castAt: 2.55,  reach: 284, speed: 135, heading: -1, depths: [.32, .56, .83] },
    { castAt: 5.10,  reach: 299, speed: 145, heading: -1, depths: [.23, .51, .91] },
    { castAt: 7.95,  reach: 296, speed: 126, heading: -1, depths: [.36, .65, .86] },
    { castAt: 10.45, reach: 302, speed: 130, heading: -1, depths: [.14, .46, .76] },
];

function setSwimPose(fish: LakeFish, clock: number): void {
    const lap = 4 * fish.reach;
    const travel = fish.reach + (clock - fish.crossing) * fish.speed;
    const along = ((travel % lap) + lap) % lap;
    fish.x = fish.heading * (fish.reach - Math.abs(along - 2 * fish.reach));
    fish.direction = along < 2 * fish.reach ? fish.heading : -fish.heading;
}

function stockLake(stage: number): LakeFish[] {
    const fish: LakeFish[] = [];
    const stageSpeed = stage === 2 ? STAGE_TWO_SPEED : 1;
    for (const shoal of SHOALS) {
        shoal.depths.forEach((depth, member) => {
            const swimmer: LakeFish = {
                depth, reach: shoal.reach, speed: shoal.speed,
                crossing: shoal.castAt + (ICE_DIVE_SECONDS * depth + (member - 1) * .065) * stageSpeed,
                heading: member === 1 ? -shoal.heading : shoal.heading,
                x: 0, direction: 1, state: 'swimming', slot: -1, hookedAt: 0,
            };
            setSwimPose(swimmer, 0);
            fish.push(swimmer);
        });
    }
    return fish;
}

export function iceHaulPoints(count: number): number {
    // The first fish earns 100, the second adds 150, the third adds 200, etc.
    return count * (100 + 25 * (count - 1));
}

/** Exact time of first contact between a descending tip and a moving fish body. */
function firstContact(fish: LakeFish, clock: number, rate: number, halfDepth: number, age: number): number {
    const enter = Math.max(age, (fish.depth - halfDepth) * ICE_DIVE_SECONDS);
    const leave = Math.min(1, fish.depth + halfDepth) * ICE_DIVE_SECONDS;
    if (enter > leave) return Infinity;
    const swimEnter = clock + enter * rate;
    const swimLeave = clock + leave * rate;

    // The reflected path crosses x=0 every half lap. Intersect the first
    // horizontal overlap interval with the time the fork spends at this depth.
    const halfLap = 2 * fish.reach / fish.speed;
    const margin = CONTACT_HALF_WIDTH / fish.speed;
    const bodyCrossing = fish.crossing - BODY_FORWARD_OFFSET / fish.speed;
    const next = Math.ceil((swimEnter - margin - bodyCrossing) / halfLap);
    const crossing = bodyCrossing + next * halfLap;
    const contact = Math.max(swimEnter, crossing - margin);
    return contact <= swimLeave ? (contact - clock) / rate : Infinity;
}

export class IceFishingRound {
    stage = 1;
    phase: FishingPhase = 'ready';
    fish = stockLake(1);
    casts = ICE_CASTS_PER_STAGE;
    landed = 0;
    hooked = 0;
    score = 0;
    slowed = false;
    reviveUsed = false;
    swimClock = 0;
    castAge = 0;
    private clockAtAgeZero = 0;
    private contactHalfDepth = FISH_HALF_HEIGHT / 720;
    private contacts: { fish: LakeFish; at: number }[] = [];

    get swimRate(): number {
        return (this.stage === 2 ? STAGE_TWO_SPEED : 1) * (this.slowed ? SLOW_SPEED : 1);
    }

    get forkDepth(): number {
        if (this.phase === 'descending') return this.castAge / ICE_DIVE_SECONDS;
        if (this.phase === 'returning') return (CAST_SECONDS - this.castAge) / RETURN_SECONDS;
        return 0;
    }

    get canSlow(): boolean {
        if (this.slowed || this.landed + this.hooked === ICE_FISH_PER_STAGE) return false;
        return this.phase === 'ready' || this.phase === 'descending' || (this.phase === 'returning' && this.casts > 0);
    }
    get canRevive(): boolean { return this.phase === 'failure' && !this.reviveUsed; }

    cast(diveDistance = 720): boolean {
        if (this.phase !== 'ready' || this.casts <= 0) return false;
        this.casts--;
        this.phase = 'descending';
        this.castAge = 0;
        this.contactHalfDepth = FISH_HALF_HEIGHT / (Number.isFinite(diveDistance) && diveDistance > 0 ? diveDistance : 720);
        this.queueRemainingContacts();
        return true;
    }

    private queueRemainingContacts(): void {
        // At any future cast age t, the fish clock will be this intercept + t * rate.
        // Reanchor here when a reward changes their speed during a dive.
        const rate = this.swimRate;
        this.clockAtAgeZero = this.swimClock - this.castAge * rate;
        this.contacts.length = 0;
        for (const fish of this.fish) {
            if (fish.state !== 'swimming') continue;
            const at = firstContact(fish, this.clockAtAgeZero, rate, this.contactHalfDepth, this.castAge);
            if (Number.isFinite(at)) this.contacts.push({ fish, at });
        }
        this.contacts.sort((a, b) => a.at - b.at);
    }

    advance(dt: number): IceFishingEvent[] {
        const events: IceFishingEvent[] = [];
        if (!Number.isFinite(dt) || dt <= 0 || this.phase === 'success' || this.phase === 'failure') return events;
        if (this.phase === 'ready') {
            this.swim(dt);
            return events;
        }

        const step = Math.min(dt, CAST_SECONDS - this.castAge);
        this.castAge = Math.min(CAST_SECONDS, this.castAge + step);
        // Contacts are scheduled only for the downward sweep. Splitting a frame
        // into several updates gives the same catch, order, and haul.
        while (this.contacts.length && this.contacts[0].at <= this.castAge) {
            const { fish, at } = this.contacts.shift()!;
            setSwimPose(fish, this.clockAtAgeZero + at * this.swimRate);
            fish.state = 'hooked';
            fish.slot = this.hooked++;
            fish.hookedAt = at;
            events.push({ kind: 'hook', depth: fish.depth, count: this.hooked });
        }
        this.swim(step);
        if (this.castAge >= ICE_DIVE_SECONDS) this.phase = 'returning';
        if (this.castAge < CAST_SECONDS) return events;

        const points = iceHaulPoints(this.hooked);
        events.push({ kind: 'haul', count: this.hooked, points });
        this.landed += this.hooked;
        this.score += points;
        for (const fish of this.fish) if (fish.state === 'hooked') fish.state = 'landed';
        this.hooked = 0;
        if (this.landed === ICE_FISH_PER_STAGE) this.phase = 'success';
        else if (this.casts === 0) this.phase = 'failure';
        else {
            this.phase = 'ready';
            this.swim(dt - step);
        }
        return events;
    }

    private swim(dt: number): void {
        this.swimClock += dt * this.swimRate;
        for (const fish of this.fish) {
            if (fish.state === 'swimming') setSwimPose(fish, this.swimClock);
        }
    }

    slowDown(): boolean {
        if (!this.canSlow) return false;
        this.slowed = true;
        if (this.phase === 'descending') this.queueRemainingContacts();
        return true;
    }

    revive(): boolean {
        if (!this.canRevive) return false;
        this.reviveUsed = true;
        this.casts += 2;
        this.phase = 'ready';
        return true;
    }

    nextStage(): boolean {
        if (this.stage !== 1 || this.phase !== 'success') return false;
        this.stage = 2;
        this.fish = stockLake(this.stage);
        this.phase = 'ready';
        this.casts = ICE_CASTS_PER_STAGE;
        this.landed = 0;
        this.hooked = 0;
        this.slowed = false;
        this.swimClock = 0;
        this.castAge = 0;
        return true;
    }
}
