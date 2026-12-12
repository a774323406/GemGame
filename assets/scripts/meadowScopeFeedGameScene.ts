import {
    _decorator, AudioSource, Button, Color, Component, EventTouch, Game, game, Label, Node,
    ResolutionPolicy, Sprite, UIOpacity, UITransform, Vec2, Vec3, view, Widget,
} from 'cc';
import AudioManager from './framework/AudioManager';
import gameStorage from './framework/gameStorage';
import { GameSceneBundle, GameSceneName } from './framework/GameSceneBundle';
import { adc } from './framework/Platform/ADController';
import { FeedAcquisitionService, FeedAcquisitionState } from './framework/Platform/FeedAcquisitionService';
import { EnvTool } from './framework/Platform/sdk/EnvTool';
import { SdkUtils } from './framework/Platform/sdk/SdkUtils';
import { soundName } from './gamePrefabMgr';
import {
    containsMeadowFace, MEADOW_FALL_TIME, MEADOW_REFILL, MEADOW_STAGES, MeadowReward, MeadowScopeRound,
} from './meadowScopeRules';
import { MeadowScopeView } from './meadowScopeView';

const { ccclass, property } = _decorator;
const HORIZON_Y = 177;
const EMPTY_SLOT = new Color(237, 240, 242, 255);

interface TargetView {
    node: Node;
    origin: Vec3;
    scale: Vec3;
    direction: Vec2;
    rail?: { node: Node; origin: Vec3; clearance: number };
    plate: Node;
    plateOrigin: Vec3;
    plateScale: Vec3;
    shape: UITransform;
    base: Node;
    baseScale: Vec3;
}

function horizontalSpan(node: Node): [number, number] {
    const shape = node.getComponent(UITransform);
    const width = shape.width * node.scale.x;
    const edge = node.position.x - shape.anchorX * width;
    return [Math.min(edge, edge + width), Math.max(edge, edge + width)];
}

@ccclass('meadowScopeFeedGameScene')
export class meadowScopeFeedGameScene extends Component {
    @property(Node) surface: Node = null;
    @property(Node) field: Node = null;
    @property([Node]) worldTargets: Node[] = [];
    @property(UIOpacity) scopeOpacity: UIOpacity = null;
    @property(Node) optic: Node = null;
    @property(Node) lensReticle: Node = null;
    @property(Node) hitMarker: Node = null;
    @property(UIOpacity) hitGlint: UIOpacity = null;
    @property(AudioSource) shotAudio: AudioSource = null;
    @property(AudioSource) fieldMusic: AudioSource = null;
    @property(Node) launcher: Node = null;
    @property(Node) wideReticle: Node = null;
    @property(Node) hud: Node = null;
    @property(Label) stageLabel: Label = null;
    @property(Label) scoreLabel: Label = null;
    @property(Label) ammoLabel: Label = null;
    @property(Label) hint: Label = null;
    @property(Label) actionCaption: Label = null;
    @property(Label) slowCaption: Label = null;
    @property(Label) replayCaption: Label = null;
    @property(Label) resultTitle: Label = null;
    @property(Label) resultDetail: Label = null;
    @property([Sprite]) ammoSlots: Sprite[] = [];
    @property(Button) actionButton: Button = null;
    @property(Button) slowButton: Button = null;
    @property(Button) supplyButton: Button = null;
    @property(Button) backButton: Button = null;
    @property(Button) resumeButton: Button = null;
    @property(Button) exitButton: Button = null;
    @property(Button) nextButton: Button = null;
    @property(Button) reviveButton: Button = null;
    @property(Button) replayButton: Button = null;
    @property(Button) homeButton: Button = null;
    @property(Node) slowBadge: Node = null;
    @property(Node) pauseOverlay: Node = null;
    @property(Node) resultOverlay: Node = null;
    @property(Node) fireIcon: Node = null;

    private round: MeadowScopeRound;
    private cameraView: MeadowScopeView;
    private targets: TargetView[] = [];
    private fieldOrigin: Vec3;
    private fieldScale: Vec3;
    private opticOrigin: Vec3;
    private slotColors: Color[] = [];
    private resultRows: { widget: Widget; normal: number; lift: number }[] = [];
    private bindings: [Button, () => void][] = [];
    private touchId: number | null = null;
    private dragDelta = new Vec2();
    private aimPoint = new Vec3();
    private platePoint = new Vec3();
    private shotAt = -Infinity;
    private hintUntil = 0;
    private feed = false;
    private entered = true;
    private exited = false;
    private hidden = false;
    private started = false;
    private leaving = false;
    private rewardPending = false;
    private readyPending = false;
    private generation = 0;
    private firstTouch = true;
    private skipFrame = false;
    private musicEnabled = true;
    private releaseMusic: (() => void) | null = null;

