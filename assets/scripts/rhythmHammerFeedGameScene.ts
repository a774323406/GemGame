import {
    _decorator, AudioClip, AudioSource, Button, Component, Game, game, isValid, Label, Node,
    ResolutionPolicy, UIOpacity, view,
} from 'cc';
import AudioManager from './framework/AudioManager';
import { GameSceneBundle, GameSceneName } from './framework/GameSceneBundle';
import { adc } from './framework/Platform/ADController';
import { FeedAcquisitionService, FeedAcquisitionState } from './framework/Platform/FeedAcquisitionService';
import { SdkUtils } from './framework/Platform/sdk/SdkUtils';
import { soundName } from './gamePrefabMgr';
import { HammerContact, NAIL_SINK, NAIL_TARGET, RAIL_WIDTH, RhythmHammerRound } from './rhythmHammerRules';

const { ccclass, property } = _decorator;

@ccclass('rhythmHammerFeedGameScene')
export class RhythmHammerFeedGameScene extends Component {
    @property(Node) surface: Node = null;
    @property(Node) beach: Node = null;
    @property([Node]) planks: Node[] = [];
    @property([Node]) nailSlots: Node[] = [];
    @property(Node) hammerPivot: Node = null;
    @property(Label) score: Label = null;
    @property(Label) combo: Label = null;
    @property(UIOpacity) comboOpacity: UIOpacity = null;
    @property(AudioSource) sound: AudioSource = null;
    @property(AudioClip) hitClip: AudioClip = null;
    @property(AudioClip) emptyClip: AudioClip = null;
    @property(Button) slowButton: Button = null;
    @property(Label) slowLabel: Label = null;
    @property(Node) slowBadge: Node = null;
    @property(Button) backButton: Button = null;
    @property(Node) pauseOverlay: Node = null;
    @property(Button) pauseBack: Button = null;
    @property(Button) continueButton: Button = null;
    @property(Button) exitButton: Button = null;
    @property(Node) resultOverlay: Node = null;
    @property(Label) resultTitle: Label = null;
    @property(Label) resultDetail: Label = null;
    @property(Button) reviveButton: Button = null;
    @property(Button) replayButton: Button = null;
    @property(Button) homeButton: Button = null;
    @property successTitle = '挑战成功';
    @property failureTitle = '挑战失败';

    private round = new RhythmHammerRound();
    private nailTop = 0;
    private comboFormat = '';
    private detailFormat = '';
    private slowCaption = '';
    private comboAge = 1;
    private resultAge = 0;
    private feed = false;
    private entered = false;
    private exited = false;
    private hidden = false;
    private leaving = false;
    private disposed = false;
    private rewardPending = false;
    private generation = 0;
    private readyPending = false;
    private readyAttempts = 0;
    private skipFrame = false;
    private recoverOnTouch = true;
    private bindings: [Button, () => void][] = [];

    protected onLoad(): void {
        view.setDesignResolutionSize(750, 1624, ResolutionPolicy.FIXED_WIDTH);
        const state = FeedAcquisitionService.getState();
        this.feed = state.active;
        this.entered = !this.feed || state.entered;
        this.exited = this.feed && state.exited;
        this.nailTop = this.nailSlots[0].position.y;
        this.comboFormat = this.combo.string;
        this.detailFormat = this.resultDetail.string;
        this.slowCaption = this.slowLabel.string;
        this.bindings = [
            [this.slowButton, () => { void this.reward('slow'); }],
            [this.reviveButton, () => { void this.reward('revive'); }],
            [this.backButton, this.pause], [this.pauseBack, this.resume], [this.continueButton, this.resume],
            [this.exitButton, this.home], [this.homeButton, this.home], [this.replayButton, this.replay],
        ];
        this.drawRail();
        this.updateHud();
    }

    protected onEnable(): void {
        this.surface.on(Node.EventType.TOUCH_START, this.swing, this);
        for (const [button, action] of this.bindings) button.node.on(Button.EventType.CLICK, action, this);
        game.on(Game.EVENT_HIDE, this.onHide, this);
        game.on(Game.EVENT_SHOW, this.onShow, this);
    }

    protected start(): void {
        adc.onEnterGame(this.node);
        if (this.feed) {
            FeedAcquisitionService.addListener(this.feedChanged);
            void this.reportReady();
            this.scheduleInterstitial();
        }
        this.syncMusic();
    }

