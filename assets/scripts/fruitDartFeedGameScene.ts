import {
    _decorator, AudioClip, AudioSource, Button, Component, Game, game, instantiate, Label,
    Node, ResolutionPolicy, Sprite, UITransform, Vec3, view,
} from 'cc';
import AudioManager from './framework/AudioManager';
import { GameSceneBundle, GameSceneName } from './framework/GameSceneBundle';
import { adc } from './framework/Platform/ADController';
import { FeedAcquisitionService, FeedAcquisitionState } from './framework/Platform/FeedAcquisitionService';
import { SdkUtils } from './framework/Platform/sdk/SdkUtils';
import { FRUIT_DART_STAGES, FruitDartRound } from './fruitDartRules';
import { soundName } from './gamePrefabMgr';

const { ccclass, property } = _decorator;
const IMPACT_HOLD = .55;
type Reward = 'slow' | 'supply' | 'revive';

@ccclass('fruitDartFeedGameScene')
export class fruitDartFeedGameScene extends Component {
    @property(Node) surface: Node = null;
    @property(Node) backdrop: Node = null;
    @property(Node) field: Node = null;
    @property([Node]) rings: Node[] = [];
    @property([Node]) fruits: Node[] = [];
    @property(Node) readyDart: Node = null;
    @property(Node) hud: Node = null;
    @property(Label) stageLabel: Label = null;
    @property(Label) timerLabel: Label = null;
    @property(Label) ammoLabel: Label = null;
    @property(Node) hint: Node = null;
    @property(Button) slowButton: Button = null;
    @property(Button) supplyButton: Button = null;
    @property(Button) backButton: Button = null;
    @property(Node) exitOverlay: Node = null;
    @property(Button) continueButton: Button = null;
    @property(Button) exitButton: Button = null;
    @property(Node) resultOverlay: Node = null;
    @property(Label) resultTitle: Label = null;
    @property(Label) resultDetail: Label = null;
    @property(Button) nextButton: Button = null;
    @property(Button) reviveButton: Button = null;
    @property(Button) replayButton: Button = null;
    @property(Button) homeButton: Button = null;
    @property(AudioSource) sfx: AudioSource = null;
    @property([AudioClip]) clips: AudioClip[] = [];

    private round = new FruitDartRound();
    private dartViews: Node[] = [];
    private fruitScales: Vec3[] = [];
    private buttons: [Button, () => void][] = [];
    private slowCaption: Label = null;
    private slowBadge: Node = null;
    private resultDelay = 0;
    private displayedSeconds = -1;
    private feed = false;
    private entered = true;
    private exited = false;
    private started = false;
    private hidden = false;
    private leaving = false;
    private disposed = false;
    private reportingReady = false;
    private pendingReward = false;
    private generation = 0;
    private skipResumeFrame = false;
    private recoverAudioOnTouch = true;
    private shotAnglesAtExit: number[] = null;

    protected onLoad(): void {
        view.setDesignResolutionSize(750, 1624, ResolutionPolicy.FIXED_WIDTH);
        const state = FeedAcquisitionService.getState();
        this.feed = state.active;
        this.entered = !this.feed || state.entered;
        this.exited = this.feed && state.exited;
        this.fruitScales = this.fruits.map(node => node.scale.clone());
        this.slowCaption = this.slowButton.node.getChildByName('Label').getComponent(Label);
        this.slowBadge = this.slowButton.node.getChildByName('SlowdownAdBadge');
        this.buttons = [
            [this.slowButton, () => this.reward('slow')], [this.supplyButton, () => this.reward('supply')],
            [this.reviveButton, () => this.reward('revive')], [this.nextButton, this.next],
            [this.replayButton, this.replay], [this.homeButton, this.home],
            [this.backButton, this.pause], [this.continueButton, this.resume], [this.exitButton, this.home],
        ];
        for (const [button, action] of this.buttons) button.node.on(Button.EventType.CLICK, action, this);
        this.surface.on(Node.EventType.TOUCH_START, this.shoot, this);
        game.on(Game.EVENT_HIDE, this.onHide, this);
        game.on(Game.EVENT_SHOW, this.onShow, this);
        view.on('canvas-resize', this.fitField, this);
        this.fitField();
        this.openStage();
    }