    protected onLoad(): void {
        view.setDesignResolutionSize(750, 1624, ResolutionPolicy.FIXED_WIDTH);
        const state = FeedAcquisitionService.getState();
        this.feed = state.active;
        this.entered = !this.feed || state.entered;
        this.exited = this.feed && state.exited;
        this.readField();
        this.bindings = [
            [this.actionButton, this.action], [this.slowButton, () => this.reward('slow')],
            [this.supplyButton, () => this.reward('supply')], [this.reviveButton, () => this.reward('revive')],
            [this.backButton, this.pause], [this.resumeButton, this.resume], [this.exitButton, this.home],
            [this.nextButton, this.next], [this.replayButton, this.replay], [this.homeButton, this.home],
        ];
        for (const [button, handler] of this.bindings) button.node.on(Button.EventType.CLICK, handler, this);
        this.node.on(Node.EventType.TOUCH_START, this.onGestureStart, this, true);
        this.surface.on(Node.EventType.TOUCH_START, this.beginDrag, this);
        this.surface.on(Node.EventType.TOUCH_MOVE, this.moveDrag, this);
        this.surface.on(Node.EventType.TOUCH_END, this.endDrag, this);
        this.surface.on(Node.EventType.TOUCH_CANCEL, this.endDrag, this);
        game.on(Game.EVENT_HIDE, this.onHide, this);
        game.on(Game.EVENT_SHOW, this.onShow, this);
        this.startStage(0);
    }

    private readField(): void {
        this.fieldOrigin = this.field.position.clone();
        this.fieldScale = this.field.scale.clone();
        this.opticOrigin = this.optic.position.clone();
        this.targets = this.worldTargets.map(node => {
            const plate = node.getChildByName('Plate');
            const foot = node.getChildByName('Base');
            const rail = node.getChildByName('Rail');
            let track: TargetView['rail'];
            if (rail) {
                const [left, right] = horizontalSpan(rail);
                const [footLeft, footRight] = horizontalSpan(foot);
                const clearance = Math.max(0, Math.min(footLeft - left, right - footRight));
                track = { node: rail, origin: rail.position.clone(), clearance };
            }
            const radians = node.angle * Math.PI / 180;
            return {
                node, origin: node.position.clone(), scale: node.scale.clone(),
                direction: new Vec2(Math.cos(radians), Math.sin(radians)), rail: track, plate,
                plateOrigin: plate.position.clone(), plateScale: plate.scale.clone(), shape: plate.getComponent(UITransform),
                base: foot, baseScale: foot.scale.clone(),
            };
        });
        this.slotColors = this.ammoSlots.map(slot => slot.color.clone());
        const primary = this.nextButton.getComponent(Widget);
        const replay = this.replayButton.getComponent(Widget);
        const home = this.homeButton.getComponent(Widget);
        if (primary && replay && home) {
            const lift = (primary.verticalCenter - replay.verticalCenter) / 2;
            this.resultRows = [replay, home].map(widget => ({ widget, normal: widget.verticalCenter, lift }));
        }
    }

    protected start(): void {
        this.started = true;
        this.releaseMusic = AudioManager.acquireSceneMusic();
        AudioManager.setSoundEvent();
        this.musicEnabled = gameStorage.getMusic() !== 1;
        this.schedule(this.checkMusicSetting, 0.25);
        adc.onEnterGame(this.node);
        if (this.feed) {
            FeedAcquisitionService.addListener(this.feedChanged);
            void this.reportReady();
            if (this.entered && !this.exited) this.scheduleInterstitial();
        }
        this.syncAudio();
    }

