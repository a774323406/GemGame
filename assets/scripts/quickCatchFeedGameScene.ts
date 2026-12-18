import {
    _decorator, AudioClip, AudioSource, Button, Component, director, Game, game, Label, Node,
    ResolutionPolicy, Sprite, SpriteFrame, UIOpacity, UITransform, view, Widget,
} from 'cc';
import AudioManager from './framework/AudioManager';
import gameStorage from './framework/gameStorage';
import { GameSceneBundle, GameSceneName } from './framework/GameSceneBundle';
import { adc } from './framework/Platform/ADController';
import { FeedAcquisitionService, FeedAcquisitionState } from './framework/Platform/FeedAcquisitionService';
import { EnvTool } from './framework/Platform/sdk/EnvTool';
import { SdkUtils } from './framework/Platform/sdk/SdkUtils';
import { soundName } from './gamePrefabMgr';
import { CAPTURE_TIME, CONTACT_TIME, QuickCatchRound, STROKE_TIME, TARGET_COUNT } from './quickCatchRules';

const { ccclass, property } = _decorator;
const ARRIVAL = .21;
const UNIT = 750 / 592;
type Reward = 'slow' | 'time' | 'revive';

@ccclass('quickCatchFeedGameScene')
export class QuickCatchFeedGameScene extends Component {
    @property(Node) surface: Node = null;
    @property(Node) water: Node = null;
    @property(Node) beach: Node = null;
    @property(Node) field: Node = null;
    @property(Node) basket: Node = null;
    @property(Node) pond: Node = null;
    @property([SpriteFrame]) animals: SpriteFrame[] = [];
    @property([Sprite]) targets: Sprite[] = [];
    @property(Node) reach: Node = null;
    @property(Node) scoop: Node = null;
    @property(Node) spear: Node = null;
    @property(Node) hand: Node = null;
    @property(Node) header: Node = null;
    @property(Label) stageLabel: Label = null;
    @property(Label) timerLabel: Label = null;
    @property(Label) goalLabel: Label = null;
    @property(Label) scoreLabel: Label = null;
    @property(Label) comboLabel: Label = null;
    @property(Button) slowButton: Button = null;
    @property(Label) slowCaption: Label = null;
    @property(Node) slowBadge: Node = null;
    @property(Button) timeButton: Button = null;
    @property(Button) backButton: Button = null;
    @property(Node) pauseOverlay: Node = null;
    @property(Button) continueButton: Button = null;
    @property(Button) exitButton: Button = null;
    @property(Node) resultOverlay: Node = null;
    @property(Label) resultTitle: Label = null;
    @property(Label) resultDetail: Label = null;
    @property(Button) nextButton: Button = null;
    @property(Button) reviveButton: Button = null;
    @property(Button) replayButton: Button = null;
    @property(Label) replayCaption: Label = null;
    @property(Button) homeButton: Button = null;
    @property(AudioSource) music: AudioSource = null;
    @property(AudioSource) sound: AudioSource = null;
    @property(AudioClip) reachClip: AudioClip = null;
    @property(AudioClip) collectClip: AudioClip = null;

    private round = new QuickCatchRound();
    private fades: UIOpacity[] = [];
    private bindings: [Button, () => void][] = [];
    private restY = 0;
    private resultAge = 0;
    private comboAge = 1;
    private feed = false;
    private entered = false;
    private exited = false;
    private hidden = false;
    private leaving = false;
    private pendingReward = false;
    private interstitial = false;
    private generation = 0;
    private reporting = false;
    private skipFrame = false;
    private releaseMusic: (() => void) | null = null;