    protected start(): void {
        this.started = true;
        adc.onEnterGame(this.node);
        if (this.feed) {
            FeedAcquisitionService.addListener(this.onFeedState);
            void this.reportReady();
            if (this.entered && !this.exited) this.scheduleInterstitial();
        }
        this.syncAudio();
    }

    private fitField(): void {
        const screen = view.getVisibleSize();
        const scale = Math.min(1, screen.width / 750, screen.height / 1624);
        if (scale <= 0) return;
        this.field.setScale(scale, scale, 1);
        this.readyDart.setPosition(0, -.34 * screen.height / scale, 0);
    }

    private openStage(): void {
        const r = this.round;
        this.resultOverlay.active = false;
        this.exitOverlay.active = false;
        this.hud.active = true;
        this.resultDelay = 0;
        this.displayedSeconds = -1;
        this.stageLabel.string = `第${r.stage}关 射击水果挑战`;
        this.fruits.forEach((fruit, index) => {
            fruit.setScale(this.fruitScales[index]);
            fruit.active = index === r.stage - 1;
        });
        // The ring node is the spin pivot; each wooden piece has its own center of curvature.
        r.config.rings.forEach((ring, index) => {
            ring.arcs.forEach((arc, arcIndex) => {
                const node = this.rings[index].children[arcIndex];
                node.setPosition(arc.x, arc.y, 0);
                node.getComponent(UITransform).setContentSize(2 * arc.radius, 2 * arc.radius);
                const sprite = node.getComponent(Sprite);
                sprite.fillStart = arc.start / 360;
                sprite.fillRange = arc.sweep / 360;
            });
        });
        this.refreshHud();
        this.drawField();
    }

    private shoot(): void {
        if (this.resultOverlay.active || !this.activate() || !this.round.shoot(this.readyDart.position.y)) return;
        this.playClip(0, .42);
        this.refreshHud();
        this.drawField();
    }

    protected update(dt: number): void {
        if (!this.started || this.paused || this.resultOverlay.active || !Number.isFinite(dt) || dt <= 0) return;
        if (this.skipResumeFrame) {
            this.skipResumeFrame = false;
            return;
        }
        const r = this.round;
        if (!this.entered || this.exited) {
            r.preview(dt);
            this.drawField();
            return;
        }
        const previousPhase = r.phase;
        const wasSlowed = r.slowed;
        const timeWasLeft = r.remaining > 0;
        const events = r.advance(dt);
        for (const event of events) {
            this.playClip(event.kind === 'fruit' ? 2 : 1, event.kind === 'fruit' ? .65 : .45);
            SdkUtils.vibrateShort();
        }
        if (r.phase !== previousPhase) {
            this.resultDelay = IMPACT_HOLD;
            this.refreshHud();
        } else if (this.resultDelay > 0) {
            this.resultDelay = Math.max(0, this.resultDelay - dt);
        }
        if (r.slowed !== wasSlowed || (timeWasLeft && r.remaining === 0)) this.refreshHud();
        this.refreshTimer();
        this.drawField();
        if (r.phase !== 'playing' && this.resultDelay === 0) this.showResult();
    }

    private drawField(): void {
        const r = this.round;
        this.rings.forEach((ring, index) => { ring.angle = r.angles[index]; });
        this.readyDart.active = r.phase === 'playing' && r.ammo > 0 && r.remaining > 0;
        while (this.dartViews.length < r.darts.length) {
            const dart = instantiate(this.readyDart);
            this.field.addChild(dart);
            // An embedded tip disappears under the fruit skin.
            dart.setSiblingIndex(this.fruits[0].getSiblingIndex());
            this.dartViews.push(dart);
        }
        this.dartViews.forEach((node, index) => {
            const dart = r.darts[index];
            node.active = !!dart && this.entered && !this.exited;
            if (node.active) {
                node.setPosition(dart.x, dart.y, 0);
                node.angle = dart.rotation;
            }
        });
        if (r.phase === 'won') {
            const base = this.fruitScales[r.stage - 1];
            const age = IMPACT_HOLD - this.resultDelay;
            const impact = Math.sin(Math.min(1, age / .24) * Math.PI);
            this.fruits[r.stage - 1].setScale(base.x * (1 + .09 * impact), base.y * (1 - .11 * impact), base.z);
        }
    }

