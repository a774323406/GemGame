export const ORBIT_PEEL_STAGES = [
    { name: '番茄', degreesPerSecond: 270, diameter: 522, centerY: 96 },
    { name: '苹果', degreesPerSecond: 180, diameter: 522, centerY: 96 },
] as const;

export const PEEL_COUNT = 8;
export const SECTOR_DEGREES = 360 / PEEL_COUNT;
export const PEEL_FLIGHT_SECONDS = .55;
const ROUND_SECONDS = 60;
const REVIVE_MIN_SECONDS = 15;
const MIN_DEGREES_PER_SECOND = 30;
const RISE_SECONDS = .14;
const RETURN_SECONDS = .22;
const STROKE_SECONDS = RISE_SECONDS + RETURN_SECONDS;
const COMBO_SECONDS = 1.4;

export interface OrbitPeelPiece {
    removed: boolean;
    cutAngle: number;
    flightAge: number;
}

export class OrbitPeelRound {
    readonly stage: typeof ORBIT_PEEL_STAGES[number];
    readonly pieces: OrbitPeelPiece[] = Array.from({ length: PEEL_COUNT }, () => ({
        removed: false, cutAngle: 0, flightAge: 0,
    }));
    phase: 'ready' | 'playing' | 'success' | 'failure' = 'ready';
    failureReason: 'gap' | 'timeout' | null = null;
    angle = SECTOR_DEGREES / 2;
    timeLeft = ROUND_SECONDS;
    speedMultiplier = 1;
    cleared = 0;
    score: number;
    combo = 0;
    private comboLeft = 0;
    private strokeAge = -1;
    private cutPending = false;

    constructor(readonly stageNumber = 1, readonly startingScore = 0) {
        this.stage = ORBIT_PEEL_STAGES[stageNumber - 1];
        if (!this.stage) throw new RangeError(`Unknown orbit peel stage: ${stageNumber}`);
        this.score = startingScore;
    }

    get angularSpeed(): number { return this.stage.degreesPerSecond * this.speedMultiplier; }

    get canSlowDown(): boolean {
        return (this.phase === 'ready' || this.phase === 'playing') && this.angularSpeed > MIN_DEGREES_PER_SECOND + 1e-8;
    }

    get knifeExtension(): number {
        if (this.strokeAge < 0) return 0;
        if (this.strokeAge <= RISE_SECONDS) return this.strokeAge / RISE_SECONDS;
        return Math.max(0, 1 - (this.strokeAge - RISE_SECONDS) / RETURN_SECONDS);
    }

    start(): void {
        if (this.phase === 'ready') this.phase = 'playing';
    }

    strike(): boolean {
        if (this.phase !== 'playing' || this.strokeAge >= 0) return false;
        this.strokeAge = 0;
        this.cutPending = true;
        return true;
    }

    slowDown(): void {
        if (this.canSlowDown) this.speedMultiplier = Math.max(MIN_DEGREES_PER_SECOND / this.stage.degreesPerSecond, this.speedMultiplier * .72);
    }

    revive(): boolean {
        if (this.phase !== 'failure') return false;
        this.timeLeft = this.failureReason === 'timeout' ? ROUND_SECONDS : Math.max(this.timeLeft, REVIVE_MIN_SECONDS);
        this.phase = 'playing';
        this.failureReason = null;
        this.comboLeft = 0;
        this.combo = 0;
        this.strokeAge = -1;
        this.cutPending = false;
        return true;
    }

    tick(dt: number): void {
        if (!Number.isFinite(dt) || dt <= 0) return;
        if (this.phase === 'ready') {
            this.rotate(dt);
            return;
        }

        // Resolve contact at the exact instant the tip reaches the fruit, even across a slow frame.
        if (this.phase === 'playing' && this.cutPending) {
            const toContact = Math.max(0, RISE_SECONDS - this.strokeAge);
            if (toContact <= dt && toContact < this.timeLeft) {
                this.advance(toContact);
                this.strokeAge = RISE_SECONDS;
                this.cutPending = false;
                this.cut();
                dt -= toContact;
            }
        }
        this.advance(dt);
    }

    private rotate(dt: number): void {
        this.angle = (this.angle + dt * this.angularSpeed) % 360;
    }

    private advance(dt: number): void {
        if (this.phase === 'playing') {
            const live = Math.min(dt, this.timeLeft);
            this.rotate(live);
            this.comboLeft = Math.max(0, this.comboLeft - live);
            if (this.comboLeft === 0) this.combo = 0;
            this.timeLeft = Math.max(0, this.timeLeft - live);
            if (this.timeLeft === 0) {
                this.phase = 'failure';
                this.failureReason = 'timeout';
            }
        }
        if (this.strokeAge >= 0) {
            this.strokeAge += dt;
            if (this.strokeAge >= STROKE_SECONDS) this.strokeAge = -1;
        }
        for (const piece of this.pieces) {
            if (piece.removed && piece.flightAge < PEEL_FLIGHT_SECONDS) {
                piece.flightAge = Math.min(PEEL_FLIGHT_SECONDS, piece.flightAge + dt);
            }
        }
    }

    private cut(): void {
        // Cocos radial fill starts at three o'clock and advances counterclockwise.
        const localAngle = (270 - this.angle + 360) % 360;
        const piece = this.pieces[Math.floor(localAngle / SECTOR_DEGREES)];
        if (piece.removed) {
            this.phase = 'failure';
            this.failureReason = 'gap';
            this.combo = 0;
            this.comboLeft = 0;
            return;
        }
        piece.removed = true;
        piece.cutAngle = this.angle;
        piece.flightAge = 0;
        this.cleared++;
        this.combo++;
        this.comboLeft = COMBO_SECONDS;
        this.score += 10 * this.combo;
        if (this.cleared === PEEL_COUNT) this.phase = 'success';
    }
}
