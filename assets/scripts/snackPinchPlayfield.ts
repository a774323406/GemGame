import { _decorator, Color, Component, Graphics, JsonAsset, Mask, Node, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';

const { ccclass, property } = _decorator;

interface Shape {
    width: number;
    height: number;
    rows: string[]; // Top-to-bottom binary alpha samples, in the original PNG's coordinate system.
}

interface Point { x: number; y: number; }
interface PinchResult { firstContact: boolean; changed: boolean; }
interface Skin {
    shape: Shape;
    presses: Uint8Array;
    layerCounts: number[]; // Number of solid cells that have reached each successive press.
    cuts: Point[][]; // Exact outlines for foods that open in a single press.
    goal: number;
}

interface Crumb {
    node: Node;
    graphics: Graphics;
    sprite: Sprite;
    age: number;
    life: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    spin: number;
    gravity: number;
}

// Pineapple bun, burger, chocolate, grilled mochi and white-chocolate mushrooms.
const TEXTURES = [
    { presses: 1, radius: .105, rx: 1.05, ry: .94, sides: 9, rough: .16, depth: .085, flatten: .20, spring: 19, chip: .40, gravity: 930 },
    { presses: 1, radius: .105, rx: 1.25, ry: .77, sides: 13, rough: .09, depth: .145, flatten: .28, spring: 15, chip: .34, gravity: 720 },
    { presses: 1, radius: .110, rx: 1.06, ry: .97, sides: 5, rough: .20, depth: .035, flatten: .04, spring: 26, chip: .47, gravity: 1100 },
    { presses: 4, radius: .105, rx: 1.23, ry: .80, sides: 16, rough: .07, depth: .18, flatten: .15, spring: 12, chip: .43, gravity: 570 },
    { presses: 5, radius: .098, rx: .97, ry: 1.04, sides: 7, rough: .15, depth: .056, flatten: .11, spring: 23, chip: .36, gravity: 920 },
];
const COMPLETE_SHARE = .92;
const MAX_CRUMBS = 4;
export const SNACK_LONG_PRESS_SECONDS = .32;

function child(name: string, parent: Node): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.parent = parent;
    node.addComponent(UITransform);
    return node;
}

function picture(name: string, parent: Node): Sprite {
    const sprite = child(name, parent).addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    // Reconstruct the original image rectangle when the importer/atlas trims transparent borders.
    sprite.trim = false;
    return sprite;
}

function stencil(node: Node, inverted: boolean): Graphics {
    const mask = node.addComponent(Mask);
    mask.type = Mask.Type.GRAPHICS_STENCIL;
    mask.inverted = inverted;
    return mask.subComp as Graphics;
}

function contains(points: Point[], x: number, y: number): boolean {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const a = points[i], b = points[j];
        if ((a.y > y) !== (b.y > y) && x < a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y)) inside = !inside;
    }
    return inside;
}

// Two small runtime textures share the active food's silhouette grid. Keep them out of the dynamic
// atlas so uploading fresh pixels updates the stencil and its visible indentations together.
class PressImprint {
    readonly holes: SpriteFrame;
    readonly dents: SpriteFrame;
    private readonly holePixels: Uint8Array;
    private readonly dentPixels: Uint8Array;

    constructor(readonly width: number, readonly height: number) {
        this.holePixels = new Uint8Array(width * height * 4);
        this.dentPixels = new Uint8Array(this.holePixels.length);
        this.holes = this.makeFrame();
        this.dents = this.makeFrame();
    }

    private makeFrame(): SpriteFrame {
        const texture = new Texture2D();
        texture.reset({ width: this.width, height: this.height, format: Texture2D.PixelFormat.RGBA8888 });
        texture.setFilters(Texture2D.Filter.LINEAR, Texture2D.Filter.LINEAR);
        texture.setWrapMode(Texture2D.WrapMode.CLAMP_TO_EDGE, Texture2D.WrapMode.CLAMP_TO_EDGE);
        const frame = new SpriteFrame();
        frame.texture = texture;
        frame.packable = false;
        return frame;
    }

