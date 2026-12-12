interface WoodArc {
    x: number;
    y: number;
    radius: number;
    start: number;
    sweep: number;
    innerRadius: number;
    startX: number;
    startY: number;
    endX: number;
    endY: number;
}

export interface FruitDartRing {
    texture: string;
    arcs: readonly WoodArc[];
    minRadius: number;
    maxRadius: number;
    speed: number;
    initialAngle: number;
}

export interface FruitDartStage {
    fruitName: string;
    fruitRadius: number;
    rings: readonly FruitDartRing[];
}

const DEG = Math.PI / 180;
export const FRUIT_DART_WOOD = {
    outer: { file: 'wood-ring.png', diameter: 704, innerRatio: .875 },
    inner: { file: 'wood-ring-inner.png', diameter: 440, innerRatio: .84 },
};

// Centers and cut angles were fitted to the wooden pieces in the reference clip,
// in a 750-wide field. Each assembly turns about the fruit, not about its individual arcs.
const referenceRings = [
    { wood: FRUIT_DART_WOOD.outer, speed: 210, pieces: [
        { x: -62, y: 45, radius: 352, start: 297, sweep: 121 },
        { x: 52, y: -37, radius: 335, start: 116, sweep: 124 },
    ] },
    { wood: FRUIT_DART_WOOD.inner, speed: -250, pieces: [
        { x: -33, y: 2, radius: 220, start: 306, sweep: 108 },
        { x: 4, y: 15, radius: 205, start: 127, sweep: 120 },
    ] },
    { wood: FRUIT_DART_WOOD.inner, speed: 290, pieces: [
        { x: 4, y: 0, radius: 123, start: 18, sweep: 324 },
    ] },
];

function stage(fruitName: string, fruitRadius: number, speedScale: number,
    endTrim: readonly number[], initialAngles: readonly number[]): FruitDartStage {
    const rings = referenceRings.map(({ wood, speed, pieces }, i) => {
        const arcs = pieces.map(piece => {
            const start = piece.start + endTrim[i];
            const sweep = piece.sweep - 2 * endTrim[i];
            return { ...piece, start, sweep, innerRadius: piece.radius * wood.innerRatio,
                startX: Math.cos(start * DEG), startY: Math.sin(start * DEG),
                endX: Math.cos((start + sweep) * DEG), endY: Math.sin((start + sweep) * DEG),
            };
        });
        return { texture: wood.file, arcs, speed: speed * speedScale, initialAngle: initialAngles[i],
            minRadius: Math.min(...arcs.map(arc => distanceToArc(0, 0, arc))),
            maxRadius: Math.max(...arcs.map(farthestRadius)),
        };
    });
    return { fruitName, fruitRadius, rings };
}

export const FRUIT_DART_STAGES: readonly FruitDartStage[] = [
    stage('大红苹果', 88, .8, [16, 17, 25], [32, 190, 36]),
    stage('火龙果', 72, 1, [6, 7, 12], [303, 300, 264]),
    stage('葡萄', 58, 1.2, [0, 0, 0], [206, 60, 122]),
];
const STAGE_SECONDS = 60;
const STARTING_DARTS = 9;
const EXTRA_DARTS = 3;
const SLOW_SECONDS = 8;
const SLOW_FACTOR = .45;
const FLIGHT_SPEED = 1400;
const TIP_RADIUS = 5;
const CONTACT_TOLERANCE = .04;
const GRAVITY = 1350;
const TIME_EPSILON = 1e-9;

export interface FruitDart {
    id: number;
    x: number;
    y: number;
    rotation: number;
    state: 'flying' | 'deflected' | 'stuck';
    velocityX: number;
    velocityY: number;
}

export interface FruitDartEvent {
    kind: 'wood' | 'fruit';
    x: number;
    y: number;
}

interface Contact {
    dart: FruitDart;
    time: number;
    ring: FruitDartRing | null;
}

function insideArc(x: number, y: number, arc: WoodArc): boolean {
    const pastStart = arc.startX * y >= arc.startY * x;
    const beforeEnd = x * arc.endY >= y * arc.endX;
    return arc.sweep <= 180 ? pastStart && beforeEnd : pastStart || beforeEnd;
}

