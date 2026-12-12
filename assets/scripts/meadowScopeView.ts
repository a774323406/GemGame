/** All positions are in the unzoomed 750-unit field. The artwork and targets
 * share this view transform, including the dark field outside the eyepiece. */
const ZOOM = 2.20;
const FOCUS_TIME = 0.20;
const SHOT_HOLD = 0.13;
const FOLLOW_TIME = 0.050;
const PAN_X = 412;
const PAN_UP = 231;
const PAN_DOWN_SCOPED = 112;
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const ease = (v: number) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };

export class MeadowScopeView {
    phase: 'wide' | 'raising' | 'scoped' | 'returning' = 'wide';
    focus = 0;
    x = 0;
    y = 0;
    opticX = 0;
    opticY = 0;
    private lookX = 0;
    private lookY = 0;
    private elapsed = 0;
    private swayTime = 0;

    get zoom(): number { return 1 + (ZOOM - 1) * this.focus; }

    open(): void {
        if (this.phase !== 'wide') return;
        this.phase = 'raising';
        this.elapsed = 0;
    }

    release(): void {
        if (this.phase !== 'scoped') return;
        this.phase = 'returning';
        this.elapsed = 0;
    }

    drag(dx: number, dy: number): void {
        if (this.phase === 'returning') return;
        const gain = (1 - 0.19 * this.focus) / this.zoom;
        this.lookX = clamp(this.lookX - dx * gain, -PAN_X, PAN_X);
        this.lookY = clamp(this.lookY - dy * gain, this.phase === 'wide' ? 0 : -PAN_DOWN_SCOPED, PAN_UP);
    }

    advance(dt: number): void {
        this.elapsed += dt;
        this.swayTime += dt;
        if (this.phase === 'raising') {
            this.focus = ease(this.elapsed / FOCUS_TIME);
            if (this.focus === 1) this.phase = 'scoped';
        } else if (this.phase === 'returning') {
            this.focus = 1 - ease((this.elapsed - SHOT_HOLD) / FOCUS_TIME);
            if (this.focus === 0) {
                this.phase = 'wide';
                this.lookY = Math.max(0, this.lookY);
                this.y = Math.max(0, this.y);
            }
        }
        const follow = 1 - Math.exp(-dt / FOLLOW_TIME);
        this.x += (this.lookX - this.x) * follow;
        this.y += (this.lookY - this.y) * follow;
        this.opticX = 8.9 * Math.sin(this.swayTime * Math.PI + 2.10);
        this.opticY = -14.7 * Math.sin(this.swayTime * 2 * Math.PI / 2.2 - 0.76);
    }
}