    draw(skin: Skin): void {
        const required = skin.layerCounts.length;
        for (let cell = 0; cell < skin.presses.length; cell++) {
            const depth = skin.presses[cell];
            const p = cell * 4;
            this.holePixels[p + 3] = depth === required ? 255 : 0;
            if (depth === 0 || depth === required) {
                this.dentPixels[p + 3] = 0;
                continue;
            }
            const above = skin.presses[cell - this.width] || 0;
            const below = skin.presses[cell + this.width] || 0;
            const slope = (above - below) / required;
            this.dentPixels[p] = slope > 0 ? 255 : 83;
            this.dentPixels[p + 1] = slope > 0 ? 235 : 46;
            this.dentPixels[p + 2] = slope > 0 ? 190 : 34;
            this.dentPixels[p + 3] = Math.round(255 * (.06 + .17 * depth / required + .26 * Math.abs(slope)));
        }
        (this.holes.texture as Texture2D).uploadData(this.holePixels);
        (this.dents.texture as Texture2D).uploadData(this.dentPixels);
    }

    destroy(): void {
        for (const frame of [this.holes, this.dents]) {
            const texture = frame.texture;
            frame.destroy();
            texture.destroy();
        }
    }
}

@ccclass('snackPinchPlayfield')
export class SnackPinchPlayfield extends Component {
    @property(JsonAsset) silhouettes: JsonAsset = null;

    private readonly skins = new Map<number, Skin>();
    private index = -1;
    private skin: Skin = null;
    private outer: SpriteFrame = null;
    private inner: SpriteFrame = null;
    private shadow: Graphics = null;
    private body: Node = null;
    private base: Sprite = null;
    private crust: Sprite = null;
    private cutMask: Mask = null;
    private holes: Graphics = null;
    private dents: Sprite = null;
    private imprint: PressImprint = null;
    private imprintDirty = false;
    private touchedThisPress = new Uint8Array(0);
    private trayWidth = 1;
    private width = 1;
    private height = 1;
    private brush = 1;
    private held = false;
    private onFood = false;
    private touchedFoodThisPress = false;
    private heldLong = false;
    private holdAge = 0;
    private lastU = 0;
    private lastV = 0;
    private restU = 0;
    private restV = 0;
    private pivotX = 0;
    private pivotY = 0;
    private settledProgress = 0;
    private compression = 0;
    private compressionSpeed = 0;
    private crumbs: Crumb[] = [];
    private crumbTime = 0;

    get foodNode(): Node { return this.base?.node ?? null; }
    get pressingFood(): boolean { return this.held && this.onFood; }
    get requiredPresses(): number { return TEXTURES[this.index]?.presses ?? 1; }
    get progress(): number {
        if (!this.skin) return 0;
        const { layerCounts, goal } = this.skin;
        let credit = 0;
        for (const count of layerCounts) credit += Math.min(goal, count);
        return credit / (goal * layerCounts.length);
    }
    get openedCells(): number { return this.skin?.layerCounts[this.requiredPresses - 1] ?? 0; }
    get completed(): boolean { return !!this.skin && this.openedCells >= this.skin.goal; }

    resetAll(): void {
        this.skins.clear();
        if (this.outer && this.inner) this.select(this.index, this.outer, this.inner);
    }