    private startStage(index: number): void {
        this.generation++;
        this.round = new MeadowScopeRound(index);
        this.cameraView = new MeadowScopeView();
        this.touchId = null;
        this.shotAt = -Infinity;
        this.hintUntil = 0;
        this.hitMarker.active = false;
        this.shotAudio.stop();
        this.resultOverlay.active = false;
        this.pauseOverlay.active = false;
        this.hud.active = true;
        this.targets.forEach((target, i) => {
            const k = this.round.stage.scale;
            target.node.setScale(target.scale.x * k, target.scale.y * k, target.scale.z);
            if (target.rail) {
                const state = this.round.targets[i];
                state.travel = Math.min(state.travel, target.rail.clearance * Math.abs(target.node.scale.x));
            }
            target.plate.setPosition(target.plateOrigin);
            target.plate.setScale(target.plateScale);
            target.base.setScale(target.baseScale);
        });
        this.round.advance(0);
        this.drawView();
        this.updateAction();
        this.drawTargets();
        this.refreshHud();
    }

    private get blocked(): boolean {
        return this.hidden || this.leaving || this.rewardPending || SdkUtils.isRewardedVideoBusy();
    }

    private get activePlayer(): boolean {
        return this.started && this.entered && !this.exited && !this.blocked;
    }

    private get canAim(): boolean {
        return this.activePlayer && !this.pauseOverlay.active && !this.resultOverlay.active && this.round.phase === 'playing';
    }

    private onGestureStart(): void {
        if (!this.started || this.blocked) return;
        // Only a fresh real gesture can supply a missing feedEnter, including
        // the first gesture on a button. A delayed button-up cannot reopen play.
        if (this.feed && !this.entered) FeedAcquisitionService.activateFromFirstTouch();
        if (this.activePlayer && this.firstTouch) {
            this.firstTouch = false;
            this.syncAudio();
        }
    }

    private beginDrag(event: EventTouch): void {
        if (this.canAim && this.touchId === null) this.touchId = event.getID() ?? 0;
    }

    private moveDrag(event: EventTouch): void {
        if (this.touchId !== (event.getID() ?? 0) || !this.canAim) return;
        const delta = event.getUIDelta(this.dragDelta);
        this.cameraView.drag(delta.x, delta.y);
    }

    private endDrag(event: EventTouch): void {
        if (this.touchId === (event.getID() ?? 0)) this.touchId = null;
    }

    private drawView(): void {
        const camera = this.cameraView;
        const zoom = camera.zoom;
        const sx = this.fieldScale.x * zoom;
        const sy = this.fieldScale.y * zoom;
        if (this.field.scale.x !== sx || this.field.scale.y !== sy) this.field.setScale(sx, sy, this.fieldScale.z);
        const x = this.fieldOrigin.x - camera.x * sx;
        const y = this.fieldOrigin.y - camera.y * sy;
        if (this.field.position.x !== x || this.field.position.y !== y) this.field.setPosition(x, y, this.fieldOrigin.z);
        const wide = camera.phase === 'wide';
        this.launcher.active = this.wideReticle.active = wide;
        this.scopeOpacity.node.active = !wide;
        if (!wide) {
            this.scopeOpacity.opacity = Math.round(255 * camera.focus);
            this.optic.setPosition(this.opticOrigin.x + camera.opticX, this.opticOrigin.y + camera.opticY, this.opticOrigin.z);
        }
    }

    private drawTargets(): void {
        this.targets.forEach((target, i) => {
            const state = this.round.targets[i];
            const x = target.origin.x + target.direction.x * state.offsetX;
            const y = target.origin.y + (HORIZON_Y - target.origin.y) * this.round.stage.depth +
                target.direction.y * state.offsetX;
            if (target.node.position.x !== x || target.node.position.y !== y) target.node.setPosition(x, y, target.origin.z);
            const rail = target.rail;
            if (rail && target.node.scale.x !== 0) {
                const railX = rail.origin.x - state.offsetX / target.node.scale.x;
                if (rail.node.position.x !== railX) rail.node.setPosition(railX, rail.origin.y, rail.origin.z);
            }
            if (state.fallenAt === null) return;
            const t = Math.min(1, (this.round.clock - state.fallenAt) / MEADOW_FALL_TIME);
            const height = 0.065 + 0.935 * Math.cos(t * Math.PI / 2);
            const sy = target.plateScale.y * height;
            if (target.plate.scale.y !== sy) {
                target.plate.setScale(target.plateScale.x, sy, target.plateScale.z);
                const support = rail ? 0.32 + 0.68 * height : 0.10 + 0.90 * height;
                target.plate.setPosition(target.plateOrigin.x, target.plateOrigin.y * support, target.plateOrigin.z);
                if (!rail) target.base.setScale(target.baseScale.x, target.baseScale.y * support, target.baseScale.z);
            }
        });
    }

