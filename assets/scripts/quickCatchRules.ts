export const CATCH_STAGES = [
    { animal: '水母', tool: 'scoop', tolerance: 15 },
    { animal: '小丑鱼', tool: 'spear', tolerance: 14 },
    { animal: '青蛙', tool: 'hand', tolerance: 14 },
    { animal: '海马', tool: 'spear', tolerance: 13 },
    { animal: '螃蟹', tool: 'hand', tolerance: 13 },
] as const;

export const TARGET_COUNT = 8;
export const ORBIT_SPEED = 110;
export const CONTACT_TIME = .09;
export const STROKE_TIME = .17;
export const CAPTURE_TIME = .31;
export const EXTRA_SECONDS = 15;
const SLOT_ANGLE = 360 / TARGET_COUNT;
const SLOW_FACTOR = .45;
const SLOW_SECONDS = 8;
const TIME_EPSILON = 1e-9;

export class QuickCatchRound {
    readonly stage: number;
    readonly targets = Array.from({ length: TARGET_COUNT }, () => ({ age: -1, angle: 0 }));
    phase: 'playing' | 'won' | 'lost' = 'playing';
    phaseAngle = SLOT_ANGLE / 2;
    strokeAge = STROKE_TIME;
    remaining = 60;
    elapsed = 0;
    slowLeft = 0;
    hits = 0;
    attempts = 0;
    combo = 0;
    bestCombo = 0;
    score = 0;
    bonus = 0;
    private revived = false;
    private lastHit = -Infinity;

    constructor(stage = 0) {
        this.stage = stage;
    }

    get config() { return CATCH_STAGES[this.stage]; }
    get finalStage(): boolean { return this.stage === CATCH_STAGES.length - 1; }
    get canRevive(): boolean { return this.phase === 'lost' && !this.revived; }
    get canSlow(): boolean { return this.phase === 'playing' && this.slowLeft === 0; }
    get rating(): string {
        const accuracy = this.hits / Math.max(1, this.attempts);
        if (accuracy >= .9) return '一级';
        if (accuracy >= .7) return '二级';
        return accuracy >= .5 ? '三级' : '新手';
    }

    // Zero is the bottom of the circle. A captured slot stays empty as the others turn.
    angleAt(slot: number): number {
        return (this.phaseAngle + slot * SLOT_ANGLE) % 360;
    }

    preview(seconds: number): void {
        this.phaseAngle = (this.phaseAngle + seconds * ORBIT_SPEED) % 360;
    }

    reach(): boolean {
        if (this.phase !== 'playing' || this.strokeAge < STROKE_TIME) return false;
        this.attempts++;
        this.strokeAge = 0;
        return true;
    }

    private contact(): 'hit' | 'miss' {
        const slot = (TARGET_COUNT - Math.round(this.phaseAngle / SLOT_ANGLE)) % TARGET_COUNT;
        const target = this.targets[slot];
        const angle = this.angleAt(slot);
        if (target.age >= 0 || Math.min(angle, 360 - angle) > this.config.tolerance) {
            this.combo = 0;
            return 'miss';
        }
        target.age = 0;
        target.angle = angle;
        this.hits++;
        this.combo = this.elapsed - this.lastHit <= .7 ? this.combo + 1 : 1;
        this.lastHit = this.elapsed;
        this.bestCombo = Math.max(this.bestCombo, this.combo);
        this.score += 350 + (this.combo - 1) * 450;
        if (this.hits === TARGET_COUNT) {
            this.phase = 'won';
            this.bonus = Math.ceil(this.remaining) * 10;
        }
        return 'hit';
    }

    private advance(seconds: number): void {
        this.strokeAge = Math.min(STROKE_TIME, this.strokeAge + seconds);
        for (const target of this.targets) {
            if (target.age >= 0) target.age += seconds;
        }
        if (this.phase !== 'playing') return;
        const active = Math.min(seconds, this.remaining);
        const slowed = Math.min(active, this.slowLeft);
        this.preview(active - slowed + slowed * SLOW_FACTOR);
        this.slowLeft -= slowed;
        this.remaining -= active;
        if (this.remaining < TIME_EPSILON) this.remaining = 0;
        this.elapsed += active;
    }

    tick(seconds: number): 'hit' | 'miss' | null {
        if (!(seconds > 0) || !Number.isFinite(seconds)) return null;
        let result: 'hit' | 'miss' | null = null;
        const untilContact = CONTACT_TIME - this.strokeAge;
        // Sample at full extension, even if a frame spans both the strike and the timeout.
        const available = Math.min(seconds, this.remaining);
        if (this.phase === 'playing' && untilContact > 0 && untilContact <= available + TIME_EPSILON) {
            const step = Math.min(untilContact, available);
            this.advance(step);
            this.strokeAge = CONTACT_TIME;
            result = this.contact();
            seconds -= step;
        }
        this.advance(seconds);
        if (this.phase === 'playing' && this.remaining === 0) {
            this.phase = 'lost';
            this.strokeAge = STROKE_TIME;
            this.combo = 0;
        }
        return result;
    }

    slow(): boolean {
        if (!this.canSlow) return false;
        this.slowLeft = SLOW_SECONDS;
        return true;
    }

    addTime(): boolean {
        if (this.phase !== 'playing') return false;
        this.remaining += EXTRA_SECONDS;
        return true;
    }

    revive(): boolean {
        if (!this.canRevive) return false;
        this.revived = true;
        this.remaining = EXTRA_SECONDS;
        this.phase = 'playing';
        return true;
    }
}
