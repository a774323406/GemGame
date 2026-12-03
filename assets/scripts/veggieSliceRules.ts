export const SLICE_TARGET = 99;
export const SLICE_TIME_LIMIT = 60;
export const VEGGIE_STAGES = [
    { name: '胡萝卜', travelSeconds: 10.8, end: .87 },
    { name: '白萝卜', travelSeconds: 10.3, end: .89 },
    { name: '白菜', travelSeconds: 9.8, end: .985 },
    { name: '黄瓜', travelSeconds: 9.4, end: .985 },
] as const;

type SlicePhase = 'ready' | 'cutting' | 'success' | 'failure';

export class VeggieSliceRound {
    readonly stage: typeof VEGGIE_STAGES[number];
    phase: SlicePhase = 'ready';
    cuts = 0;
    elapsed = 0;
    slowLeft = 0;
    private readyLeft = .9;
    private progress = 0;

    constructor(readonly stageIndex: number) {
        this.stage = VEGGIE_STAGES[stageIndex];
    }

    /** Horizontal position in the untrimmed vegetable image, stopping before the stems. */
    get knifeFraction(): number {
        return .018 + this.progress * (this.stage.end - .018);
    }

    get score(): number { return this.cuts * 100; }
    get canSlow(): boolean {
        return (this.phase === 'ready' || this.phase === 'cutting') && this.slowLeft === 0;
    }

    slowDown(): void {
        if (this.canSlow) this.slowLeft = 20;
    }

    cut(): number | null {
        if (this.phase === 'ready') this.phase = 'cutting';
        if (this.phase !== 'cutting') return null;
        this.cuts++;
        return this.knifeFraction;
    }

    advance(dt: number): void {
        if (!Number.isFinite(dt) || dt <= 0) return;
        if (this.phase === 'ready') {
            const wait = Math.min(dt, this.readyLeft);
            this.readyLeft -= wait;
            dt -= wait;
            if (this.readyLeft > 0) return;
            this.phase = 'cutting';
        }
        if (this.phase !== 'cutting') return;

        const travelLeft = (1 - this.progress) * this.stage.travelSeconds;
        const timeToEnd = travelLeft + Math.min(travelLeft, this.slowLeft * .5);
        const step = Math.min(dt, timeToEnd, SLICE_TIME_LIMIT - this.elapsed);
        const slowed = Math.min(step, this.slowLeft);
        this.progress += (step - .5 * slowed) / this.stage.travelSeconds;
        this.elapsed += step;
        this.slowLeft -= slowed;
        if (step >= timeToEnd) {
            this.progress = 1;
            this.phase = this.cuts > 0 ? 'success' : 'failure';
        } else if (this.elapsed >= SLICE_TIME_LIMIT) {
            this.phase = 'failure';
        }
    }
}