    private updateAction(): void {
        const scoped = this.cameraView.phase === 'scoped';
        this.fireIcon.active = scoped;
        this.actionCaption.string = scoped ? '射击' : '开镜';
        if (!this.hintUntil) this.hint.string = scoped ? '拖动微调，对准靶心' : '拖动寻找目标，开镜后微调';
    }

    private action(): void {
        if (!this.canAim) return;
        if (this.cameraView.phase === 'wide') {
            this.hintUntil = 0;
            this.cameraView.open();
            this.drawView();
            this.updateAction();
            return;
        }
        if (this.cameraView.phase !== 'scoped') return;
        const target = this.targetUnderReticle();
        this.round.fire(target);
        this.shotAt = this.round.clock;
        this.touchId = null;
        this.cameraView.release();
        this.updateAction();
        this.message(target >= 0 ? '命中！' : '脱靶了');
        if (AudioManager.canPlaySound()) {
            this.shotAudio.stop();
            this.shotAudio.play();
        }
        if (target >= 0) {
            // aimPoint is the displayed crosshair position sampled by hit testing this frame.
            this.hitMarker.setWorldPosition(this.aimPoint);
            this.hitGlint.opacity = 255;
            this.hitMarker.active = true;
            SdkUtils.vibrateShort();
        }
        this.drawTargets();
        this.refreshHud();
    }

    private targetUnderReticle(): number {
        this.lensReticle.getWorldPosition(this.aimPoint);
        for (let i = this.targets.length - 1; i >= 0; i--) {
            const target = this.targets[i];
            if (this.round.targets[i].fallenAt !== null || !target.plate.activeInHierarchy) continue;
            const shape = target.shape;
            shape.convertToNodeSpaceAR(this.aimPoint, this.platePoint);
            const x = this.platePoint.x / shape.width + shape.anchorX;
            const y = this.platePoint.y / shape.height + shape.anchorY;
            if (containsMeadowFace(x, y, i === this.targets.length - 1)) return i;
        }
        return -1;
    }

    private message(text: string): void {
        this.hint.string = text;
        this.hintUntil = this.round.clock + 1.35;
    }

    protected update(dt: number): void {
        if (!this.started || this.blocked || this.pauseOverlay.active || this.resultOverlay.active) return;
        if (this.skipFrame) { this.skipFrame = false; return; }
        if (!(dt > 0) || !Number.isFinite(dt)) return;
        // A visible feed card can animate its targets before entry. Defer a pending
        // result until the player returns, just as we defer input and scoring.
        if ((!this.entered || this.exited) && this.round.phase !== 'playing') return;
        const step = Math.min(dt, 0.1);
        this.round.advance(step);
        if (this.entered && !this.exited) {
            const previous = this.cameraView.phase;
            this.cameraView.advance(step);
            this.drawView();
            if (previous !== this.cameraView.phase) this.updateAction();
        }
        this.drawTargets();
        const shotAge = this.round.clock - this.shotAt;
        if (this.hitMarker.active) {
            this.hitGlint.opacity = Math.round(255 * Math.max(0, 1 - shotAge / 0.10));
            if (shotAge >= 0.32) this.hitMarker.active = false;
        }
        if (this.hintUntil > 0 && this.round.clock >= this.hintUntil) {
            this.hintUntil = 0;
            this.updateAction();
        }
        if (this.activePlayer && this.round.phase !== 'playing' && this.cameraView.phase === 'wide' && shotAge >= 0.57) {
            this.showResult();
        }
    }