    protected onLoad(): void {
        view.setDesignResolutionSize(750, 1624, ResolutionPolicy.FIXED_WIDTH);
        const state = FeedAcquisitionService.getState();
        this.feed = state.active;
        this.entered = !this.feed || state.entered;
        this.exited = this.feed && state.exited;
        this.restY = this.reach.position.y;
        this.fades = this.targets.map(sprite => sprite.getComponent(UIOpacity));
        this.bindings = [
            [this.slowButton, () => this.reward('slow')], [this.timeButton, () => this.reward('time')],
            [this.reviveButton, () => this.reward('revive')], [this.nextButton, this.next],
            [this.replayButton, this.replay], [this.homeButton, this.home],
            [this.backButton, this.pause], [this.continueButton, this.resume], [this.exitButton, this.home],
        ];
        for (const [button, action] of this.bindings) button.node.on(Button.EventType.CLICK, action, this);
        this.node.on(Node.EventType.TOUCH_START, this.onGesture, this, true);
        this.surface.on(Node.EventType.TOUCH_START, this.grab, this);
        game.on(Game.EVENT_HIDE, this.onHide, this);
        game.on(Game.EVENT_SHOW, this.onShow, this);
        director.on(SdkUtils.EVENT_INTERSTITIAL_SHOWN, this.onAdShown, this);
        director.on(SdkUtils.EVENT_INTERSTITIAL_ENDED, this.onAdClosed, this);
        view.on('canvas-resize', this.fitScreen, this);
        this.fitScreen();
        this.openStage();
    }

    protected start(): void {
        this.releaseMusic = AudioManager.acquireSceneMusic();
        AudioManager.setSoundEvent();
        adc.onEnterGame(this.node);
        if (this.feed) {
            FeedAcquisitionService.addListener(this.feedChanged);
            void this.reportReady();
            this.scheduleInterstitial();
        }
        this.syncAudio();
    }

    private fitScreen(): void {
        const { width, height } = view.getVisibleSize();
        if (width <= 0 || height <= 0) return;
        // Keep the title below the native menu without shortening the tool's stroke.
        let inset = 0;
        try {
            const host = EnvTool.isMiniGame() ? EnvTool.getMiniGameApi() : null;
            const menu = host?.getMenuButtonBoundingClientRect?.();
            const viewport = menu && host.getSystemInfoSync?.().windowWidth;
            if (viewport && menu.bottom > 0) {
                const margin = 68 * Math.min(1, height / 1624);
                inset = Math.min(height * .13, Math.max(0, menu.bottom * width / viewport + 12 - margin));
            }
        } catch {
            // Preview hosts may expose the menu API before it has a window.
        }
        const scale = Math.min(1, width / 750, (height - inset) / 1624);
        this.header.setScale(scale, scale, 1);
        this.field.setScale(scale, scale, 1);
        const headerWidget = this.header.getComponent(Widget);
        headerWidget.top = inset;
        headerWidget.updateAlignment();
        const fieldWidget = this.field.getComponent(Widget);
        fieldWidget.verticalCenter = .5 - (inset + (height - inset) * 580 / 1280) / height;
        fieldWidget.updateAlignment();
    }

    private openStage(): void {
        const r = this.round;
        this.generation++;
        this.resultOverlay.active = false;
        this.pauseOverlay.active = false;
        this.resultAge = 0;
        this.comboAge = 1;
        this.beach.active = r.finalStage;
        this.water.active = !this.beach.active;
        this.pond.active = r.config.tool === 'hand' && !this.beach.active;
        this.basket.active = !this.pond.active;
        this.scoop.active = r.config.tool === 'scoop';
        this.spear.active = r.config.tool === 'spear';
        this.hand.active = r.config.tool === 'hand';
        this.stageLabel.string = `第${r.stage + 1}关  手速大挑战`;
        this.goalLabel.string = this.pond.active ? '将所有青蛙抓入池塘' : `将所有${r.config.animal}捞进网兜`;
        const frame = this.animals[r.stage];
        for (const target of this.targets) {
            target.spriteFrame = frame;
            target.getComponent(UITransform).setContentSize(frame.originalSize.width * UNIT, frame.originalSize.height * UNIT);
        }
        this.drawField();
        this.refreshHud();
    }

