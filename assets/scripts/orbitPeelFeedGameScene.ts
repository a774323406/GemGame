import { _decorator, Button, Color, Component, Game, game, Graphics, Label, Node, ResolutionPolicy, Sprite, SpriteFrame, UIOpacity, UITransform, Vec2, view, Widget } from 'cc';
import AudioManager from './framework/AudioManager';
import { GameSceneBundle, GameSceneName } from './framework/GameSceneBundle';
import { adc } from './framework/Platform/ADController';
import { FeedAcquisitionService, FeedAcquisitionState } from './framework/Platform/FeedAcquisitionService';
import { EnvTool } from './framework/Platform/sdk/EnvTool';
import { SdkUtils } from './framework/Platform/sdk/SdkUtils';
import { soundName } from './gamePrefabMgr';
import { OrbitPeelRound, ORBIT_PEEL_STAGES, PEEL_COUNT, PEEL_FLIGHT_SECONDS, SECTOR_DEGREES } from './orbitPeelRules';

const KNIFE_IDLE_Y = -228;
// Both 400 px fruit frames have a 196 px outer radius and an approximately 170 px peel centroid.
const PEEL_OUTER_RADIUS_RATIO = 196 / 400;
const PEEL_CENTROID_RADIUS_RATIO = 170 / 400;
const HINT_FADE_SECONDS = .35;
const RAD = Math.PI / 180;

const { ccclass, property } = _decorator;

@ccclass('orbitPeelFeedGameScene')
export class orbitPeelFeedGameScene extends Component {
    @property(Node) surface: Node = null;
    @property(Node) disk: Node = null;
    @property(Node) knife: Node = null;
    @property(Sprite) peeled: Sprite = null;
    @property([Sprite]) peels: Sprite[] = [];
    @property([SpriteFrame]) intactFrames: SpriteFrame[] = [];
    @property([SpriteFrame]) peeledFrames: SpriteFrame[] = [];
    @property(Node) hud: Node = null;
    @property(UIOpacity) hintOpacity: UIOpacity = null;
    @property(Node) resultOverlay: Node = null;
    @property(Node) exitOverlay: Node = null;
    @property(Label) scoreLabel: Label = null;
    @property(Label) comboLabel: Label = null;
    @property(Label) countdownLabel: Label = null;
    @property(Label) progressLabel: Label = null;
    @property(Graphics) progressSlots: Graphics = null;
    @property(Label) timerLabel: Label = null;
    @property(Label) stageLabel: Label = null;
    @property(Label) resultTitle: Label = null;
    @property(Label) resultDetail: Label = null;
    @property(Button) backButton: Button = null;
    @property(Button) slowdownButton: Button = null;
    @property(Button) reviveButton: Button = null;
    @property(Button) nextButton: Button = null;
    @property(Button) replayButton: Button = null;
    @property(Button) homeButton: Button = null;
    @property(Button) continueButton: Button = null;
    @property(Button) exitButton: Button = null;

    round = new OrbitPeelRound();
    private skipResumedFrame = false;
    private feed = false;
    private entered = true;
    private exited = false;
    private countdownLeft = 3;
    private hintFadeLeft = 0;
    private hidden = false;
    private disposed = false;
    private leaving = false;
    private adInFlight = false;
    private adScheduled = false;
    private serial = 0;
    private audioTouchRecovered = false;
    private resultDelay = 0;
    private buttons: [Button, () => void][] = [];

    protected onLoad(): void {
        view.setDesignResolutionSize(750, 1624, ResolutionPolicy.FIXED_WIDTH);
        FeedAcquisitionService.init();
        this.feed = FeedAcquisitionService.isActive();
        const state = FeedAcquisitionService.getState();
        this.entered = !this.feed || state.entered;
        this.exited = this.feed && state.exited;
        this.buttons = [
            [this.backButton, this.requestExit], [this.continueButton, this.cancelExit],
            [this.exitButton, this.home], [this.homeButton, this.home], [this.reviveButton, this.revive],
            [this.slowdownButton, this.slowdown], [this.replayButton, this.replay], [this.nextButton, this.nextStage],
        ];
        for (const [button, action] of this.buttons) button.node.on(Button.EventType.CLICK, action, this);
        this.surface.on(Node.EventType.TOUCH_START, this.onTap, this);
        game.on(Game.EVENT_HIDE, this.onHide, this);
        game.on(Game.EVENT_SHOW, this.onShow, this);
    }

    protected start(): void {
        this.startStage(1);
        FeedAcquisitionService.addListener(this.feedChanged);
        adc.onEnterGame(this.node);
        if (this.feed) {
            void FeedAcquisitionService.reportSceneReadyAfterStableRender({
                owner: this.node, requiredVisibleNodes: [this.surface, this.peeled.node, this.peels[0].node, this.knife],
                stableFrameCount: 3, surfaceDelayMs: 180,
                isReady: () => !this.disposed && !this.leaving && !this.exited,
            });
        }
        this.scheduleAd();
        this.syncAudio();
    }

