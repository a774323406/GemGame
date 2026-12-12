export const MEADOW_AMMO = 6;
export const MEADOW_REFILL = 3;
export const MEADOW_FALL_TIME = 0.23;

// In the order in which the six targets are drawn, from the ridge to the foreground.
export const MEADOW_STAGES = [
    { goal: 3, scale: 1, depth: 0, speed: 1, travel: [43.4, 30.8, 64.1, 28.7, 37.4, 0] },
    { goal: 4, scale: 0.73, depth: 0.34, speed: 1.85, travel: [45, 33, 65, 32, 40, 0] },
] as const;
// Period in seconds and initial fraction of a round trip along each rail.
const RAIL_MOTION = [[4.24, 0.350], [3.78, 0.484], [3.26, 0.686], [3.16, 0.720], [3.99, 0.922]];

export type MeadowReward = 'slow' | 'supply' | 'revive';

export class MeadowScopeRound {
    readonly stage: typeof MEADOW_STAGES[number];
    readonly targets: { travel: number; offsetX: number; fallenAt: number | null }[];
    phase: 'playing' | 'won' | 'lost' = 'playing';
    ammo: number = MEADOW_AMMO;
    hits = 0;
    slowed = false;
    clock = 0;
    private movementClock = 0;

    constructor(readonly stageIndex: number) {
        this.stage = MEADOW_STAGES[stageIndex];
        if (!this.stage) throw new RangeError('Unknown meadow scope stage ' + stageIndex);
        this.targets = this.stage.travel.map(travel => ({ travel, offsetX: 0, fallenAt: null }));
        this.advance(0);
    }

    advance(dt: number): void {
        this.clock += dt;
        if (this.phase !== 'playing') return;
        this.movementClock += dt * this.stage.speed * (this.slowed ? 0.45 : 1);
        this.targets.forEach((target, i) => {
            if (RAIL_MOTION[i] && target.fallenAt === null) {
                const [period, start] = RAIL_MOTION[i];
                const phase = (this.movementClock / period + start) % 1;
                target.offsetX = target.travel * (1 - 4 * Math.abs(phase - 0.5));
            }
        });
    }

    // The scene supplies the frontmost upright face under the displayed reticle.
    fire(index: number): void {
        if (this.phase !== 'playing' || this.ammo <= 0) return;
        this.ammo--;
        const target = this.targets[index];
        if (target && target.fallenAt === null) {
            target.fallenAt = this.clock;
            this.hits++;
        }
        if (this.hits >= this.stage.goal) this.phase = 'won';
        else if (this.ammo === 0) this.phase = 'lost';
    }

    canReward(kind: MeadowReward): boolean {
        if (kind === 'revive') return this.phase === 'lost';
        return this.phase === 'playing' && (kind !== 'slow' || !this.slowed);
    }

    grant(kind: MeadowReward): void {
        if (!this.canReward(kind)) return;
        if (kind === 'slow') {
            this.slowed = true;
        } else {
            this.ammo += MEADOW_REFILL;
            if (kind === 'revive') this.phase = 'playing';
        }
    }
}

/** Point in the Plate artwork, normalised from its bottom left. The round rim
 * and the board's rounded wood edges count. Their narrow support posts do not. */
export function containsMeadowFace(x: number, y: number, board: boolean): boolean {
    if (board) {
        return x >= 17 / 176 && x <= 159 / 176 && y >= 0 && y <= 194 / 198;
    }
    const dx = (x - 0.50) / 0.486;
    const dy = (y - 0.617) / 0.374;
    return dx * dx + dy * dy <= 1;
}