    select(index: number, outer: SpriteFrame, inner: SpriteFrame): void {
        if (!this.body) {
            this.shadow = child('FoodShadow', this.node).addComponent(Graphics);
            this.body = child('SnackBody', this.node);
            this.base = picture('Filling', this.body);
            this.cutMask = child('OpenedSkin', this.body).addComponent(Mask);
            this.cutMask.type = Mask.Type.GRAPHICS_STENCIL;
            this.cutMask.inverted = true;
            this.crust = picture('Crust', this.cutMask.node);
        }
        this.release();
        this.compression = this.compressionSpeed = 0;
        for (const crumb of this.crumbs) {
            crumb.node.active = false;
            crumb.sprite.spriteFrame = null;
        }
        this.crumbTime = 0;
        this.outer = outer;
        this.inner = inner;
        this.index = index;
        const area = this.node.getComponent(UITransform);
        this.trayWidth = area.width;
        const original = outer.originalSize;
        const fit = .96 * Math.min(area.width / original.width, area.height / original.height);
        this.width = original.width * fit;
        this.height = original.height * fit;
        this.shadow.clear();
        for (let ring = 0; ring < 6; ring++) {
            this.shadow.fillColor = new Color(115, 76, 42, 5 + ring * 2);
            this.shadow.ellipse(0, -this.height * .485, this.width * (.43 - ring * .045),
                Math.min(18, this.height * .055) * (1 - ring * .12));
            this.shadow.fill();
        }
        this.brush = Math.sqrt(this.width * this.height) * TEXTURES[index].radius;
        this.body.getComponent(UITransform).setContentSize(this.width, this.height);
        this.crust.spriteFrame = outer;
        this.crust.getComponent(UITransform).setContentSize(this.width, this.height);
        this.skin = this.skins.get(index) || null;
        if (!this.skin) {
            const shape: Shape = this.silhouettes?.json?.[index];
            if (shape?.width > 0 && shape.height > 0 && shape.rows?.length === shape.height) {
                let solid = 0;
                for (const row of shape.rows) for (let i = 0; i < row.length; i++) if (row[i] === '1') solid++;
                if (solid > 0) {
                    this.skin = { shape, presses: new Uint8Array(shape.width * shape.height), cuts: [],
                        layerCounts: new Array(this.requiredPresses).fill(0), goal: Math.ceil(solid * COMPLETE_SHARE) };
                    this.skins.set(index, this.skin);
                }
            }
            if (!this.skin) console.error('[SnackPinch] 缺少点心透明轮廓', index);
        }
        this.restoreSurface();
        this.syncLayers();
        this.settledProgress = this.progress;
        this.deform();
    }

    private restoreSurface(): void {
        this.imprintDirty = false;
        if (this.skin && this.requiredPresses > 1) {
            const { width, height } = this.skin.shape;
            if (!this.imprint || this.imprint.width !== width || this.imprint.height !== height) {
                this.imprint?.destroy();
                this.imprint = new PressImprint(width, height);
                this.touchedThisPress = new Uint8Array(width * height);
            }
            this.imprint.draw(this.skin);
            this.cutMask.type = Mask.Type.SPRITE_STENCIL;
            const stencilSprite = this.cutMask.subComp as Sprite;
            stencilSprite.sizeMode = Sprite.SizeMode.CUSTOM;
            stencilSprite.spriteFrame = this.imprint.holes;
            this.holes = null;
            if (!this.dents) this.dents = picture('PressureMarks', this.body);
            this.dents.spriteFrame = this.imprint.dents;
            this.dents.getComponent(UITransform).setContentSize(this.width, this.height);
        } else {
            this.cutMask.type = Mask.Type.GRAPHICS_STENCIL;
            this.holes = this.cutMask.subComp as Graphics;
            this.holes.clear();
            if (this.skin && !this.completed) {
                for (const polygon of this.skin.cuts) this.drawCut(polygon);
            }
        }
        this.cutMask.getComponent(UITransform).setContentSize(this.width, this.height);
    }

    private syncLayers(): void {
        const opened = !!this.skin?.layerCounts[this.requiredPresses - 1];
        const frame = opened ? this.inner : this.outer;
        this.base.spriteFrame = frame;
        const size = frame.originalSize;
        const fit = Math.min(this.width / size.width, this.height / size.height);
        this.base.getComponent(UITransform).setContentSize(size.width * fit, size.height * fit);
        this.cutMask.node.active = opened && !this.completed;
        if (this.dents) this.dents.node.active = !!this.skin && this.requiredPresses > 1 && !this.completed;
    }