    private feedChanged = (state: FeedAcquisitionState): void => {
        if (!this.feed) return;
        const wasPlaying = this.entered && !this.exited;
        this.entered = state.entered;
        this.exited = state.exited;
        if (this.entered && !this.exited) {
            this.scheduleAd();
        } else {
            if (this.adScheduled) adc.cancelFeedEntryInterstitial();
            this.adScheduled = false;
            if (this.exited) {
                this.skipResumedFrame = true;
                this.serial++;
                this.adInFlight = false;
            }
        }
        this.render();
        this.syncAudio(wasPlaying !== (this.entered && !this.exited));
    };

    private scheduleAd(): void {
        if (!this.feed || !this.entered || this.exited || this.adScheduled) return;
        this.adScheduled = true;
        adc.scheduleFeedEntryInterstitial(() => !this.disposed && !this.leaving && this.entered && !this.exited);
    }

    private paused(): boolean {
        return this.hidden || this.leaving || this.disposed || this.exitOverlay.active ||
            this.adInFlight || SdkUtils.isFullscreenAdBusy();
    }

    private activate(): boolean {
        if (this.paused() || this.exited) return false;
        if (this.feed && !this.entered) FeedAcquisitionService.activateFromFirstTouch();
        return this.entered && !this.exited;
    }

    private syncAudio(restart = false): void {
        if (this.paused()) {
            this.audioTouchRecovered = false;
            AudioManager.pauseBgmForVideo();
        } else {
            AudioManager.setSoundEvent();
            if (restart) AudioManager.restartMusic(soundName.getUserBgm);
            else AudioManager.playMusic(soundName.getUserBgm);
        }
    }

    private onHide(): void {
        this.hidden = true;
        this.syncAudio();
    }

    private onShow(): void {
        this.hidden = false;
        this.skipResumedFrame = true;
        this.render();
        this.syncAudio(true);
    }

    private onTap(): void {
        if (!this.activate() || this.resultOverlay.active) return;
        if (!this.audioTouchRecovered) {
            this.syncAudio(true);
            this.audioTouchRecovered = true;
        }
        if (this.countdownLeft > 0 || this.resultDelay > 0) return;
        if (!this.round.strike()) return;
        if (this.hintOpacity.node.active && this.hintFadeLeft === 0) this.hintFadeLeft = HINT_FADE_SECONDS;
        this.render();
    }

    protected update(dt: number): void {
        if (this.paused() || this.exited) {
            this.skipResumedFrame = true;
            return;
        }
        if (this.skipResumedFrame) {
            this.skipResumedFrame = false;
            return;
        }
        let step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
        if (!this.entered) {
            if (this.round.phase === 'ready') this.round.tick(step);
            this.render();
            return;
        }
        if (this.round.phase === 'ready') {
            const warmup = Math.min(this.countdownLeft, step);
            this.round.tick(warmup);
            this.countdownLeft = Math.max(0, this.countdownLeft - warmup);
            if (this.countdownLeft < 1e-8) {
                this.countdownLeft = 0;
                this.round.start();
            }
            this.render();
            step -= warmup;
        }
        if (step <= 0 || this.resultOverlay.active) return;
        if (this.hintFadeLeft > 0) {
            this.hintFadeLeft = Math.max(0, this.hintFadeLeft - step);
            this.hintOpacity.opacity = Math.round(255 * this.hintFadeLeft / HINT_FADE_SECONDS);
            if (this.hintFadeLeft === 0) this.hintOpacity.node.active = false;
        }
        if (this.resultDelay > 0) {
            this.round.tick(step);
            this.resultDelay = Math.max(0, this.resultDelay - step);
            this.render();
            if (this.resultDelay === 0) this.showResult();
            return;
        }
        const previous = this.round.cleared;
        this.round.tick(step);
        if (this.round.cleared > previous) {
            this.updateTicketProgress();
            AudioManager.playEffect(soundName.pingPongHit);
            SdkUtils.vibrateShort();
        }
        this.render();
        if (this.round.phase === 'success') {
            this.resultDelay = PEEL_FLIGHT_SECONDS;
            AudioManager.playEffect(soundName.up);
        } else if (this.round.phase === 'failure') {
            this.resultDelay = .4;
        }
    }

