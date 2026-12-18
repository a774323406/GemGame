export const CAN_GOAL = 1000;
export const CAN_SHOTS = 3;
export const CAN_HEIGHT = 343;
export const HALF_CAN = 76;
export const AIM_LIMIT = 124;
export const SHOT_TIME = .115;
export const PIXELS_PER_METER = 5.55;

const AIM_SPEED = 270;
const REWIND_TIME = .96;

// Physics uses the 592 x 1280 recording's pixels and clockwise radians.
// The outline is a 92 x 152 rounded rectangle, including the rolled edges.
const STEP = 1 / 240;
const GRAVITY = 400;
const MAX_REBOUND_SPEED = 490; // Keep the rebound below the distance counter.
const AIR_DRAG = 33;
const GROUND_DRAG = 180;
const CORNER = 14;
const RIM_X = 46 - CORNER;
const RIM_Y = HALF_CAN - CORNER;
export const CAN_RADIUS = CORNER + Math.hypot(RIM_X, RIM_Y);
const ROLL_RADIUS = CORNER + 2 * (RIM_X + RIM_Y) / Math.PI;
const INERTIA = 3300; // Moment of inertia per unit mass, in px².

type CanPhase = 'aim' | 'shot' | 'flight' | 'reaction' | 'rewind' | 'won' | 'lost';
export type CanEvent = 'hit' | 'bounce' | 'happy' | 'sad';

function smooth(t: number): number {
    const x = Math.max(0, Math.min(1, t));
    return x * x * (3 - 2 * x);
}

function contactHeight(sin: number, cos: number): number {
    return CORNER + RIM_Y * Math.abs(cos) + RIM_X * Math.abs(sin);
}

export class FlyingCanRound {
    readonly stage: number;
    phase: CanPhase = 'aim';
    age = 0;
    shots = CAN_SHOTS;
    best = 0;
    aim = -AIM_LIMIT;
    distance = 0;
    height = CAN_HEIGHT;

    private direction = 1;
    private vx = 0;
    private vy = 0;
    private rotation = 0;
    private spin = 0;
    private rolling = false;
    private remainder = 0;
    private lastClang = -1;

    constructor(stage = 1) {
        this.stage = stage;
    }

    get angle(): number {
        return -this.rotation * 180 / Math.PI;
    }

    get speed(): number {
        return this.vx / PIXELS_PER_METER;
    }

    get finished(): boolean {
        return this.phase === 'won' || this.phase === 'lost';
    }

    get overGoal(): boolean {
        return this.best > CAN_GOAL;
    }

    get returning(): number {
        return this.phase === 'rewind' ? smooth(this.age / REWIND_TIME) : 0;
    }

    get showReaction(): boolean {
        return this.phase === 'reaction' || (this.finished && this.distance > 0);
    }

    fire(): boolean {
        if (this.phase !== 'aim' || !this.shots) return false;
        this.shots--;
        this.changePhase('shot');
        return true;
    }

    addShots(): void {
        if (this.phase !== 'aim' && this.phase !== 'lost') return;
        this.shots += CAN_SHOTS;
        if (this.phase === 'lost') this.resetAim();
    }

    tick(dt: number): CanEvent | null {
        if (this.finished || !Number.isFinite(dt) || dt <= 0) return null;
        this.age += dt;
        switch (this.phase) {
        case 'aim':
            this.aim += this.direction * AIM_SPEED * dt;
            if (Math.abs(this.aim) > AIM_LIMIT) {
                this.aim = this.direction * 2 * AIM_LIMIT - this.aim;
                this.direction *= -1;
            }
            break;
        case 'shot':
            if (this.age >= SHOT_TIME && Math.abs(this.aim) <= HALF_CAN) {
                this.launch();
                return 'hit';
            }
            if (this.age >= .68) this.changePhase(this.shots ? 'aim' : 'lost');
            break;
        case 'flight':
            return this.fly(dt);
        case 'reaction':
            if (this.age >= (this.overGoal || !this.shots ? 1.1 : .5)) {
                if (this.overGoal) this.changePhase('won');
                else this.changePhase(this.shots ? 'rewind' : 'lost');
            }
            break;
        case 'rewind':
            if (this.age >= REWIND_TIME) this.resetAim();
            break;
        }
        return null;
    }

    private changePhase(phase: CanPhase): void {
        this.phase = phase;
        this.age = 0;
    }