    /** The parent passes Playfield-local positions for both TOUCH_START and successive TOUCH_MOVEs. */
    press(localX: number, localY: number): PinchResult {
        if (!this.skin || this.completed || !Number.isFinite(localX) || !Number.isFinite(localY)) {
            return { firstContact: false, changed: false };
        }
        const alreadyTouched = this.touchedFoodThisPress;
        if (!this.held && this.requiredPresses > 1) this.touchedThisPress.fill(0);
        const x = (localX - this.body.position.x) / this.body.scale.x;
        const y = (localY - this.body.position.y) / this.body.scale.y;
        const u = .5 + x / this.width, v = .5 - y / this.height;
        const fromU = this.held ? this.lastU : u, fromV = this.held ? this.lastV : v;
        const distance = Math.hypot((u - fromU) * this.width, (v - fromV) * this.height);
        const steps = Math.max(1, Math.min(80, Math.ceil(distance / (this.brush * .52))));
        let changed = false;
        for (let i = 1; i <= steps && !this.completed; i++) {
            if (this.carve(fromU + (u - fromU) * i / steps, fromV + (v - fromV) * i / steps, 1)) changed = true;
        }
        if (!this.held || Math.hypot((u - this.restU) * this.width, (v - this.restV) * this.height) > this.brush * .16) {
            this.restU = u;
            this.restV = v;
            this.holdAge = 0;
            this.heldLong = false;
        }
        this.onFood = this.solidAt(u, v);
        if (this.onFood) {
            this.pivotX = x;
            this.pivotY = y;
            if (!this.held) {
                this.compression = Math.max(.34, this.compression);
                this.compressionSpeed = Math.max(3, this.compressionSpeed);
                this.deform();
            }
        }
        this.held = true;
        this.lastU = u;
        this.lastV = v;
        return { firstContact: !alreadyTouched && this.touchedFoodThisPress, changed };
    }

    release(): void {
        this.held = false;
        this.onFood = false;
        this.touchedFoodThisPress = false;
        this.heldLong = false;
        this.holdAge = 0;
    }

    step(dt: number): boolean {
        if (!this.skin || !Number.isFinite(dt) || dt <= 0) return false;
        const elapsed = Math.min(dt, .12);
        let changed = false;
        this.crumbTime = Math.max(0, this.crumbTime - elapsed);
        if (this.pressingFood && !this.heldLong && !this.completed) {
            this.holdAge += elapsed;
            if (this.holdAge >= SNACK_LONG_PRESS_SECONDS) {
                this.heldLong = true;
                changed = this.carve(this.lastU, this.lastV, 1.32);
            }
        }
        if (this.imprintDirty) {
            this.imprintDirty = false;
            if (!this.completed) this.imprint.draw(this.skin);
        }
        const target = this.pressingFood ? 1 : 0;
        const progress = this.progress;
        const settling = this.settledProgress !== progress;
        if (settling) {
            this.settledProgress += (progress - this.settledProgress) * (1 - Math.exp(-12 * elapsed));
            if (Math.abs(progress - this.settledProgress) < .0005) this.settledProgress = progress;
        }
        const rebounding = this.compression !== target || this.compressionSpeed !== 0;
        if (rebounding) {
            const spring = TEXTURES[this.index].spring;
            // Integrate the damped spring in small steps, including on low frame-rate devices.
            const steps = Math.ceil(elapsed * 120);
            const h = elapsed / steps;
            for (let i = 0; i < steps; i++) {
                this.compressionSpeed += ((target - this.compression) * spring * spring -
                    1.2 * spring * this.compressionSpeed) * h;
                this.compression += this.compressionSpeed * h;
            }
            if (Math.abs(target - this.compression) + Math.abs(this.compressionSpeed) < .0005) {
                this.compression = target;
                this.compressionSpeed = 0;
            }
        }
        if (settling || rebounding) this.deform();
        for (const crumb of this.crumbs) {
            if (!crumb.node.active) continue;
            crumb.age += elapsed;
            if (crumb.age >= crumb.life) {
                crumb.node.active = false;
                crumb.sprite.spriteFrame = null;
                continue;
            }
            const t = crumb.age;
            crumb.node.setPosition(crumb.x + crumb.vx * t, crumb.y + crumb.vy * t - .5 * crumb.gravity * t * t, 0);
            crumb.node.angle = crumb.spin * t;
            const scale = Math.min(1, (crumb.life - t) / .19);
            crumb.node.setScale(scale, scale, 1);
        }
        return changed;
    }