    private render(): void {
        const r = this.round;
        const angle = r.angle;
        this.disk.angle = angle;
        const contactY = this.disk.position.y - r.stage.diameter * PEEL_OUTER_RADIUS_RATIO;
        this.knife.setPosition(0, KNIFE_IDLE_Y + (contactY - KNIFE_IDLE_Y) * r.knifeExtension, 0);
        for (let i = 0; i < this.peels.length; i++) {
            if (r.pieces[i].removed) this.renderDetachedPeel(i, angle);
        }
        this.timerLabel.string = String(Math.ceil(r.timeLeft));
        this.comboLabel.node.active = r.combo > 1;
        this.countdownLabel.node.active = r.phase === 'ready' && this.entered && !this.exited;
        if (this.countdownLabel.node.active) this.countdownLabel.string = String(Math.max(1, Math.ceil(this.countdownLeft - 1e-8)));
        this.slowdownButton.interactable = !this.paused() && !this.exited && r.canSlowDown;
        this.reviveButton.node.active = r.phase === 'failure';
        this.nextButton.node.active = r.phase === 'success' && r.stageNumber < ORBIT_PEEL_STAGES.length;
        for (const button of [this.reviveButton, this.nextButton, this.replayButton, this.homeButton]) {
            button.interactable = !this.adInFlight && !this.leaving && !this.exited;
        }
    }

    private updateTicketProgress(): void {
        const { cleared, score, combo } = this.round;
        this.progressLabel.string = `${cleared}/${PEEL_COUNT}`;
        this.scoreLabel.string = `得分 ${score}`;
        if (combo > 1) this.comboLabel.string = `${combo} 连击`;

        const slots = this.progressSlots;
        const { width, height } = slots.getComponent(UITransform).contentSize;
        const pitch = width / PEEL_COUNT;
        slots.clear();
        for (let i = 0; i < PEEL_COUNT; i++) {
            const x = (i + .5) * pitch - (width + height) / 2;
            slots.roundRect(x, -height / 2, height, height, 7);
            if (i < cleared) slots.fill();
            else slots.stroke();
        }
    }

    private renderDetachedPeel(index: number, diskAngle: number): void {
        const piece = this.round.pieces[index];
        const sprite = this.peels[index];
        const t = piece.flightAge;
        sprite.node.active = t < PEEL_FLIGHT_SECONDS;
        if (!sprite.node.active) return;
        // The wedge texture covers the whole disk. Rotate it about the wedge's own center of mass.
        const wedgeCenter = (index + .5) * SECTOR_DEGREES;
        const initial = (wedgeCenter + piece.cutAngle) * RAD;
        const side = Math.cos(initial) >= 0 ? 1 : -1;
        const worldAngle = piece.cutAngle + side * 175 * t;
        const spun = (wedgeCenter + worldAngle) * RAD;
        const centroidRadius = this.round.stage.diameter * PEEL_CENTROID_RADIUS_RATIO;
        const x = centroidRadius * (Math.cos(initial) - Math.cos(spun)) + side * 170 * t;
        const y = centroidRadius * (Math.sin(initial) - Math.sin(spun)) - 75 * t - 620 * t * t;
        const cos = Math.cos(diskAngle * RAD), sin = Math.sin(diskAngle * RAD);
        sprite.node.setPosition(x * cos + y * sin, -x * sin + y * cos, 0);
        sprite.node.angle = worldAngle - diskAngle;
        const alpha = Math.round(255 * Math.min(1, (PEEL_FLIGHT_SECONDS - t) / .18));
        sprite.color = new Color(255, 255, 255, alpha);
    }

    private showResult(): void {
        const r = this.round;
        const won = r.phase === 'success';
        this.resultTitle.string = won ? '挑战成功' : '挑战失败';
        const campaignWon = won && r.stageNumber === ORBIT_PEEL_STAGES.length;
        if (won) this.resultDetail.string = campaignWon ? `两关全部通关！\n总分 ${r.score}` : `番茄削好了！\n得分 ${r.score}`;
        else {
            const cause = r.failureReason === 'timeout' ? '时间到啦' : '削到了缺口';
            this.resultDetail.string = `${cause}！\n已削 ${r.cleared}/${PEEL_COUNT} · 得分 ${r.score}`;
        }
        this.hud.active = false;
        this.resultOverlay.active = true;
        this.replayButton.node.getComponent(Widget).verticalCenter = (campaignWon ? -270 : -345) / 1334;
        this.homeButton.node.getComponent(Widget).verticalCenter = (campaignWon ? -445 : -510) / 1334;
        this.render();
    }

    private replay(): void {
        if (!this.resultOverlay.active || !this.activate()) return;
        const campaignWon = this.round.phase === 'success' && this.round.stageNumber === ORBIT_PEEL_STAGES.length;
        this.startStage(campaignWon ? 1 : this.round.stageNumber, campaignWon ? 0 : this.round.startingScore);
    }