    private refreshHud(): void {
        const r = this.round;
        this.stageLabel.string = '第' + (r.stageIndex + 1) + '关';
        this.scoreLabel.string = '命中 ' + r.hits + '/' + r.stage.goal;
        this.ammoLabel.string = '余弹 ' + r.ammo;
        this.ammoSlots.forEach((slot, i) => {
            slot.grayscale = i >= r.ammo;
            slot.color = i >= r.ammo ? EMPTY_SLOT : this.slotColors[i];
        });
        this.slowCaption.string = r.slowed ? '已减速' : '减速';
        this.slowBadge.active = !r.slowed;
        const enabled = !this.blocked && !this.exited;
        const play = enabled && !this.pauseOverlay.active && !this.resultOverlay.active && r.phase === 'playing';
        this.actionButton.interactable = this.backButton.interactable = play;
        this.slowButton.interactable = play && r.canReward('slow');
        this.supplyButton.interactable = play && r.canReward('supply');
        this.resumeButton.interactable = this.exitButton.interactable = enabled && this.pauseOverlay.active;
        const result = enabled && this.resultOverlay.active;
        this.nextButton.interactable = result && r.phase === 'won' && r.stageIndex + 1 < MEADOW_STAGES.length;
        this.reviveButton.interactable = result && r.canReward('revive');
        this.replayButton.interactable = this.homeButton.interactable = result;
    }

    private showResult(): void {
        const r = this.round;
        const won = r.phase === 'won';
        const final = won && r.stageIndex === MEADOW_STAGES.length - 1;
        this.touchId = null;
        this.resultTitle.string = won ? '挑战成功' : '挑战失败';
        const tally = '击倒 ' + r.hits + ' / ' + r.stage.goal + ' 个靶标';
        this.resultDetail.string = (won ? (final ? '两关全部完成！' : '山谷挑战完成！') : '子弹用完了') + '\n' + tally;
        this.nextButton.node.active = won && !final;
        this.reviveButton.node.active = !won;
        this.replayCaption.string = final ? '再玩一轮' : '重玩本关';
        this.resultOverlay.active = true;
        this.hud.active = false;
        for (const row of this.resultRows) {
            row.widget.verticalCenter = row.normal + (final ? row.lift : 0);
            row.widget.updateAlignment();
        }
        this.refreshHud();
        AudioManager.playEffect(won ? soundName.up : soundName.fail);
        adc.onLevelResult(r.stageIndex + 1, won ? 'pass' : 'fail');
    }

    private async reward(kind: MeadowReward): Promise<void> {
        if (!this.activePlayer || this.pauseOverlay.active || SdkUtils.isFullscreenAdBusy() ||
            !this.round.canReward(kind) || (kind === 'revive') !== this.resultOverlay.active) return;
        this.rewardPending = true;
        this.touchId = null;
        const generation = this.generation;
        this.refreshHud();
        this.syncAudio();
        let granted = false;
        try {
            granted = await SdkUtils.showRewardedVideo();
        } catch (error) {
            console.warn('[MeadowScope] 激励视频未完成', error);
        }
        if (!this.node?.isValid || this.leaving) return;
        if (this.generation !== generation) {
            this.refreshHud();
            this.syncAudio();
            return;
        }
        this.rewardPending = false;
        this.skipFrame = true;
        if (granted) {
            this.round.grant(kind);
            if (kind === 'revive') {
                this.resultOverlay.active = false;
                this.hud.active = true;
            }
            this.message(kind === 'slow' ? '移动靶已减速' : '已补充 ' + MEADOW_REFILL + ' 发');
        } else if (!this.hidden) {
            this.message('奖励未领取');
            if (this.resultOverlay.active) {
                try {
                    EnvTool.getMiniGameApi()?.showToast?.({ title: '奖励未领取', icon: 'none' });
                } catch (error) {
                    console.warn('[MeadowScope] 奖励提示不可用', error);
                }
            }
        }
        this.refreshHud();
        this.syncAudio();
    }

    private next(): void {
        if (this.activePlayer && this.resultOverlay.active && this.round.phase === 'won' &&
            this.round.stageIndex + 1 < MEADOW_STAGES.length) this.startStage(this.round.stageIndex + 1);
    }

    private replay(): void {
        if (!this.activePlayer || !this.resultOverlay.active) return;
        const final = this.round.phase === 'won' && this.round.stageIndex === MEADOW_STAGES.length - 1;
        this.startStage(final ? 0 : this.round.stageIndex);
    }

    private pause(): void {
        if (!this.canAim) return;
        this.touchId = null;
        this.pauseOverlay.active = true;
        this.refreshHud();
        this.syncAudio();
    }

    private resume(): void {
        if (!this.activePlayer || !this.pauseOverlay.active) return;
        this.pauseOverlay.active = false;
        this.skipFrame = true;
        this.refreshHud();
        this.syncAudio();
    }