    private deform(): void {
        const material = TEXTURES[this.index];
        const flat = material.flatten * this.settledProgress;
        const restY = 1 - flat;
        const maxX = this.trayWidth / this.width;
        const restX = Math.min(maxX, 1 + flat * .18);
        const squeeze = material.depth * this.compression;
        const sx = Math.min(maxX, restX * (1 + squeeze * .55));
        const sy = restY * (1 - squeeze);
        // The permanent compression settles toward the tray. The elastic part pivots under the finger.
        const sideRoom = Math.max(0, (this.trayWidth - this.width * sx) / 2);
        const x = Math.max(-sideRoom, Math.min(sideRoom, this.pivotX * (restX - sx)));
        const y = -.5 * this.height * flat + this.pivotY * (restY - sy);
        this.body.setScale(sx, sy, 1);
        this.body.setPosition(x, y, 0);
    }

    private solidAt(u: number, v: number): boolean {
        if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;
        const shape = this.skin.shape;
        return shape.rows[Math.floor(v * shape.height)][Math.floor(u * shape.width)] === '1';
    }

    private carve(u: number, v: number, pressure: number): boolean {
        if (!this.solidAt(u, v)) return false;
        this.touchedFoodThisPress = true;
        const skin = this.skin, grid = skin.shape, material = TEXTURES[this.index];
        const radius = this.brush * pressure;
        const points: Point[] = [];
        // Fixed noise in image space gives the same imprint when the finger revisits a spot.
        const seed = Math.floor(u * grid.width / 2) * 11 + Math.floor(v * grid.height / 2) * 17;
        const tilt = .28 * Math.sin(seed * .49);
        const cos = Math.cos(tilt), sin = Math.sin(tilt);
        let minU = 1, maxU = 0, minV = 1, maxV = 0;
        for (let i = 0; i < material.sides; i++) {
            const theta = Math.PI * 2 * i / material.sides + .46;
            const r = radius * (1 + material.rough * Math.sin(seed * .63 + i * 2.43));
            const dx = r * material.rx * Math.cos(theta), dy = r * material.ry * Math.sin(theta);
            const px = u + (dx * cos - dy * sin) / this.width;
            const py = v - (dx * sin + dy * cos) / this.height;
            points.push({ x: px, y: py });
            minU = Math.min(minU, px); maxU = Math.max(maxU, px);
            minV = Math.min(minV, py); maxV = Math.max(maxV, py);
        }
        const required = material.presses;
        const wasIntact = skin.layerCounts[required - 1] === 0;
        const newlyOpened: number[] = [];
        let changed = false;
        const right = Math.min(grid.width - 1, Math.floor(maxU * grid.width));
        const bottom = Math.min(grid.height - 1, Math.floor(maxV * grid.height));
        for (let row = Math.max(0, Math.floor(minV * grid.height)); row <= bottom; row++) {
            for (let col = Math.max(0, Math.floor(minU * grid.width)); col <= right; col++) {
                const cell = row * grid.width + col;
                const depth = skin.presses[cell];
                if (depth === required || grid.rows[row][col] !== '1') continue;
                if (required > 1 && this.touchedThisPress[cell]) continue;
                if (!contains(points, (col + .5) / grid.width, (row + .5) / grid.height)) continue;
                if (required > 1) this.touchedThisPress[cell] = 1;
                skin.layerCounts[depth]++;
                skin.presses[cell] = depth + 1;
                if (depth + 1 === required) newlyOpened.push(cell);
                changed = true;
            }
        }
        if (!changed) return false;
        if (required === 1) {
            skin.cuts.push(points);
            this.drawCut(points);
        } else {
            this.imprintDirty = true;
        }
        if ((wasIntact && newlyOpened.length > 0) || this.completed) this.syncLayers();
        if (newlyOpened.length > 0 && this.crumbTime <= 0) {
            const cell = newlyOpened[Math.floor(newlyOpened.length / 2)];
            const x = ((cell % grid.width + .5) / grid.width - .5) * this.width;
            const y = (.5 - (Math.floor(cell / grid.width) + .5) / grid.height) * this.height;
            this.spawnCrumb(x, y, radius * material.chip);
            this.crumbTime = .07;
        }
        return true;
    }

