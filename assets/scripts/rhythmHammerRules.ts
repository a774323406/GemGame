export const RAIL_WIDTH = 750;
export const NAIL_TARGET = 18;
export const HAMMER_X = 44;
export const NAIL_SINK = 102;
const BATCH_SIZE = 20;
const RAIL_SPEED = 310;
const CONTACT_WINDOW = 48;
const CONTACT_TIME = .058;
const HOLD_UNTIL = .091;
const SWING_END = .22;
const SINK_TIME = .055;
const SLOW_SECONDS = 20;

type Phase = 'ready' | 'playing' | 'won' | 'lost';
export type HammerContact = 'hit' | 'empty';
export interface RailNail {
    x: number;
    state: 'up' | 'driven' | 'passed';
    sink: number;
}

/** All positions use the same 750-unit rail as the scene, measured from its center. */
export class RhythmHammerRound {
    nails: RailNail[] = [];
    phase: Phase = 'ready';
    hits = 0;
    combo = 0;
    bestCombo = 0;
    scroll = 0;
    slowRemaining = 0;
    private swingAge = -1;

    constructor() {
        this.fillRail(BATCH_SIZE);
    }

    get finished(): boolean { return this.phase === 'won' || this.phase === 'lost'; }
    get canSlow(): boolean { return !this.finished && this.slowRemaining === 0; }

    get hammerAngle(): number {
        const rest = -55;
        if (this.swingAge < 0) return rest;
        if (this.swingAge < CONTACT_TIME) {
            const t = this.swingAge / CONTACT_TIME;
            return rest * (1 - t * t);
        }
        if (this.swingAge <= HOLD_UNTIL) return 0;
        const t = (this.swingAge - HOLD_UNTIL) / (SWING_END - HOLD_UNTIL);
        return rest * (1 - (1 - t) * (1 - t));
    }

    private gap(): number { return 194 + Math.random() * 74; }

    private fillRail(count: number): void {
        let x = -RAIL_WIDTH / 2 + 24;
        this.nails = Array.from({ length: count }, () => {
            const nail: RailNail = { x, state: 'up', sink: 0 };
            x -= this.gap();
            return nail;
        });
    }

    private recycleFirst(): void {
        const first = this.nails.shift();
        const tail = this.nails[this.nails.length - 1];
        first.x = Math.min(-RAIL_WIDTH / 2 - 40, tail.x - this.gap());
        this.nails.push(first);
    }

    private startBatch(): void {
        if (this.phase !== 'ready') return;
        // Keep the nails the player aimed at. Already-passed preview nails go to the tail.
        while (this.nails[0].x > HAMMER_X + CONTACT_WINDOW) this.recycleFirst();
        this.phase = 'playing';
    }

    swing(): boolean {
        if (this.finished || this.swingAge >= 0) return false;
        this.startBatch();
        this.swingAge = 0;
        return true;
    }

    tick(dt: number): HammerContact | null {
        if (!Number.isFinite(dt) || dt <= 0) return null;
        const age = this.swingAge;
        let contact: HammerContact | null = null;
        if (age >= 0 && age < CONTACT_TIME && age + dt >= CONTACT_TIME) {
            const toContact = CONTACT_TIME - age;
            this.advance(toContact);
            if (!this.finished) contact = this.strikeNail();
            this.advance(dt - toContact);
        } else {
            this.advance(dt);
        }
        if (age >= 0) this.swingAge = age + dt >= SWING_END ? -1 : age + dt;
        return contact;
    }

    private advance(dt: number): void {
        const slowed = Math.min(dt, this.slowRemaining);
        const distance = this.finished ? 0 : RAIL_SPEED * (dt - .5 * slowed);
        if (this.phase === 'playing') this.slowRemaining = Math.max(0, this.slowRemaining - dt);
        this.scroll = (this.scroll + distance) % RAIL_WIDTH;
        for (const nail of this.nails) {
            nail.x += distance;
            if (nail.state === 'driven') nail.sink = Math.min(1, nail.sink + dt / SINK_TIME);
            if (this.phase === 'playing' && nail.state === 'up' && nail.x > HAMMER_X + CONTACT_WINDOW) {
                nail.state = 'passed';
                this.combo = 0;
            }
        }
        if (this.phase === 'ready') {
            while (this.nails[0].x > RAIL_WIDTH / 2 + 40) this.recycleFirst();
        } else if (this.phase === 'playing' && this.nails.every(nail => nail.state !== 'up')) {
            this.phase = 'lost';
        }
    }

    private strikeNail(): HammerContact {
        const nail = this.nails.find(n => n.state === 'up' && Math.abs(n.x - HAMMER_X) <= CONTACT_WINDOW);
        if (!nail) {
            this.combo = 0;
            return 'empty';
        }
        nail.state = 'driven';
        this.hits++;
        this.combo++;
        this.bestCombo = Math.max(this.combo, this.bestCombo);
        if (this.hits === NAIL_TARGET) this.phase = 'won';
        return 'hit';
    }

    slow(): void {
        if (!this.canSlow) return;
        this.startBatch();
        this.slowRemaining = SLOW_SECONDS;
    }

    revive(): void {
        if (this.phase !== 'lost') return;
        this.fillRail(NAIL_TARGET - this.hits + 2);
        this.combo = 0;
        this.swingAge = -1;
        this.phase = 'ready';
    }
}