    private refreshTimer(): void {
        const seconds = Math.ceil(this.round.remaining);
        if (this.displayedSeconds === seconds) return;
        this.displayedSeconds = seconds;
        this.timerLabel.string = `剩余：${seconds}s`;
    }

    private refreshHud(): void {
        const r = this.round;
        const available = !this.paused && !this.exited;
        this.ammoLabel.string = `×${r.ammo}`;
        this.hint.active = r.phase === 'playing';
        this.slowButton.interactable = available && r.canSlow;
        this.supplyButton.interactable = available && r.canAdd;
        this.reviveButton.interactable = available && r.canRevive;
        this.slowCaption.string = r.slowed ? '降速中' : '降速';
        this.slowBadge.active = !r.slowed;
        this.refreshTimer();
    }

    private showResult(): void {
        const r = this.round;
        const won = r.phase === 'won';
        const final = won && r.stage === FRUIT_DART_STAGES.length;
        this.resultTitle.string = won ? '挑战成功' : '挑战失败';
        const outcome = won
            ? (final ? '三关水果全部命中！' : `命中${r.config.fruitName}！`)
            : (r.failureReason === 'timeout' ? '时间到了' : '飞镖用完了');
        this.resultDetail.string = `第 ${r.stage} 关 · ${outcome}\n使用 ${r.shotsUsed} 镖　剩余 ${Math.ceil(r.remaining)} 秒`;
        if (r.canRevive) this.resultDetail.string += '\n复活可补 3 镖和 15 秒';
        this.nextButton.node.active = won && !final;
        this.reviveButton.node.active = r.canRevive;
        this.resultOverlay.active = true;
        AudioManager.playEffect(won ? soundName.up : soundName.fail);
        adc.onLevelResult(r.stage, won ? 'pass' : 'fail');
    }

    private next(): void {
        if (!this.resultOverlay.active || !this.activate() || !this.round.nextStage()) return;
        this.generation++;
        this.openStage();
    }

    private replay(): void {
        if (!this.resultOverlay.active || !this.activate()) return;
        this.generation++;
        this.round = new FruitDartRound();
        this.openStage();
    }

    private async reward(kind: Reward): Promise<void> {
        const r = this.round;
        if (!this.activate() || SdkUtils.isFullscreenAdBusy()) return;
        const eligible = { slow: r.canSlow, supply: r.canAdd, revive: r.canRevive };
        if (!eligible[kind] || this.resultOverlay.active !== (kind === 'revive')) return;
        const generation = this.generation;
        this.pendingReward = true;
        this.refreshHud();
        this.syncAudio();
        let granted = false;
        try {
            granted = await SdkUtils.showRewardedVideo();
        } catch (error) {
            console.warn('[FruitDart] 激励视频未完成', error);
        }
        if (this.disposed || this.leaving) return;
        if (generation === this.generation) {
            this.pendingReward = false;
            if (granted) {
                if (kind === 'slow') r.slowDown();
                if (kind === 'supply') r.addDarts();
                if (kind === 'revive' && r.revive()) this.openStage();
            }
            this.skipResumeFrame = true;
        }
        this.refreshHud();
        this.syncAudio(true);
    }

    private get paused(): boolean {
        return this.hidden || this.leaving || this.disposed || this.exitOverlay.active ||
            this.pendingReward || SdkUtils.isRewardedVideoBusy();
    }

    private activate(): boolean {
        if (!this.started || this.paused || this.exited) return false;
        if (this.feed && !this.entered) FeedAcquisitionService.activateFromFirstTouch();
        if (!this.entered) return false;
        if (this.recoverAudioOnTouch) {
            this.recoverAudioOnTouch = false;
            this.syncAudio(true);
        }
        return true;
    }

    private pause(): void {
        if (this.resultOverlay.active || this.round.phase !== 'playing' || !this.activate()) return;
        this.exitOverlay.active = true;
        this.syncAudio();
    }

    private resume(): void {
        if (!this.exitOverlay.active || this.hidden || this.leaving || this.exited || this.pendingReward) return;
        this.exitOverlay.active = false;
        this.skipResumeFrame = true;
        this.refreshHud();
        this.syncAudio(true);
    }

