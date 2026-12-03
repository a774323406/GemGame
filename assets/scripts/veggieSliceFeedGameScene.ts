import {
    _decorator, AudioSource, Button, Color, Component, Game, game, Graphics, instantiate, isValid,
    Label, Node, ResolutionPolicy, Sprite, SpriteFrame, UITransform, view, Widget,
} from 'cc';
import AudioManager from './framework/AudioManager';
import { GameSceneBundle, GameSceneName } from './framework/GameSceneBundle';
import { adc } from './framework/Platform/ADController';
import { FeedAcquisitionService, FeedAcquisitionState } from './framework/Platform/FeedAcquisitionService';
import { SdkUtils } from './framework/Platform/sdk/SdkUtils';
import { soundName } from './gamePrefabMgr';
import { SLICE_TARGET, SLICE_TIME_LIMIT, VEGGIE_STAGES, VeggieSliceRound } from './veggieSliceRules';

const { ccclass, property } = _decorator;
const STROKE_SECONDS = .17;
const CUT_TINT = new Color(244, 238, 221);

@ccclass('veggieSliceFeedGameScene')
export class veggieSliceFeedGameScene extends Component {
    @property(Node) surface: Node = null;
    @property(Sprite) food: Sprite = null;
    @property([SpriteFrame]) ingredients: SpriteFrame[] = [];
    @property(Node) sliceLayer: Node = null;
    @property(Graphics) shadow: Graphics = null;
    @property(Node) knife: Node = null;
    @property(AudioSource) chopAudio: AudioSource = null;
    @property(Node) hud: Node = null;
    @property(Label) stageLabel: Label = null;
    @property(Label) clockLabel: Label = null;
    @property(Label) countLabel: Label = null;
    @property(Label) scoreLabel: Label = null;
    @property(Node) readyHint: Node = null;
    @property(Label) slowStatus: Label = null;
    @property(Button) slowButton: Button = null;
    @property(Button) backButton: Button = null;
    @property(Node) exitOverlay: Node = null;
    @property(Button) pauseBack: Button = null;
    @property(Button) continueButton: Button = null;
    @property(Button) exitButton: Button = null;
    @property(Node) resultOverlay: Node = null;
    @property(Label) resultTitle: Label = null;
    @property(Label) resultDetail: Label = null;
    @property(Button) nextButton: Button = null;
    @property(Button) replayButton: Button = null;
    @property(Button) homeButton: Button = null;

    private round: VeggieSliceRound;
    private pieces: Sprite[] = [];
    private usedPieces = 0;
    private lastEdge = 0;
    private width = 0;
    private height = 0;
    private strokeAge = STROKE_SECONDS;
    private settleTime = 0;
    private previewTime = 0;
    private displayedSecond = -1;
    private displayedSlow = -1;
    private feed = false;
    private entered = true;
    private exited = false;
    private started = false;
    private hidden = false;
    private leaving = false;
    private rewardedPending = false;
    private generation = 0;
    private lastMotionMs: number | null = null;
    private firstTouch = true;
    private bindings: [Button, () => void][] = [];

    protected onLoad(): void {
        view.setDesignResolutionSize(750, 1624, ResolutionPolicy.FIXED_WIDTH);
        FeedAcquisitionService.init();
        this.feed = FeedAcquisitionService.isActive();
        this.bindings = [
            [this.slowButton, this.slowDown], [this.backButton, this.pause],
            [this.pauseBack, this.resume], [this.continueButton, this.resume],
            [this.exitButton, this.home], [this.homeButton, this.home],
            [this.nextButton, this.next], [this.replayButton, this.replay],
        ];
        this.surface.on(Node.EventType.TOUCH_START, this.tap, this);
        for (const [button, callback] of this.bindings) button.node.on(Button.EventType.CLICK, callback, this);
        game.on(Game.EVENT_HIDE, this.onHide, this);
        game.on(Game.EVENT_SHOW, this.onShow, this);
        if (this.feed) FeedAcquisitionService.addListener(this.onFeedState);
    }