function farthestRadius(arc: WoodArc): number {
    if (insideArc(arc.x, arc.y, arc)) return Math.hypot(arc.x, arc.y) + arc.radius;
    return Math.max(
        Math.hypot(arc.x + arc.radius * arc.startX, arc.y + arc.radius * arc.startY),
        Math.hypot(arc.x + arc.radius * arc.endX, arc.y + arc.radius * arc.endY),
    );
}

// Distance from a point to the finite radial cut at one end of a wooden piece.
function distanceToEnd(x: number, y: number, ux: number, uy: number, arc: WoodArc): number {
    const radius = Math.min(arc.radius, Math.max(arc.innerRadius, x * ux + y * uy));
    return Math.hypot(x - radius * ux, y - radius * uy);
}

function distanceToArc(x: number, y: number, arc: WoodArc): number {
    x -= arc.x;
    y -= arc.y;
    if (insideArc(x, y, arc)) {
        const radius = Math.hypot(x, y);
        return Math.max(0, arc.innerRadius - radius, radius - arc.radius);
    }
    return Math.min(distanceToEnd(x, y, arc.startX, arc.startY, arc), distanceToEnd(x, y, arc.endX, arc.endY, arc));
}

function timeToWood(tipY: number, ring: FruitDartRing, initialAngle: number,
    speedFactor: number, limit: number): number | null {
    // The nose of the dart is at tipY. A small disk directly behind it also catches a grazing side hit.
    const diskY = tipY - TIP_RADIUS;
    let time = Math.max(0, (-ring.maxRadius - TIP_RADIUS - diskY) / FLIGHT_SPEED);
    const until = Math.min(limit, (-ring.minRadius + TIP_RADIUS - diskY) / FLIGHT_SPEED);
    const omega = ring.speed * speedFactor * DEG;
    const maxRelativeSpeed = FLIGHT_SPEED + Math.abs(omega) * ring.maxRadius;
    while (time <= until) {
        const angle = initialAngle * DEG + omega * time;
        const y = diskY + FLIGHT_SPEED * time;
        // Rotate the dart back into the assembly's coordinates; its cut faces and artwork share this pose.
        const localX = y * Math.sin(angle), localY = y * Math.cos(angle);
        let distance = Infinity;
        for (const arc of ring.arcs) distance = Math.min(distance, distanceToArc(localX, localY, arc));
        const clearance = distance - TIP_RADIUS;
        if (clearance <= CONTACT_TOLERANCE) return time;
        // No point of the wood can close the measured separation sooner. This also covers
        // a fast-moving cut face entering and leaving the dart's path within a single frame.
        time += clearance / maxRelativeSpeed;
    }
    return null;
}

export class FruitDartRound {
    stage = 1;
    phase: 'playing' | 'won' | 'lost' = 'playing';
    remaining = STAGE_SECONDS;
    ammo = STARTING_DARTS;
    shotsUsed = 0;
    reviveUsed = false;
    failureReason: 'ammo' | 'timeout' | null = null;
    angles = this.config.rings.map(ring => ring.initialAngle);
    readonly darts: FruitDart[] = [];
    private nextId = 1;
    private slowLeft = 0;

    get config(): FruitDartStage { return FRUIT_DART_STAGES[this.stage - 1]; }
    get slowed(): boolean { return this.slowLeft > 0; }
    get canSlow(): boolean { return this.phase === 'playing' && this.remaining > 0 && !this.slowed; }
    get canAdd(): boolean { return this.phase === 'playing' && this.remaining > 0; }
    get canRevive(): boolean { return this.phase === 'lost' && !this.reviveUsed; }

    shoot(tipY: number): boolean {
        if (this.phase !== 'playing' || this.remaining <= 0 || this.ammo <= 0) return false;
        if (!Number.isFinite(tipY) || tipY > -this.config.rings[0].maxRadius) return false;
        this.ammo--;
        this.shotsUsed++;
        this.darts.push({ id: this.nextId++, x: 0, y: tipY, rotation: 0, state: 'flying', velocityX: 0, velocityY: 0 });
        return true;
    }

    preview(dt: number): void {
        if (this.phase === 'playing' && Number.isFinite(dt) && dt > 0) this.rotate(dt, this.slowed ? SLOW_FACTOR : 1);
    }

    slowDown(): boolean {
        if (!this.canSlow) return false;
        this.slowLeft = SLOW_SECONDS;
        return true;
    }

    addDarts(): boolean {
        if (!this.canAdd) return false;
        this.ammo += EXTRA_DARTS;
        return true;
    }