    private resetAim(): void {
        this.aim = -AIM_LIMIT;
        this.direction = 1;
        this.distance = 0;
        this.height = CAN_HEIGHT;
        this.rotation = 0;
        this.vx = this.vy = this.spin = 0;
        this.remainder = 0;
        this.lastClang = -1;
        this.rolling = false;
        this.changePhase('aim');
    }

    private launch(): void {
        // Fit the opening arc to the recording: the lower hit travels farther
        // before first contact, while the upper hit carries more spin.
        const offset = this.aim / HALF_CAN;
        const edge = offset * offset;
        this.vx = 810 - 17 * offset - edge * (120 + 60 * edge);
        this.vy = 180 - edge * (56 + 18 * edge);
        this.spin = 12.1 + 3.05 * offset;
        this.changePhase('flight');
    }

    private fly(dt: number): CanEvent | null {
        // Keep contact angles independent of the device's render frame rate.
        this.remainder += dt;
        let landed = false;
        while (this.remainder >= STEP) {
            this.remainder -= STEP;
            const drag = this.rolling ? GROUND_DRAG : AIR_DRAG;
            const oldVx = this.vx;
            this.vx = Math.max(0, this.vx - drag * STEP);
            this.distance += (oldVx + this.vx) * .5 * STEP / PIXELS_PER_METER;
            if (this.rolling) this.roll();
            else if (this.advanceAirborne()) landed = true;

            // Keep the peak even if the can rocks back across the finish line.
            this.best = Math.max(this.best, Math.round(this.distance * 10) / 10);
            if (this.phase === 'reaction') return this.overGoal ? 'happy' : 'sad';
        }
        // Two corners can touch within a few frames. Only merge the sound.
        if (!landed || this.age - this.lastClang < .1) return null;
        this.lastClang = this.age;
        return 'bounce';
    }

    private advanceAirborne(): boolean {
        this.height += (this.vy - .5 * GRAVITY * STEP) * STEP;
        this.vy -= GRAVITY * STEP;
        this.rotation += this.spin * STEP;
        this.spin *= 1 - .03 * STEP;
        if (this.height > CAN_RADIUS) return false;

        const sin = Math.sin(this.rotation);
        const cos = Math.cos(this.rotation);
        const depth = contactHeight(sin, cos);
        if (this.height > depth) return false;
        this.height = depth;

        // Horizontal lever arm of the lowest point. Its velocity includes
        // rotation, so a fast leading edge can hit even as the centre rises.
        const arm = RIM_X * Math.sign(sin) * cos - RIM_Y * Math.sign(cos) * sin;
        const incoming = this.spin * arm - this.vy;
        if (incoming <= 0) return false;

        // The rim springs back more than a flat end or a broad side impact.
        const restitution = .72 - .12 * cos ** 8 - .20 * sin ** 8;
        const normal = (1 + restitution) * incoming / (1 + arm * arm / INERTIA);
        this.vy = Math.min(MAX_REBOUND_SPEED, this.vy + normal);
        this.spin -= arm * normal / INERTIA;

        // Friction opposes slip at the contact point. Overspin feeds forward
        // motion, while a sliding or counter-rotating can loses momentum.
        const slip = this.vx - this.spin * depth;
        const limit = .17 * normal;
        const friction = Math.max(-limit, Math.min(limit, slip / (1 + depth * depth / INERTIA)));
        this.vx = Math.max(0, this.vx - friction);
        this.spin = (this.spin + friction * depth / INERTIA) * .98;

        const spin = Math.abs(this.spin);
        this.rolling = (this.vy < 90 && spin < 5) || (incoming < 80 && spin < 6)
            || (this.vx < 80 && this.vy < 190);
        if (this.rolling) this.vy = 0;
        return incoming > 80;
    }

    private roll(): void {
        if (this.vx > 0) {
            this.spin += (this.vx / ROLL_RADIUS - this.spin) * 12 * STEP;
        } else {
            // Tip onto the nearest side. The contact point pivots as the can
            // settles, so the amount and direction of rollback depend on tilt.
            const side = (Math.floor(this.rotation / Math.PI) + .5) * Math.PI;
            const tilt = side - this.rotation;
            this.spin += (140 * tilt - 17 * this.spin) * STEP;
            this.distance += this.spin * STEP * CORNER / PIXELS_PER_METER;
            if (Math.abs(tilt) < .004 && Math.abs(this.spin) < .04) {
                this.rotation = side;
                this.spin = 0;
                this.changePhase('reaction');
            }
        }
        this.rotation += this.spin * STEP;
        this.height = contactHeight(Math.sin(this.rotation), Math.cos(this.rotation));
    }
}