    protected start(): void {
        this.startRound(0);
        this.started = true;
        adc.onEnterGame(this.node);
        if (this.feed) {
            void FeedAcquisitionService.reportSceneReadyAfterStableRender({
                owner: this.node, requiredVisibleNodes: [this.surface, this.food.node, this.knife],
                stableFrameCount: 3, surfaceDelayMs: 180, isReady: () => !this.leaving,
            });
            if (this.entered && !this.exited) this.scheduleInterstitial();
        }
        this.syncMusic();
    }

    private onFeedState = (state: FeedAcquisitionState): void => {
        if (this.entered === state.entered && this.exited === state.exited) return;
        this.entered = state.entered;
        this.exited = state.exited;
        this.lastMotionMs = null;
        if (!this.started) return;
        if (this.entered && !this.exited) {
            this.scheduleInterstitial();
        } else {
            adc.cancelFeedEntryInterstitial();
            this.generation++;
            this.rewardedPending = false;
            this.firstTouch = true;
        }
        this.syncMusic(true);
    };

    private scheduleInterstitial(): void {
        adc.scheduleFeedEntryInterstitial(() => isValid(this.node, true) && !this.leaving && this.entered && !this.exited);
    }

    private get paused(): boolean {
        return this.hidden || this.leaving || this.exitOverlay.active || this.rewardedPending || SdkUtils.isRewardedVideoBusy();
    }

    private syncMusic(recover = false): void {
        if (this.paused || this.exited) {
            AudioManager.pauseBgmForVideo();
            return;
        }
        AudioManager.setSoundEvent();
        if (recover) AudioManager.restartMusic(soundName.getUserBgm);
        else AudioManager.playMusic(soundName.getUserBgm);
    }

    private onHide(): void {
        this.hidden = true;
        this.lastMotionMs = null;
        this.syncMusic();
    }
    private onShow(): void {
        this.hidden = false;
        this.syncMusic(true);
    }

    private activate(): boolean {
        if (!this.started || this.paused) return false;
        if (this.feed && !this.entered) FeedAcquisitionService.activateFromFirstTouch();
        if (!this.entered || this.exited) return false;
        if (this.firstTouch) {
            this.firstTouch = false;
            this.syncMusic(true);
        }
        return true;
    }

    private startRound(stageIndex: number): void {
        this.generation++;
        this.round = new VeggieSliceRound(stageIndex);
        this.lastMotionMs = null;
        this.resultOverlay.active = false;
        this.exitOverlay.active = false;
        this.hud.active = true;
        for (const piece of this.pieces) piece.node.active = false;
        this.usedPieces = 0;
        this.lastEdge = 0;
        this.strokeAge = STROKE_SECONDS;
        this.settleTime = 0;
        this.previewTime = 0;
        this.displayedSecond = this.displayedSlow = -1;
        this.food.spriteFrame = this.ingredients[stageIndex];
        const size = this.food.spriteFrame.originalSize;
        const transform = this.food.node.getComponent(UITransform);
        this.width = transform.width;
        this.height = this.width * size.height / size.width;
        transform.setContentSize(this.width, this.height);
        this.food.fillStart = 0;
        this.food.fillRange = 1;
        this.shadow.clear();
        this.shadow.fillColor = new Color(88, 48, 18, 42);
        this.shadow.ellipse(stageIndex < 2 ? 26 : 0, 2, this.width * .43, 9);
        this.shadow.fill();
        this.stageLabel.string = `第 ${stageIndex + 1} 关 · ${this.round.stage.name}`;
        this.refreshCount();
        this.refreshStatus();
        this.drawKnife();
    }

    private tap(): void {
        if (!this.activate() || this.resultOverlay.active) return;
        this.advanceMotion();
        const edge = this.round.cut();
        if (edge === null) return;
        this.separateSlice(edge);
        this.strokeAge = 0;
        this.drawKnife();
        this.refreshCount();
        this.refreshStatus();
        AudioManager.vibrate(15);
        if (AudioManager.canPlaySound()) this.chopAudio.playOneShot(this.chopAudio.clip, .72);
    }