    private async home(): Promise<void> {
        if (this.hidden || this.leaving || this.exited || this.pendingReward || SdkUtils.isRewardedVideoBusy()) return;
        this.leaving = true;
        this.generation++;
        this.syncAudio();
        try {
            await GameSceneBundle.loadScene(GameSceneName.Main);
        } catch (error) {
            this.leaving = false;
            this.refreshHud();
            this.syncAudio(true);
            console.warn('[FruitDart] 返回大厅失败', error);
        }
    }

    private onFeedState = (state: FeedAcquisitionState): void => {
        if (this.entered === state.entered && this.exited === state.exited) return;
        this.entered = state.entered;
        this.exited = state.exited;
        this.recoverAudioOnTouch = true;
        this.skipResumeFrame = true;
        if (this.entered && !this.exited) {
            // The visible card keeps turning. A shot in flight resumes against
            // exactly the ring positions it was approaching before the feed exit.
            if (this.shotAnglesAtExit) {
                this.round.angles = this.shotAnglesAtExit;
                this.shotAnglesAtExit = null;
            }
            this.scheduleInterstitial();
            void this.reportReady();
        } else {
            if (this.round.darts.some(dart => dart.state === 'flying')) {
                this.shotAnglesAtExit = this.round.angles.slice();
            }
            this.sfx.stop();
            this.generation++;
            this.pendingReward = false;
            adc.cancelFeedEntryInterstitial();
        }
        this.refreshHud();
        this.drawField();
        this.syncAudio(true);
    };

    private scheduleInterstitial(): void {
        adc.scheduleFeedEntryInterstitial(() => !this.disposed && !this.leaving && this.entered && !this.exited);
    }

    private async reportReady(): Promise<void> {
        if (!this.started || !this.feed || this.hidden || this.disposed || this.leaving || this.reportingReady ||
            FeedAcquisitionService.getState().sceneReadyReported) return;
        this.reportingReady = true;
        try {
            await FeedAcquisitionService.reportSceneReadyAfterStableRender({
                owner: this.node, requiredVisibleNodes: [
                    this.surface, this.backdrop, this.fruits[this.round.stage - 1], ...this.rings.map(ring => ring.children[0]),
                ],
                stableFrameCount: 3, surfaceDelayMs: 180,
                isReady: () => !this.disposed && !this.leaving && !this.hidden,
            });
        } catch (error) {
            console.warn('[FruitDart] 推荐流就绪上报失败', error);
        } finally {
            this.reportingReady = false;
        }
    }

    private playClip(index: number, volume: number): void {
        const clip = this.clips[index];
        if (!clip || !AudioManager.canPlaySound()) return;
        this.sfx.stop();
        this.sfx.clip = clip;
        this.sfx.volume = volume;
        this.sfx.play();
    }

    private syncAudio(recover = false): void {
        if (this.hidden) {
            this.sfx.stop();
            AudioManager.stopMusic();
        } else if (this.paused) {
            this.sfx.stop();
            AudioManager.pauseBgmForVideo();
        } else {
            AudioManager.setSoundEvent();
            if (recover) AudioManager.restartMusic(soundName.getUserBgm);
            else AudioManager.playMusic(soundName.getUserBgm);
        }
    }

    private onHide(): void {
        this.hidden = true;
        this.recoverAudioOnTouch = true;
        this.syncAudio();
    }

    private onShow(): void {
        this.hidden = false;
        this.skipResumeFrame = true;
        this.refreshHud();
        void this.reportReady();
        this.syncAudio(true);
    }

    protected onDestroy(): void {
        this.disposed = true;
        if (this.surface?.isValid) this.surface.off(Node.EventType.TOUCH_START, this.shoot, this);
        for (const [button, action] of this.buttons) {
            if (button?.node?.isValid) button.node.off(Button.EventType.CLICK, action, this);
        }
        view.off('canvas-resize', this.fitField, this);
        game.off(Game.EVENT_HIDE, this.onHide, this);
        game.off(Game.EVENT_SHOW, this.onShow, this);
        if (this.feed) {
            FeedAcquisitionService.removeListener(this.onFeedState);
            adc.cancelFeedEntryInterstitial();
            FeedAcquisitionService.completeSession();
        }
    }
}