    private get blocked(): boolean {
        return this.hidden || this.leaving || this.pendingReward || this.interstitial || SdkUtils.isRewardedVideoBusy();
    }

    private get activePlayer(): boolean {
        return this.entered && !this.exited && !this.blocked;
    }

    private onGesture(): void {
        if (this.blocked) return;
        if (this.feed && !this.entered) FeedAcquisitionService.activateFromFirstTouch();
        if (!this.music.playing) this.syncAudio();
    }

    private grab(): void {
        if (!this.activePlayer || this.pauseOverlay.active || this.resultOverlay.active || !this.round.reach()) return;
        if (AudioManager.canPlaySound()) this.sound.playOneShot(this.reachClip, .7);
    }

    protected update(dt: number): void {
        if (this.blocked || this.pauseOverlay.active || this.resultOverlay.active || !(dt > 0) || !Number.isFinite(dt)) return;
        if (this.skipFrame) {
            this.skipFrame = false;
            return;
        }
        const r = this.round;
        if (!this.entered || this.exited) {
            if (r.attempts === 0 && r.phase === 'playing') {
                r.preview(dt);
                this.drawField();
            }
            return;
        }
        const oldPhase = r.phase;
        const seconds = Math.ceil(r.remaining);
        const slowSeconds = Math.ceil(r.slowLeft);
        const contact = r.tick(dt);
        this.comboAge += dt;
        if (contact === 'hit') {
            SdkUtils.vibrateShort();
            this.comboAge = 0;
        }
        for (const target of r.targets) {
            if (target.age >= ARRIVAL && target.age - dt < ARRIVAL && AudioManager.canPlaySound()) {
                this.sound.playOneShot(this.collectClip, .82);
            }
        }
        if (r.phase !== 'playing') {
            this.resultAge += dt;
            if (r.phase === 'won') {
                const progress = Math.min(1, Math.max(0, (this.resultAge - CAPTURE_TIME) / .42));
                this.scoreLabel.string = String(r.score + Math.round(r.bonus * progress));
            }
        }
        this.drawField();
        if (contact || r.phase !== oldPhase || Math.ceil(r.remaining) !== seconds || Math.ceil(r.slowLeft) !== slowSeconds) {
            this.refreshHud();
        }
        if (this.resultAge >= (r.phase === 'won' ? .88 : .32)) this.showResult();
    }

    private drawField(): void {
        const r = this.round;
        const extension = r.strokeAge <= CONTACT_TIME ? r.strokeAge / CONTACT_TIME
            : (STROKE_TIME - r.strokeAge) / (STROKE_TIME - CONTACT_TIME);
        this.reach.setPosition(0, this.restY + 205 * UNIT * Math.sin(extension * Math.PI / 2), 0);
        let pulse = 0;
        for (let i = 0; i < this.targets.length; i++) {
            const node = this.targets[i].node;
            const target = r.targets[i];
            node.active = target.age < CAPTURE_TIME;
            if (!node.active) continue;
            const angle = (target.age < 0 ? r.angleAt(i) : target.angle) * Math.PI / 180;
            const travel = Math.min(1, Math.max(0, target.age / ARRIVAL));
            const fade = Math.max(0, (target.age - ARRIVAL) / (CAPTURE_TIME - ARRIVAL));
            const radius = 296 * (1 - travel * (2 - travel));
            const scale = 1 - .12 * travel - .32 * fade;
            const flipped = this.scoop.active && i >= TARGET_COUNT / 2;
            node.setPosition(-Math.sin(angle) * radius, -Math.cos(angle) * radius, 0);
            node.setScale(flipped ? -scale : scale, scale, 1);
            this.fades[i].opacity = Math.round(255 * (1 - fade));
            pulse = Math.max(pulse, Math.sin(Math.PI * fade));
        }
        const receiver = this.pond.active ? this.pond : this.basket;
        receiver.setScale(1 + .07 * pulse, 1 - .05 * pulse, 1);
        this.comboLabel.node.active = r.combo > 1 && this.comboAge < .63;
        if (this.comboLabel.node.active) {
            const size = 1 + .18 * Math.max(0, 1 - this.comboAge / .16);
            this.comboLabel.node.setScale(size, size, 1);
        }
    }