    private separateSlice(edge: number): void {
        const span = edge - this.lastEdge;
        if (span <= 0) return;
        if (this.usedPieces) this.pieces[this.usedPieces - 1].node.angle = 0;
        let piece = this.pieces[this.usedPieces];
        if (!piece) {
            const node = instantiate(this.food.node);
            node.name = 'Slice';
            this.sliceLayer.addChild(node);
            piece = node.getComponent(Sprite);
            this.pieces.push(piece);
        }
        const mid = this.lastEdge + span / 2;
        const transform = piece.node.getComponent(UITransform);
        piece.spriteFrame = this.food.spriteFrame;
        transform.setContentSize(this.width, this.height);
        transform.setAnchorPoint(mid, 0);
        piece.fillStart = this.lastEdge;
        piece.fillRange = span;
        piece.color = this.usedPieces % 2 ? Color.WHITE : CUT_TINT;
        piece.node.setPosition((mid - .5) * this.width, 0, 0);
        // Leave a narrow physical gap, proportional for the thinnest cuts.
        piece.node.setScale(1 - Math.min(.26, 3 / (span * this.width)), 1, 1);
        piece.node.angle = 0;
        piece.node.active = true;
        this.usedPieces++;
        this.lastEdge = edge;
        this.food.fillStart = edge;
        this.food.fillRange = 1 - edge;
    }

    protected update(dt: number): void {
        if (this.paused || this.exited || this.resultOverlay.active) {
            this.lastMotionMs = null;
            return;
        }
        if (!this.entered) {
            this.previewTime += dt;
            this.drawKnife();
            return;
        }
        this.advanceMotion();
        this.strokeAge = Math.min(STROKE_SECONDS, this.strokeAge + dt);
        this.drawKnife();
        this.refreshStatus();
        if (this.round.phase === 'success' || this.round.phase === 'failure') {
            this.settleTime += dt;
            if (this.settleTime >= .32) this.showResult();
        }
    }

    // Input and rendering share one clock so two taps between frames cut at their own positions.
    private advanceMotion(): void {
        const now = globalThis.performance?.now?.() ?? Date.now();
        if (this.lastMotionMs !== null) this.round.advance((now - this.lastMotionMs) / 1000);
        this.lastMotionMs = now;
    }

    private drawKnife(): void {
        const t = this.strokeAge / STROKE_SECONDS;
        const lift = Math.max(0, (t - .13) / .87);
        const idleHeight = this.height + 18;
        const hover = this.entered ? 0 : 6 * Math.sin(this.previewTime * 3);
        this.knife.setPosition((this.round.knifeFraction - .5) * this.width,
            2 + idleHeight * (1 - (1 - lift) ** 2) + hover, 0);
        this.knife.angle = -4 * Math.sin(Math.PI * t);
        if (this.usedPieces && t < 1) this.pieces[this.usedPieces - 1].node.angle = 2.5 * Math.sin(t * Math.PI);
        else if (this.usedPieces) this.pieces[this.usedPieces - 1].node.angle = 0;
        const bump = 1 + .12 * Math.sin(Math.PI * t);
        this.countLabel.node.setScale(bump, bump, 1);
    }

    private refreshCount(): void {
        this.countLabel.string = `${this.round.cuts} 刀`;
        this.scoreLabel.string = `得分 ${this.round.score}`;
    }

    private refreshStatus(): void {
        const second = Math.ceil(SLICE_TIME_LIMIT - this.round.elapsed);
        if (second !== this.displayedSecond) {
            this.clockLabel.string = `${second} 秒`;
            this.displayedSecond = second;
        }
        const slow = Math.ceil(this.round.slowLeft);
        if (slow !== this.displayedSlow) {
            this.slowStatus.node.active = slow > 0;
            if (slow > 0) this.slowStatus.string = `降速中 · ${slow} 秒`;
            this.displayedSlow = slow;
        }
        this.readyHint.active = this.round.phase === 'ready';
        this.slowButton.interactable = this.round.canSlow && !this.rewardedPending;
    }