    private reportReady = async (): Promise<void> => {
        if (!this.feed || this.hidden || this.disposed || this.leaving || this.readyPending ||
            FeedAcquisitionService.getState().sceneReadyReported) return;
        this.readyPending = true;
        this.readyAttempts++;
        try {
            await FeedAcquisitionService.reportSceneReadyAfterStableRender({
                owner: this.node, requiredVisibleNodes: [this.beach, this.planks[0], ...this.hammerPivot.children],
                isReady: () => !this.disposed && !this.leaving && !this.hidden,
                stableFrameCount: 3, surfaceDelayMs: 180,
            });
        } catch (error) {
            console.warn('[RhythmHammer] 推荐流就绪上报失败', error);
        } finally {
            this.readyPending = false;
            if (!this.disposed && !this.leaving && !this.hidden && this.readyAttempts < 3 &&
                !FeedAcquisitionService.getState().sceneReadyReported) this.scheduleOnce(this.reportReady, .3);
        }
    };

    private scheduleInterstitial(): void {
        if (this.entered && !this.exited) adc.scheduleFeedEntryInterstitial(
            () => !this.disposed && !this.leaving && this.entered && !this.exited);
    }

    private feedChanged = (state: FeedAcquisitionState): void => {
        if (this.entered === state.entered && this.exited === state.exited) return;
        this.entered = state.entered;
        this.exited = state.exited;
        this.skipFrame = true;
        if (this.entered && !this.exited) {
            void this.reportReady();
            this.scheduleInterstitial();
        } else {
            this.generation++;
            this.rewardPending = false;
            this.recoverOnTouch = true;
            adc.cancelFeedEntryInterstitial();
        }
        this.updateHud();
        this.syncMusic();
    };

    private get blocked(): boolean {
        return this.hidden || this.leaving || this.disposed || this.rewardPending || SdkUtils.isRewardedVideoBusy();
    }

    private activate(): boolean {
        if (this.blocked) return false;
        if (this.feed && !this.entered) FeedAcquisitionService.activateFromFirstTouch();
        if (!this.entered || this.exited) return false;
        if (this.recoverOnTouch) {
            this.recoverOnTouch = false;
            this.syncMusic(true);
        }
        return true;
    }

    private swing(): void {
        if (this.pauseOverlay.active || this.resultOverlay.active || !this.activate()) return;
        this.round.swing();
    }

    protected update(dt: number): void {
        if (this.blocked || this.pauseOverlay.active || this.resultOverlay.active) return;
        if ((!this.entered || this.exited) && this.round.phase !== 'ready') return;
        if (this.skipFrame) { this.skipFrame = false; return; }
        const step = Math.min(.12, dt);
        const contact = this.round.tick(step);
        if (contact) this.onContact(contact);
        this.comboAge += step;
        this.drawRail();
        this.updateHud();
        if (this.round.finished) {
            this.resultAge += step;
            if (this.resultAge >= .42) this.showResult();
        }
    }

    private onContact(contact: HammerContact): void {
        const hit = contact === 'hit';
        if (AudioManager.canPlaySound()) this.sound.playOneShot(hit ? this.hitClip : this.emptyClip, hit ? .88 : .62);
        if (hit) {
            SdkUtils.vibrateShort();
            this.combo.string = this.comboFormat.replace('{n}', String(this.round.combo));
            this.comboAge = 0;
        }
    }

    private drawRail(): void {
        const r = this.round;
        this.planks[0].setPosition(r.scroll, 0, 0);
        this.planks[1].setPosition(r.scroll - RAIL_WIDTH, 0, 0);
        let slot = 0;
        for (const nail of r.nails) {
            if (nail.x < -RAIL_WIDTH / 2 - 40 || nail.x > RAIL_WIDTH / 2 + 40) continue;
            const node = this.nailSlots[slot++];
            node.active = true;
            node.setPosition(nail.x, this.nailTop - NAIL_SINK * nail.sink, 0);
        }
        for (; slot < this.nailSlots.length; slot++) this.nailSlots[slot].active = false;
        this.hammerPivot.angle = r.hammerAngle;
        const showCombo = this.comboAge < .57 && r.combo > 0;
        this.combo.node.active = showCombo;
        if (showCombo) {
            const scale = 1 + .17 * Math.max(0, 1 - this.comboAge / .16);
            this.combo.node.setScale(scale, scale, 1);
            this.comboOpacity.opacity = Math.round(255 * Math.min(1, (.57 - this.comboAge) / .15));
        }
    }

