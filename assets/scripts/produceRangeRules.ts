/** All positions are in the playfield's 750-unit, fixed-width coordinate system. */
export const RANGE_BOARD = {
    muzzleX: 110,
    gateX: -95,
    gateHalfWidth: 55,
    tipInset: 1,
    tipHeight: 94,
    targetX: -246,
    ballRadius: 6,
} as const;

// opening is the full visible distance between the two wooden tips.
export const RANGE_STAGES = [
    {
        name: '水果', ammo: 5, amplitude: 300, angularSpeed: 2.2,
        targets: [
            { frame: 0, diameter: 244, opening: 60 },
            { frame: 1, diameter: 198, opening: 42 },
            { frame: 2, diameter: 160, opening: 30 },
        ],
    },
    {
        name: '蔬菜', ammo: 6, amplitude: 335, angularSpeed: 2.9,
        targets: [
            { frame: 3, diameter: 234, opening: 42 },
            { frame: 4, diameter: 184, opening: 28 },
            { frame: 5, diameter: 150, opening: 16 },
        ],
    },
] as const;

export const RANGE_REFILL = 3;
const SHOT_SPEED = 1550;
const BREAK_TIME = .38;
const BOUNCE_TIME = .23;

export type RangeReward = 'slow' | 'supply' | 'revive';
type Phase = 'playing' | 'won' | 'lost';
export interface RangeImpact {
    kind: 'target' | 'wood' | 'miss';
    x: number;
    y: number;
}

export class ProduceRangeRound {
    readonly stage: typeof RANGE_STAGES[number];
    phase: Phase = 'playing';
    ammo: number;
    cleared = 0;
    slowed = false;
    shot: { x: number; impact: RangeImpact } | null = null;
    impact: RangeImpact | null = null;
    impactAge = 0;
    launcherY = 0;
    private angle = 0;

    constructor(readonly stageIndex = 0) {
        this.stage = RANGE_STAGES[stageIndex];
        if (!this.stage) throw new RangeError('Unknown produce range stage ' + stageIndex);
        this.ammo = this.stage.ammo;
    }

    get target() {
        return this.stage.targets[Math.min(this.cleared, this.stage.targets.length - 1)];
    }

    get impactProgress(): number {
        if (!this.impact) return 1;
        return Math.min(1, this.impactAge / (this.impact.kind === 'target' ? BREAK_TIME : BOUNCE_TIME));
    }

    get gateOffset(): number {
        let opening: number = this.target.opening;
        if (this.impact?.kind === 'target' && this.phase !== 'won') {
            const previous = this.stage.targets[this.cleared - 1].opening;
            opening = previous + (opening - previous) * this.impactProgress;
        }
        return opening / 2 - RANGE_BOARD.tipInset;
    }

    fire(): boolean {
        if (this.phase !== 'playing' || this.shot || this.impact || this.ammo <= 0) return false;
        this.ammo--;
        this.shot = { x: RANGE_BOARD.muzzleX, impact: this.trace(this.launcherY) };
        return true;
    }

    /** The gate and target stay still throughout an individual shot. Resolve their
     * first contact along the entire horizontal path, even on a slow frame. */
    private trace(y: number): RangeImpact {
        const { ballRadius, gateX, gateHalfWidth, tipHeight, targetX } = RANGE_BOARD;
        const depth = Math.abs(y) - this.target.opening / 2;
        if (depth >= -ballRadius) {
            // Expand the sloping edge by the pellet's radius, including the round
            // contacts at the tip and shoulder. Nine-slicing keeps the tip height fixed.
            const normalY = gateHalfWidth / Math.hypot(gateHalfWidth, tipHeight);
            const onEdge = Math.max(0, Math.min(tipHeight, depth + ballRadius * normalY));
            const dy = Math.max(0, onEdge - depth);
            const reach = onEdge * gateHalfWidth / tipHeight + Math.sqrt(Math.max(0, ballRadius ** 2 - dy ** 2));
            return { kind: 'wood', x: gateX + reach, y };
        }
        const radius = this.target.diameter * .45 + ballRadius;
        if (Math.abs(y) <= radius) {
            return { kind: 'target', x: targetX + Math.sqrt(radius * radius - y * y), y };
        }
        return { kind: 'miss', x: -390, y };
    }

    private moveLauncher(dt: number): void {
        const speed = this.stage.angularSpeed * (1 + .08 * this.cleared) * (this.slowed ? .55 : 1);
        this.angle = (this.angle + dt * speed) % (Math.PI * 2);
        const nextY = Math.sin(this.angle) * this.stage.amplitude;
        const clearance = this.target.opening / 2 - RANGE_BOARD.ballRadius;
        // If a frame crosses the entire passable band, show the crossing once.
        // Shooting uses this same displayed pose. The sweep clock keeps its speed.
        const crossed = (this.launcherY <= -clearance && nextY >= clearance)
            || (this.launcherY >= clearance && nextY <= -clearance);
        this.launcherY = crossed ? 0 : nextY;
    }

    step(dt: number): RangeImpact | null {
        if (!(dt > 0) || !Number.isFinite(dt)) return null;
        if (this.impact) {
            this.impactAge += dt;
            if (this.impactProgress >= 1) this.impact = null;
        }
        if (this.phase !== 'playing') return null;

        this.moveLauncher(dt);
        if (!this.shot) return null;
        this.shot.x -= SHOT_SPEED * dt;
        if (this.shot.x > this.shot.impact.x) return null;

        this.impact = this.shot.impact;
        this.shot = null;
        this.impactAge = 0;
        if (this.impact.kind === 'target') this.cleared++;
        // The final ball can still clear the stage.
        if (this.cleared === this.stage.targets.length) this.phase = 'won';
        else if (this.ammo === 0) this.phase = 'lost';
        return this.impact;
    }

    canReward(kind: RangeReward): boolean {
        if (kind === 'revive') return this.phase === 'lost';
        return this.phase === 'playing' && (kind !== 'slow' || !this.slowed);
    }

    grant(kind: RangeReward): void {
        if (!this.canReward(kind)) return;
        if (kind === 'slow') {
            this.slowed = true;
            return;
        }
        this.ammo += RANGE_REFILL;
        if (kind === 'revive') this.phase = 'playing';
    }
}