    revive(): boolean {
        if (!this.canRevive) return false;
        this.reviveUsed = true;
        this.ammo += EXTRA_DARTS;
        this.remaining += 15;
        this.phase = 'playing';
        this.failureReason = null;
        return true;
    }

    nextStage(): boolean {
        if (this.phase !== 'won' || this.stage >= FRUIT_DART_STAGES.length) return false;
        this.stage++;
        this.remaining = STAGE_SECONDS;
        this.ammo = STARTING_DARTS;
        this.shotsUsed = 0;
        this.slowLeft = 0;
        this.angles = this.config.rings.map(ring => ring.initialAngle);
        this.darts.length = 0;
        this.phase = 'playing';
        return true;
    }

    advance(dt: number): FruitDartEvent[] {
        const events: FruitDartEvent[] = [];
        if (!Number.isFinite(dt) || dt <= 0) return events;
        let left = dt;
        while (left > 0 && this.phase === 'playing') {
            // Angular speed stays constant until the boost expires. At zero seconds only shots already in flight count.
            const factor = this.slowed ? SLOW_FACTOR : 1;
            const interval = Math.min(left, this.slowLeft || left, this.remaining || left);
            let first: Contact | null = null;
            for (const dart of this.darts) {
                if (dart.state !== 'flying') continue;
                const hit = this.contactBefore(dart, first ? first.time : interval, factor);
                if (hit && (!first || hit.time < first.time - TIME_EPSILON)) first = hit;
            }
            const step = first ? first.time : interval;
            this.rotate(step, factor);
            this.moveDarts(step);
            this.slowLeft = this.slowLeft > step + TIME_EPSILON ? this.slowLeft - step : 0;
            this.remaining = this.remaining > step + TIME_EPSILON ? this.remaining - step : 0;
            left -= step;

            if (first) events.push(this.resolve(first));
            if (this.phase === 'playing' && (!this.ammo || !this.remaining) && !this.darts.some(dart => dart.state === 'flying')) {
                this.phase = 'lost';
                this.failureReason = this.remaining ? 'ammo' : 'timeout';
            }
        }
        if (left > 0) this.moveDarts(left);
        return events;
    }

    private rotate(seconds: number, factor: number): void {
        this.config.rings.forEach((ring, index) => {
            const angle = (this.angles[index] + ring.speed * factor * seconds) % 360;
            this.angles[index] = angle < 0 ? angle + 360 : angle;
        });
    }

    private contactBefore(dart: FruitDart, limit: number, factor: number): Contact | null {
        const fruitTime = Math.max(0, (-this.config.fruitRadius - dart.y) / FLIGHT_SPEED);
        let nearest: Contact | null = fruitTime <= limit ? { dart, time: fruitTime, ring: null } : null;
        for (let i = 0; i < this.config.rings.length; i++) {
            const ring = this.config.rings[i];
            const time = timeToWood(dart.y, ring, this.angles[i], factor, nearest ? nearest.time : limit);
            if (time !== null) nearest = { dart, time, ring };
        }
        return nearest;
    }

    private moveDarts(seconds: number): void {
        for (let i = this.darts.length - 1; i >= 0; i--) {
            const dart = this.darts[i];
            if (dart.state === 'flying') {
                dart.y += FLIGHT_SPEED * seconds;
            } else if (dart.state === 'deflected') {
                dart.x += dart.velocityX * seconds;
                dart.y += dart.velocityY * seconds - .5 * GRAVITY * seconds * seconds;
                dart.velocityY -= GRAVITY * seconds;
                dart.rotation -= Math.sign(dart.velocityX) * 480 * seconds;
                if (Math.abs(dart.x) > 750 || dart.y < -1100) this.darts.splice(i, 1);
            }
        }
    }

    private resolve(contact: Contact): FruitDartEvent {
        const { dart, ring } = contact;
        const y = dart.y;
        if (ring) {
            dart.state = 'deflected';
            dart.velocityX = Math.sign(ring.speed) * 500;
            dart.velocityY = 130;
            return { kind: 'wood', x: dart.x, y };
        }
        dart.state = 'stuck';
        dart.y = -this.config.fruitRadius * .73;
        this.phase = 'won';
        for (let i = this.darts.length - 1; i >= 0; i--) {
            if (this.darts[i].state === 'flying') this.darts.splice(i, 1);
        }
        return { kind: 'fruit', x: dart.x, y };
    }
}