    private drawCut(points: Point[]): void {
        const g = this.holes;
        g.moveTo((points[0].x - .5) * this.width, (.5 - points[0].y) * this.height);
        for (let i = 1; i < points.length; i++) g.lineTo((points[i].x - .5) * this.width, (.5 - points[i].y) * this.height);
        g.close();
        g.fill();
    }

    private spawnCrumb(x: number, y: number, radius: number): void {
        let crumb = this.crumbs.find(item => !item.node.active);
        if (!crumb) {
            if (this.crumbs.length >= MAX_CRUMBS) return;
            const node = child('LoosePiece', this.node);
            const graphics = stencil(node, false);
            const sprite = picture('CrumbTexture', node);
            crumb = { node, graphics, sprite, age: 0, life: 0, x: 0, y: 0, vx: 0, vy: 0, spin: 0, gravity: 0 };
            this.crumbs.push(crumb);
        }
        const m = TEXTURES[this.index], direction = Math.random() < .5 ? -1 : 1;
        crumb.age = 0;
        crumb.life = .46 + Math.random() * .15;
        crumb.x = x * this.body.scale.x + this.body.position.x;
        crumb.y = y * this.body.scale.y + this.body.position.y;
        crumb.vx = direction * (56 + Math.random() * 68);
        crumb.vy = 30 + Math.random() * 75;
        crumb.spin = direction * (120 + Math.random() * 190);
        crumb.gravity = m.gravity;
        crumb.node.active = true;
        crumb.node.setPosition(crumb.x, crumb.y, 0);
        crumb.node.setScale(1, 1, 1);
        crumb.node.angle = 0;
        crumb.sprite.spriteFrame = this.outer;
        crumb.sprite.getComponent(UITransform).setContentSize(this.width, this.height);
        // Offset the complete, atlas-aware source image behind a tiny stencil to lift the actual touched pixels.
        crumb.sprite.node.setPosition(-x, -y, 0);
        const g = crumb.graphics;
        g.clear();
        const sides = Math.min(m.sides, 9);
        const tilt = Math.random() * Math.PI;
        for (let i = 0; i < sides; i++) {
            const theta = tilt + i * Math.PI * 2 / sides;
            const r = radius * (.65 + Math.random() * .35);
            const px = r * m.rx * Math.cos(theta), py = r * m.ry * Math.sin(theta);
            if (i === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
        }
        g.close();
        g.fill();
    }

    protected onDestroy(): void {
        this.release();
        this.skins.clear();
        for (const crumb of this.crumbs) {
            if (crumb.node.isValid) crumb.node.destroy();
        }
        this.crumbs.length = 0;
        if (this.body?.isValid) this.body.destroy();
        this.imprint?.destroy();
        this.skin = null;
        this.outer = this.inner = null;
    }
}