    private updateHud(): void {
        const r = this.round;
        const score = r.hits + '/' + NAIL_TARGET;
        if (this.score.string !== score) this.score.string = score;
        const slowText = r.slowRemaining > 0 ? Math.ceil(r.slowRemaining) + '秒' : this.slowCaption;
        if (this.slowLabel.string !== slowText) this.slowLabel.string = slowText;
        this.slowBadge.active = r.slowRemaining === 0;
        this.slowButton.interactable = !this.blocked && r.canSlow && !this.pauseOverlay.active;
        this.reviveButton.interactable = !this.blocked && r.phase === 'lost';
    }

    private showResult(): void {
        const won = this.round.phase === 'won';
        this.resultTitle.string = won ? this.successTitle : this.failureTitle;
        this.resultDetail.string = this.detailFormat.replace('{hits}', String(this.round.hits))
            .replace('{target}', String(NAIL_TARGET)).replace('{combo}', String(this.round.bestCombo));
        this.reviveButton.node.active = !won;
        this.resultOverlay.active = true;
        void AudioManager.playEffect(won ? soundName.up : soundName.fail);
        adc.onLevelResult(1, won ? 'pass' : 'fail');
    }

    private replay(): void {
        if (!this.resultOverlay.active || !this.activate()) return;
        this.generation++;
        this.round = new RhythmHammerRound();
        this.resumeRound();
    }

    private resumeRound(): void {
        this.resultOverlay.active = false;
        this.resultAge = 0;
        this.comboAge = 1;
        this.skipFrame = true;
        this.drawRail();
        this.updateHud();
    }

    private async reward(kind: 'slow' | 'revive'): Promise<void> {
        const revive = kind === 'revive';
        if (this.pauseOverlay.active || this.resultOverlay.active !== revive ||
            !(revive ? this.round.phase === 'lost' : this.round.canSlow) ||
            SdkUtils.isFullscreenAdBusy() || !this.activate()) return;
        const version = this.generation;
        this.rewardPending = true;
        this.updateHud();
        this.syncMusic();
        let granted = false;
        try {
            granted = await SdkUtils.showRewardedVideo();
        } catch (error) {
            console.warn('[RhythmHammer] 激励视频未完成', error);
        }
        if (this.disposed || this.leaving || version !== this.generation) return;
        this.rewardPending = false;
        this.skipFrame = true;
        if (granted && revive) {
            this.round.revive();
            this.resumeRound();
        } else if (granted) this.round.slow();
        this.updateHud();
        this.syncMusic();
    }

    private pause(): void {
        if (this.round.finished || !this.activate()) return;
        this.pauseOverlay.active = true;
        this.syncMusic();
    }

    private resume(): void {
        if (!this.pauseOverlay.active || this.blocked) return;
        this.pauseOverlay.active = false;
        this.skipFrame = true;
        this.syncMusic();
    }

    private async home(): Promise<void> {
        if (this.blocked || GameSceneBundle.isLoadingScene) return;
        this.leaving = true;
        this.generation++;
        try {
            await GameSceneBundle.loadScene(GameSceneName.Main);
        } catch (error) {
            console.error('[RhythmHammer] 返回大厅失败', error);
            this.leaving = false;
            this.updateHud();
            this.syncMusic();
        }
    }

    private syncMusic(recover = false): void {
        if (this.hidden) { AudioManager.stopMusic(); return; }
        if (this.rewardPending || this.pauseOverlay.active || SdkUtils.isRewardedVideoBusy()) {
            AudioManager.pauseBgmForVideo(); return;
        }
        AudioManager.setSoundEvent();
        if (recover) AudioManager.restartMusic(soundName.getUserBgm);
        else AudioManager.playMusic(soundName.getUserBgm);
    }

    private onHide(): void { this.hidden = true; this.recoverOnTouch = true; this.syncMusic(); }
    private onShow(): void {
        this.hidden = false;
        this.skipFrame = true;
        this.readyAttempts = 0;
        void this.reportReady();
        this.syncMusic(true);
    }

    protected onDisable(): void {
        if (isValid(this.surface, true)) this.surface.off(Node.EventType.TOUCH_START, this.swing, this);
        for (const [button, action] of this.bindings) {
            if (isValid(button?.node, true)) button.node.off(Button.EventType.CLICK, action, this);
        }
        game.off(Game.EVENT_HIDE, this.onHide, this);
        game.off(Game.EVENT_SHOW, this.onShow, this);
    }

    protected onDestroy(): void {
        this.disposed = true;
        this.generation++;
        if (this.feed) {
            FeedAcquisitionService.removeListener(this.feedChanged);
            adc.cancelFeedEntryInterstitial();
            FeedAcquisitionService.completeSession();
        }
    }
}
