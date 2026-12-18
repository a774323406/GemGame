export const MARBLE_COUNT = 18;
export const MARBLE_TARGET = 10;
export const LANE_Y = -76;
export const LANE_EDGE = 388;
export const BOW = {
    gripY: -233, stringY: -305, halfSpan: 122, drawLength: 56,
    tipY: -144, width: 268, height: 108, gripInset: 16,
};

// 152 px spacing at 119 px/s in the 592 px wide recording, scaled to the 750 canvas.
const PITCH = 193;
const SPEED = 151;
const FIRST_X = 154;
const HIT_RADIUS = 24;
const CLEAN_RADIUS = 16.5;
const MARBLE_DIAMETER = 23;
const SNAP_TIME = .026;
const CONTACT_TIME = SNAP_TIME + .08;
const CONTACT_Y = LANE_Y - MARBLE_DIAMETER / 2;
const RELOAD_TIME = .105;
const MOUTH_Y = 9;
const SHOULDER_Y = 148;
const CEILING_Y = 320;
const SIDE_X = 26;

export interface Marble {
    x: number;
    y: number;
    vx: number;
    vy: number;
    state: 'lane' | 'rising' | 'falling' | 'stored' | 'gone';
    recycle: boolean;
    impactX: number;
}

export class MarbleBottleRound {
    phase: 'playing' | 'success' | 'failure' = 'playing';
    speedMultiplier = 1;
    remaining = MARBLE_COUNT;
    drawing = false;
    private draw = 0;
    private shotAge = -1;
    private reload = 0;
    private readonly onContact?: () => void;
    readonly balls: Marble[] = Array.from({ length: MARBLE_COUNT }, () => ({
        x: 0, y: LANE_Y, vx: 0, vy: 0,
        state: 'lane', recycle: false, impactX: 0,
    }));
    private readonly captured: Marble[] = [];

    constructor(onContact?: () => void) {
        this.onContact = onContact;
        this.startAtPreview(0);
    }

    get pocketed(): number {
        return this.captured.length;
    }

    static previewX(index: number, elapsed: number): number {
        const x = FIRST_X + index * PITCH - elapsed * SPEED;
        const loop = MARBLE_COUNT * PITCH;
        return x - Math.floor((x + LANE_EDGE) / loop) * loop;
    }

    startAtPreview(elapsed: number): void {
        this.balls.forEach((ball, index) => {
            ball.x = MarbleBottleRound.previewX(index, elapsed);
            // A marble already past the bow in the preview gets its turn at the end.
            ball.recycle = ball.x < 0;
        });
    }

    beginDraw(): boolean {
        if (this.phase !== 'playing' || this.drawing || this.shotAge >= 0 || !this.remaining) return false;
        this.drawing = true;
        this.draw = .24;
        return true;
    }

    cancelDraw(): void {
        if (!this.drawing) return;
        this.drawing = false;
        this.draw = 0;
    }

    release(): boolean {
        if (!this.drawing || this.phase !== 'playing') return false;
        this.drawing = false;
        this.shotAge = 0;
        this.reload = 0;
        return true;
    }

    get bend(): number {
        if (this.shotAge < 0) return this.draw;
        if (this.shotAge < SNAP_TIME) return this.draw * (1 - this.shotAge / SNAP_TIME);
        // A short, damped flick of the limbs once the arrow leaves the string.
        const t = Math.min(1, (this.shotAge - SNAP_TIME) / .115);
        return -.13 * this.draw * Math.sin(t * Math.PI * 2) * (1 - t);
    }

    get arrowTipY(): number {
        if (this.shotAge < SNAP_TIME || this.reload > 0) return BOW.tipY - BOW.drawLength * this.bend;
        if (this.shotAge < CONTACT_TIME) {
            return BOW.tipY + (CONTACT_Y - BOW.tipY) * (this.shotAge - SNAP_TIME) / (CONTACT_TIME - SNAP_TIME);
        }
        return CONTACT_Y + (this.shotAge - CONTACT_TIME) * 610;
    }

    get arrowOpacity(): number {
        if (this.reload > 0) return 1 - this.reload / RELOAD_TIME;
        return Math.min(1, Math.max(0, (CEILING_Y - this.arrowTipY) / 80));
    }

    slowDown(): void {
        if (this.phase === 'playing') this.speedMultiplier *= .72;
    }

    tick(dt: number): void {
        if (!Number.isFinite(dt) || dt <= 0) return;
        // Limit travel within a step to less than a marble radius even at the fastest impact.
        const steps = Math.ceil(dt * 180);
        for (let i = 0; i < steps; i++) {
            if (this.phase === 'failure') break;
            if (this.phase === 'playing') this.advance(dt / steps);
            this.settleInBottle(dt / steps);
        }
    }