    private refreshHud(): void {
        const r = this.round;
        this.timerLabel.string = `时间  ${Math.ceil(r.remaining)}s`;
        this.scoreLabel.string = String(r.score);
        this.comboLabel.string = `连击×${r.combo}`;
        this.slowCaption.string = r.slowLeft > 0 ? `${Math.ceil(r.slowLeft)}秒` : '减速';
        this.slowBadge.active = r.slowLeft === 0;
        this.slowButton.interactable = !this.pendingReward && r.canSlow;
        this.timeButton.interactable = !this.pendingReward && r.phase === 'playing';
        this.reviveButton.interactable = !this.pendingReward && r.canRevive;
    }

    private showResult(): void {
        const r = this.round;
        const won = r.phase === 'won';
        const final = won && r.finalStage;
        this.resultTitle.string = won ? '挑战成功' : '挑战失败';
        const summary = won ? (final ? '五关全部完成！' : `第${r.stage + 1}关  评级 ${r.rating}`)
            : `时间到，已抓到 ${r.hits}/${TARGET_COUNT} 只${r.config.animal}`;
        this.resultDetail.string = [
            summary, `得分 ${r.score + r.bonus}　用时 ${r.elapsed.toFixed(2)} 秒`,
            `出手 ${r.attempts} 次　最高连击 ${r.bestCombo} 次`,
        ].join('\n');
        this.nextButton.node.active = won && !final;
        this.reviveButton.node.active = r.canRevive;
        this.replayCaption.string = final ? '再玩一轮' : '重玩本关';
        this.resultOverlay.active = true;
        void AudioManager.playEffect(won ? soundName.up : soundName.fail);
        adc.onLevelResult(r.stage + 1, won ? 'pass' : 'fail');
    }

    private next(): void {
        if (!this.activePlayer || !this.resultOverlay.active || this.round.phase !== 'won' || this.round.finalStage) return;
        this.round = new QuickCatchRound(this.round.stage + 1);
        this.openStage();
    }

    private replay(): void {
        if (!this.activePlayer || !this.resultOverlay.active) return;
        const restart = this.round.finalStage && this.round.phase === 'won';
        this.round = new QuickCatchRound(restart ? 0 : this.round.stage);
        this.openStage();
    }

    private async reward(kind: Reward): Promise<void> {
        const r = this.round;
        if (!this.activePlayer || this.pauseOverlay.active || SdkUtils.isFullscreenAdBusy() ||
            this.resultOverlay.active !== (kind === 'revive')) return;
        const eligible = { slow: r.canSlow, time: r.phase === 'playing', revive: r.canRevive };
        if (!eligible[kind]) return;
        const generation = this.generation;
        this.pendingReward = true;
        this.refreshHud();
        this.syncAudio();
        let granted = false;
        try {
            granted = await SdkUtils.showRewardedVideo();
        } catch (error) {
            console.warn('[QuickCatch] 激励视频未完成', error);
        }
        if (this.leaving || this.generation !== generation) return;
        this.pendingReward = false;
        if (granted) {
            if (kind === 'slow') r.slow();
            if (kind === 'time') r.addTime();
            if (kind === 'revive' && r.revive()) {
                this.resultAge = 0;
                this.resultOverlay.active = false;
            }
        }
        this.skipFrame = true;
        this.refreshHud();
        this.syncAudio();
    }

    private pause(): void {
        if (!this.activePlayer || this.round.phase !== 'playing') return;
        this.pauseOverlay.active = true;
        this.syncAudio();
    }