    private async slowDown(): Promise<void> {
        if (!this.activate() || SdkUtils.isFullscreenAdBusy()) return;
        this.advanceMotion();
        if (!this.round.canSlow) return;
        const generation = this.generation;
        this.rewardedPending = true;
        this.lastMotionMs = null;
        this.refreshStatus();
        this.syncMusic();
        try {
            const granted = await SdkUtils.showRewardedVideo();
            if (granted && this.generation === generation) this.round.slowDown();
        } catch (error) {
            console.warn('[VeggieSlice] 降速广告播放失败', error);
        } finally {
            if (this.generation === generation && isValid(this.node, true)) {
                this.rewardedPending = false;
                this.lastMotionMs = null;
                this.refreshStatus();
                this.syncMusic(true);
            }
        }
    }

    private showResult(): void {
        const r = this.round;
        const won = r.phase === 'success';
        const grade = r.cuts >= SLICE_TARGET ? '薄片大师' : r.cuts >= 50 ? '刀工熟练' : '初试刀工';
        this.resultTitle.string = won ? '挑战成功' : '挑战失败';
        this.resultDetail.string = won
            ? `${r.stage.name} · ${grade}\n切了 ${r.cuts} 刀　得分 ${r.score}\n用时 ${r.elapsed.toFixed(2)} 秒`
            : `${r.cuts === 0 ? '这次没有切到' : '时间到了'}\n切了 ${r.cuts} 刀　得分 ${r.score}`;
        this.nextButton.node.active = won && r.stageIndex + 1 < VEGGIE_STAGES.length;
        const hasNext = this.nextButton.node.active;
        this.replayButton.node.getComponent(Widget).verticalCenter = (hasNext ? -345 : -260) / 1334;
        this.homeButton.node.getComponent(Widget).verticalCenter = (hasNext ? -510 : -435) / 1334;
        this.resultOverlay.active = true;
        AudioManager.playEffect(won ? soundName.up : soundName.fail);
        adc.onLevelResult(r.stageIndex + 1, won ? 'pass' : 'fail');
    }

    private next(): void {
        if (this.resultOverlay.active && this.round.phase === 'success' &&
            this.round.stageIndex + 1 < VEGGIE_STAGES.length && this.activate()) this.startRound(this.round.stageIndex + 1);
    }
    private replay(): void {
        if (this.resultOverlay.active && this.activate()) this.startRound(this.round.stageIndex);
    }
    private pause(): void {
        if (!this.activate() || this.resultOverlay.active) return;
        this.lastMotionMs = null;
        this.exitOverlay.active = true;
        this.syncMusic();
    }
    private resume(): void {
        if (this.leaving || !this.exitOverlay.active) return;
        this.exitOverlay.active = false;
        this.lastMotionMs = null;
        this.syncMusic(true);
    }
    private async home(): Promise<void> {
        if (this.leaving || this.rewardedPending) return;
        this.leaving = true;
        this.syncMusic();
        try {
            await GameSceneBundle.loadScene(GameSceneName.Main);
        } catch (error) {
            this.leaving = false;
            this.syncMusic();
            console.warn('[VeggieSlice] 返回主页失败', error);
        }
    }

    protected onDestroy(): void {
        this.leaving = true;
        this.generation++;
        if (isValid(this.surface, true)) this.surface.off(Node.EventType.TOUCH_START, this.tap, this);
        for (const [button, callback] of this.bindings) {
            if (isValid(button?.node, true)) button.node.off(Button.EventType.CLICK, callback, this);
        }
        game.off(Game.EVENT_HIDE, this.onHide, this);
        game.off(Game.EVENT_SHOW, this.onShow, this);
        if (this.feed) {
            FeedAcquisitionService.removeListener(this.onFeedState);
            adc.cancelFeedEntryInterstitial();
            FeedAcquisitionService.completeSession();
        }
    }
}