    private advance(dt: number): void {
        const speed = SPEED * this.speedMultiplier;
        if (this.drawing) this.draw = Math.min(1, this.draw + dt * 6);
        for (const ball of this.balls) {
            if (ball.state === 'lane') {
                ball.x -= speed * dt;
                if (ball.x >= -LANE_EDGE) continue;
                if (ball.recycle) {
                    ball.x += MARBLE_COUNT * PITCH;
                    ball.recycle = false;
                } else {
                    ball.state = 'gone';
                    this.remaining--;
                }
            } else if (ball.state === 'rising') {
                this.rise(ball, dt);
            } else if (ball.state === 'falling') {
                ball.vy -= 2600 * dt;
                ball.x += ball.vx * dt;
                ball.y += ball.vy * dt;
                if (ball.y < -1000) ball.state = 'gone';
            }
        }
        this.advanceArrow(dt, speed);
        if (this.pocketed === MARBLE_TARGET) this.phase = 'success';
        else if (!this.remaining && !this.balls.some(b => b.state === 'rising' || b.state === 'falling')) {
            this.phase = 'failure';
        }
        if (this.phase !== 'playing') this.cancelDraw();
    }

    private advanceArrow(dt: number, speed: number): void {
        if (this.shotAge < 0) return;
        const previous = this.shotAge;
        this.shotAge += dt;
        if (this.reload > 0) {
            this.reload = Math.max(0, this.reload - dt);
            if (!this.reload) {
                this.shotAge = -1;
                this.draw = 0;
            }
        } else if (previous < CONTACT_TIME && this.shotAge >= CONTACT_TIME) {
            // Sample the moving lane exactly when the arrowhead crosses it, even on a slow frame.
            const overshoot = speed * (this.shotAge - CONTACT_TIME);
            const hit = this.balls.find(b => b.state === 'lane' && Math.abs(b.x + overshoot) <= HIT_RADIUS);
            if (!hit) return;
            hit.state = 'rising';
            hit.x += overshoot;
            hit.impactX = hit.x;
            this.remaining--;
            this.reload = RELOAD_TIME;
            this.onContact?.();
        } else if (this.arrowTipY >= CEILING_Y) {
            this.reload = RELOAD_TIME;
        }
    }

    private rise(ball: Marble, dt: number): void {
        ball.y += 1370 * dt;
        if (Math.abs(ball.impactX) > CLEAN_RADIUS) {
            // The edge of the arrowhead can lift a marble that won't clear the glass lip.
            if (ball.y >= MOUTH_Y - MARBLE_DIAMETER) {
                ball.state = 'falling';
                ball.vx = Math.sign(ball.x) * 45;
                ball.vy = -325;
            }
            return;
        }
        const approach = Math.max(0, (MOUTH_Y - ball.y) / (MOUTH_Y - LANE_Y));
        ball.x = ball.impactX * (.18 + .82 * approach);
        if (ball.y < SHOULDER_Y) return;
        ball.state = 'stored';
        ball.vx = ball.x * 24 + (this.pocketed % 2 ? -46 : 46);
        ball.vy = 1370;
        this.captured.push(ball);
    }

    // The inverted bottle pulls marbles up. Resolve pairs so each shot can jostle the existing pile.
    private settleInBottle(dt: number): void {
        const balls = this.captured;
        for (const b of balls) {
            b.vy += 2280 * dt;
            b.x += b.vx * dt;
            b.y += b.vy * dt;
        }
        for (let pass = 0; pass < 3; pass++) {
            for (let i = 0; i < balls.length; i++) {
                const a = balls[i];
                for (let j = i + 1; j < balls.length; j++) {
                    const b = balls[j];
                    const dx = b.x - a.x, dy = b.y - a.y;
                    const distance = Math.hypot(dx, dy);
                    if (distance >= MARBLE_DIAMETER || !distance) continue;
                    const nx = dx / distance, ny = dy / distance;
                    const overlap = (MARBLE_DIAMETER - distance) / 2;
                    a.x -= nx * overlap;
                    a.y -= ny * overlap;
                    b.x += nx * overlap;
                    b.y += ny * overlap;
                    const speed = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
                    if (speed >= 0) continue;
                    const impulse = -speed * (speed < -80 ? .64 : .5);
                    a.vx -= nx * impulse;
                    a.vy -= ny * impulse;
                    b.vx += nx * impulse;
                    b.vy += ny * impulse;
                }
            }
            for (const b of balls) {
                if (Math.abs(b.x) > SIDE_X) {
                    b.x = Math.sign(b.x) * SIDE_X;
                    if (b.vx * b.x > 0) b.vx *= -.68;
                }
                if (b.y >= CEILING_Y) {
                    b.y = CEILING_Y;
                    if (b.vy > 0) b.vy = b.vy > 95 ? -b.vy * .36 : 0;
                } else if (b.y < SHOULDER_Y) {
                    b.y = SHOULDER_Y;
                    b.vy = Math.abs(b.vy) * .3;
                }
            }
        }
    }
}