    private resume(): void {
        if (!this.activePlayer || !this.pauseOverlay.active) return;
        this.pauseOverlay.active = false;
        this.skipFrame = true;
        this.syncAudio();
    }

    private async home(): Promise<void> {
        if (!this.activePlayer || GameSceneBundle.isLoadingScene) return;
        this.leaving = true;
        this.generation++;
        this.syncAudio();
        try {
            await GameSceneBundle.loadScene(GameSceneName.Main);
        } catch (error) {
            this.leaving = false;
            this.syncAudio();
            console.warn('[QuickCatch] 返回大厅失败', error);
        }
    }

    private feedChanged = (state: FeedAcquisitionState): void => {
        if (state.entered === this.entered && state.exited === this.exited) return;
        this.entered = state.entered;
        this.exited = state.exited;
        this.skipFrame = true;
        if (this.entered && !this.exited) {
            this.scheduleInterstitial();
            void this.reportReady();
        } else {
            this.generation++;
            this.pendingReward = false;
            adc.cancelFeedEntryInterstitial();
        }
        this.refreshHud();
        this.syncAudio();
    };

    private scheduleInterstitial(): void {
        if (this.entered && !this.exited) adc.scheduleFeedEntryInterstitial(
            () => !this.leaving && this.node?.isValid && this.entered && !this.exited);
    }

    private async reportReady(): Promise<void> {
        if (!this.feed || this.hidden || this.leaving || this.reporting || FeedAcquisitionService.getState().sceneReadyReported) return;
        this.reporting = true;
        try {
            await FeedAcquisitionService.reportSceneReadyAfterStableRender({
                owner: this.node, requiredVisibleNodes: [
                    this.water.active ? this.water : this.beach, this.pond.active ? this.pond : this.basket, this.reach,
                ],
                stableFrameCount: 3, surfaceDelayMs: 180,
                isReady: () => !this.hidden && !this.leaving,
            });
        } catch (error) {
            console.warn('[QuickCatch] 推荐流就绪上报失败', error);
        } finally {
            this.reporting = false;
        }
    }

    private syncAudio(): void {
        if (this.blocked || this.exited || this.pauseOverlay.active || gameStorage.getMusic() === 1) {
            this.music.pause();
        } else if (!this.music.playing) {
            this.music.play();
        }
    }

    private onHide(): void { this.hidden = true; this.syncAudio(); }
    private onShow(): void {
        this.hidden = false;
        this.skipFrame = true;
        void this.reportReady();
        this.syncAudio();
    }

    private onAdShown(): void { this.interstitial = true; this.syncAudio(); }
    private onAdClosed(): void { this.interstitial = false; this.skipFrame = true; this.syncAudio(); }

    protected onDestroy(): void {
        this.leaving = true;
        this.generation++;
        if (this.music?.isValid) this.music.stop();
        this.releaseMusic?.();
        this.node.off(Node.EventType.TOUCH_START, this.onGesture, this, true);
        if (this.surface?.isValid) this.surface.off(Node.EventType.TOUCH_START, this.grab, this);
        for (const [button, action] of this.bindings) {
            if (button.node?.isValid) button.node.off(Button.EventType.CLICK, action, this);
        }
        game.off(Game.EVENT_HIDE, this.onHide, this);
        game.off(Game.EVENT_SHOW, this.onShow, this);
        director.off(SdkUtils.EVENT_INTERSTITIAL_SHOWN, this.onAdShown, this);
        director.off(SdkUtils.EVENT_INTERSTITIAL_ENDED, this.onAdClosed, this);
        view.off('canvas-resize', this.fitScreen, this);
        if (this.feed) {
            FeedAcquisitionService.removeListener(this.feedChanged);
            adc.cancelFeedEntryInterstitial();
            FeedAcquisitionService.completeSession();
        }
    }
}