    private nextStage(): void {
        const r = this.round;
        if (!this.resultOverlay.active || r.phase !== 'success' || r.stageNumber >= ORBIT_PEEL_STAGES.length || !this.activate()) return;
        this.startStage(r.stageNumber + 1, r.score);
    }

    private startStage(stageNumber: number, startingScore = 0): void {
        this.serial++;
        this.resultDelay = 0;
        this.countdownLeft = 3;
        this.round = new OrbitPeelRound(stageNumber, startingScore);
        this.hintFadeLeft = 0;
        this.hintOpacity.opacity = 255;
        this.hintOpacity.node.active = stageNumber === 1;
        const { diameter, centerY } = this.round.stage;
        this.disk.setPosition(0, centerY, 0);
        this.countdownLabel.node.setPosition(0, centerY, 0);
        this.disk.getComponent(UITransform).setContentSize(diameter, diameter);
        this.peeled.spriteFrame = this.peeledFrames[stageNumber - 1];
        this.peeled.getComponent(UITransform).setContentSize(diameter, diameter);
        this.peels.forEach((sprite, i) => {
            sprite.spriteFrame = this.intactFrames[stageNumber - 1];
            sprite.getComponent(UITransform).setContentSize(diameter, diameter);
            sprite.type = Sprite.Type.FILLED;
            sprite.fillType = Sprite.FillType.RADIAL;
            sprite.fillCenter = new Vec2(.5, .5);
            sprite.fillStart = i / PEEL_COUNT;
            sprite.fillRange = 1 / PEEL_COUNT;
            sprite.color = Color.WHITE;
            sprite.node.setPosition(0, 0, 0);
            sprite.node.angle = 0;
            sprite.node.active = true;
        });
        this.stageLabel.string = `第${stageNumber}关 · ${this.round.stage.name}`;
        this.resultOverlay.active = false;
        this.exitOverlay.active = false;
        this.hud.active = true;
        this.updateTicketProgress();
        this.render();
    }

    private slowdown(): Promise<void> { return this.requestReward('slowdown'); }
    private revive(): Promise<void> { return this.requestReward('revive'); }

    private async requestReward(kind: 'slowdown' | 'revive'): Promise<void> {
        if (!this.activate()) return;
        if (kind === 'revive' ? !this.resultOverlay.active || this.round.phase !== 'failure' : !this.slowdownButton.interactable) return;
        const serial = this.serial;
        this.adInFlight = true;
        this.syncAudio();
        this.render();
        let rewarded = false;
        try {
            rewarded = await SdkUtils.showRewardedVideo();
        } catch (error) {
            console.warn('[OrbitPeel] 激励视频播放失败', error);
        }
        if (this.disposed || this.leaving || serial !== this.serial || !this.node?.isValid) return;
        this.adInFlight = false;
        this.skipResumedFrame = true;
        if (kind === 'revive' && rewarded && this.round.revive()) {
            this.countdownLeft = 3;
            this.resultOverlay.active = false;
            this.hud.active = true;
        }
        if (kind === 'slowdown' && rewarded) this.round.slowDown();
        if (!rewarded || kind === 'slowdown') {
            const message = rewarded ? '转速已降低' : '奖励未领取';
            try {
                EnvTool.getMiniGameApi()?.showToast?.({ title: message, icon: 'none' });
            } catch (error) {
                console.warn('[OrbitPeel] 广告结果提示显示失败', error);
            }
        }
        this.render();
        this.syncAudio();
    }

    private requestExit(): void {
        if (!this.activate() || this.resultOverlay.active || this.resultDelay > 0) return;
        this.exitOverlay.active = true;
        this.syncAudio();
    }

    private cancelExit(): void {
        if (this.leaving || this.disposed) return;
        this.exitOverlay.active = false;
        this.render();
        this.syncAudio();
    }

    private async home(): Promise<void> {
        if (this.leaving || this.adInFlight || this.disposed) return;
        this.leaving = true;
        this.serial++;
        this.syncAudio();
        try {
            await GameSceneBundle.loadScene(GameSceneName.Main);
        } catch (error) {
            this.leaving = false;
            this.syncAudio();
            console.error('[OrbitPeel] 返回主页失败', error);
        }
    }

    protected onDestroy(): void {
        this.disposed = true;
        this.serial++;
        if (this.surface?.isValid) this.surface.off(Node.EventType.TOUCH_START, this.onTap, this);
        for (const [button, action] of this.buttons) {
            if (button?.node?.isValid) button.node.off(Button.EventType.CLICK, action, this);
        }
        game.off(Game.EVENT_HIDE, this.onHide, this);
        game.off(Game.EVENT_SHOW, this.onShow, this);
        FeedAcquisitionService.removeListener(this.feedChanged);
        if (this.feed) {
            adc.cancelFeedEntryInterstitial();
            FeedAcquisitionService.completeSession();
        }
    }
}