    private async home(): Promise<void> {
        if (!this.activePlayer || (!this.resultOverlay.active && !this.pauseOverlay.active)) return;
        this.leaving = true;
        this.generation++;
        this.touchId = null;
        this.refreshHud();
        this.syncAudio();
        try {
            await GameSceneBundle.loadScene(GameSceneName.Main);
        } catch (error) {
            if (!this.node?.isValid) return;
            console.error('[MeadowScope] 返回大厅失败', error);
            this.leaving = false;
            this.refreshHud();
            this.syncAudio();
        }
    }

    private feedChanged = (state: FeedAcquisitionState): void => {
        if (this.entered === state.entered && this.exited === state.exited) return;
        this.entered = state.entered;
        this.exited = state.exited;
        this.touchId = null;
        this.firstTouch = this.skipFrame = true;
        if (this.entered && !this.exited) {
            void this.reportReady();
            this.scheduleInterstitial();
        } else {
            this.generation++;
            this.rewardPending = false;
            adc.cancelFeedEntryInterstitial();
        }
        this.refreshHud();
        this.syncAudio();
    };

    private scheduleInterstitial(): void {
        adc.scheduleFeedEntryInterstitial(() => this.node?.isValid && this.entered && !this.exited && !this.leaving);
    }

    private async reportReady(): Promise<void> {
        if (!this.started || !this.feed || this.leaving || this.hidden || this.readyPending ||
            FeedAcquisitionService.getState().sceneReadyReported) return;
        this.readyPending = true;
        try {
            // A preloaded card can already be marked exited. Its visible field
            // still needs scene 7001 before the host offers the first entry.
            await FeedAcquisitionService.reportSceneReadyAfterStableRender({
                owner: this.node, requiredVisibleNodes: [this.surface, this.field, this.targets[this.targets.length - 1].plate],
                stableFrameCount: 3, surfaceDelayMs: 180, isReady: () => !this.hidden && !this.leaving,
            });
        } catch (error) {
            console.warn('[MeadowScope] 推荐流就绪上报失败', error);
        } finally {
            this.readyPending = false;
        }
    }

    private onHide(): void {
        this.hidden = true;
        this.touchId = null;
        this.firstTouch = true;
        this.refreshHud();
        this.syncAudio();
    }

    private onShow(): void {
        this.hidden = false;
        this.skipFrame = true;
        void this.reportReady();
        this.refreshHud();
        this.syncAudio();
    }

    private checkMusicSetting(): void {
        const enabled = gameStorage.getMusic() !== 1;
        if (enabled !== this.musicEnabled) {
            this.musicEnabled = enabled;
            this.syncAudio();
        }
        if (this.shotAudio.playing && !AudioManager.canPlaySound()) this.shotAudio.stop();
    }

    private syncAudio(): void {
        if (this.blocked || this.exited || this.pauseOverlay.active) {
            this.shotAudio.stop();
            this.fieldMusic.pause();
        } else if (!this.musicEnabled) {
            this.fieldMusic.pause();
        } else if (this.started && !this.fieldMusic.playing) {
            this.fieldMusic.play();
        }
    }

    protected onDestroy(): void {
        this.leaving = true;
        this.generation++;
        if (this.shotAudio?.isValid) this.shotAudio.stop();
        if (this.fieldMusic?.isValid) this.fieldMusic.stop();
        this.releaseMusic?.();
        this.node.off(Node.EventType.TOUCH_START, this.onGestureStart, this, true);
        if (this.surface?.isValid) {
            this.surface.off(Node.EventType.TOUCH_START, this.beginDrag, this);
            this.surface.off(Node.EventType.TOUCH_MOVE, this.moveDrag, this);
            this.surface.off(Node.EventType.TOUCH_END, this.endDrag, this);
            this.surface.off(Node.EventType.TOUCH_CANCEL, this.endDrag, this);
        }
        for (const [button, handler] of this.bindings) {
            if (button.node?.isValid) button.node.off(Button.EventType.CLICK, handler, this);
        }
        game.off(Game.EVENT_HIDE, this.onHide, this);
        game.off(Game.EVENT_SHOW, this.onShow, this);
        if (this.feed) {
            FeedAcquisitionService.removeListener(this.feedChanged);
            adc.cancelFeedEntryInterstitial();
            FeedAcquisitionService.completeSession();
        }
    }
}
