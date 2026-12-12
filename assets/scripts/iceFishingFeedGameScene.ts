import {
    _decorator, AudioClip, AudioSource, Button, Color, Component, Game, game,
    Graphics, Label, Node, ResolutionPolicy, UITransform, view,
} from 'cc';
import AudioManager from './framework/AudioManager';
import { GameSceneBundle, GameSceneName } from './framework/GameSceneBundle';
import { adc } from './framework/Platform/ADController';
import { FeedAcquisitionService, FeedAcquisitionState } from './framework/Platform/FeedAcquisitionService';
import { SdkUtils } from './framework/Platform/sdk/SdkUtils';
import { soundName } from './gamePrefabMgr';
import { ICE_CASTS_PER_STAGE, ICE_FISH_PER_STAGE, IceFishingEvent, IceFishingRound } from './iceFishingRules';

const { ccclass, property } = _decorator;
const SHAFT_OUTLINE = new Color(9, 32, 68);
const SHAFT_STEEL = new Color(128, 157, 187);
const SHAFT_GLINT = new Color(150, 178, 204);
const SHAFT_WIDTH = 12;
const RESTING_TIP_DEPTH = 52;
const SPLASH_SECONDS = .44;
const MESSAGE_SECONDS = .88;
type Ripple = { depth: number; age: number; surface: boolean; strength: number };

@ccclass('iceFishingFeedGameScene')
export class iceFishingFeedGameScene extends Component {
    @property(Node) surface: Node = null;
    @property(Node) field: Node = null;
    @property([Node]) fishNodes: Node[] = [];
    @property(Node) fork: Node = null;
    @property(Graphics) line: Graphics = null;
    @property(Graphics) effects: Graphics = null;
    @property(Label) catchLabel: Label = null;
    @property(Node) hint: Node = null;
    @property(Node) hud: Node = null;
    @property(Label) stageLabel: Label = null;
    @property(Label) fishLabel: Label = null;
    @property([Node]) castIcons: Node[] = [];
    @property(Label) scoreLabel: Label = null;
    @property(Button) slowButton: Button = null;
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

    round = new IceFishingRound();
    private feed = false;
    private entered = true;
    private exited = false;
    private hidden = false;
    private leaving = false;
    private disposed = false;
    private started = false;
    private adPending = false;
    private adScheduled = false;
    private reportingReady = false;
    private generation = 0;
    private recoverAudioOnTouch = true;
    private resumed = false;
    private bindings: [Button, () => void][] = [];
    private fishScales: { x: number; y: number; z: number }[] = [];
    private toolLength = 0;
    private drawnTipY = NaN;
    private waterY = 0;
    private restingTipY = 0;
    private diveDistance = 720;
    private forkHeight = 115;
    private slowCaption: Label = null;
    private slowBadge: Node = null;
    private ripples: Ripple[] = [];
    private rippleColor = new Color(213, 250, 248, 255);
    private messageAge = MESSAGE_SECONDS;
    private messageDepth = 0;
    private resultDelay = 0;

    protected onLoad(): void {
        view.setDesignResolutionSize(750, 1624, ResolutionPolicy.FIXED_WIDTH);
        FeedAcquisitionService.init();
        const state = FeedAcquisitionService.getState();
        this.feed = state.active;
        this.entered = !this.feed || state.entered;
        this.exited = this.feed && state.exited;
        this.fishScales = this.fishNodes.map(node => ({
            x: Math.abs(node.scale.x), y: node.scale.y, z: node.scale.z,
        }));
        this.forkHeight = this.fork.getComponent(UITransform).height * Math.abs(this.fork.scale.y);
        this.slowCaption = this.slowButton.node.getChildByName('Label')?.getComponent(Label);
        this.slowBadge = this.slowButton.node.getChildByName('SlowdownAdBadge');
        this.bindings = [
            [this.slowButton, this.slowDown], [this.backButton, this.pause],
            [this.continueButton, this.resume], [this.exitButton, this.home],
            [this.nextButton, this.next], [this.reviveButton, this.revive],
            [this.replayButton, this.replay], [this.homeButton, this.home],
        ];
        this.surface.on(Node.EventType.TOUCH_START, this.tap, this);
        for (const [button, action] of this.bindings) button.node.on(Button.EventType.CLICK, action, this);
        view.on('canvas-resize', this.fitLake, this);
        game.on(Game.EVENT_HIDE, this.onHide, this);
        game.on(Game.EVENT_SHOW, this.onShow, this);
        this.fitLake();
        this.openLake();
        if (this.feed) FeedAcquisitionService.addListener(this.onFeedState);
    }

    protected start(): void {
        this.started = true;
        adc.onEnterGame(this.node);
        if (this.feed) {
            void this.reportReady();
            this.scheduleInterstitial();
        }
        this.syncAudio();
    }

    private async reportReady(): Promise<void> {
        if (!this.started || !this.feed || this.hidden || this.exited || this.reportingReady ||
            FeedAcquisitionService.getState().sceneReadyReported) return;
        this.reportingReady = true;
        const visible = [this.surface, this.field.parent.getChildByName('Lake') || this.field, this.fork];
        const fish = this.fishNodes.find(node => node.activeInHierarchy);
        if (fish) visible.push(fish);
        try {
            await FeedAcquisitionService.reportSceneReadyAfterStableRender({
                owner: this.node, requiredVisibleNodes: visible, stableFrameCount: 3, surfaceDelayMs: 180,
                isReady: () => !this.disposed && !this.leaving && !this.hidden && !this.exited,
            });
        } catch (error) {
            console.warn('[IceFishing] 推荐流就绪上报失败', error);
        } finally {
            this.reportingReady = false;
        }
    }

    private fitLake(): void {
        const height = view.getVisibleSize().height;
        this.toolLength = height * .52;
        this.drawnTipY = NaN;
        this.waterY = height * .10;
        this.restingTipY = this.waterY - RESTING_TIP_DEPTH;
        const bottomY = -height / 2 + Math.min(190, height * .2);
        this.diveDistance = Math.max(1, this.restingTipY - bottomY);
        this.drawField();
    }

    private yAtDepth(depth: number): number {
        return this.restingTipY - depth * this.diveDistance;
    }

    private onFeedState = (state: FeedAcquisitionState): void => {
        if (this.disposed || (this.entered === state.entered && this.exited === state.exited)) return;
        this.entered = state.entered;
        this.exited = state.exited;
        this.recoverAudioOnTouch = true;
        this.resumed = true;
        if (this.entered && !this.exited) {
            void this.reportReady();
            this.scheduleInterstitial();
        } else {
            this.generation++;
            this.adPending = false;
            this.sfx.stop();
            if (this.adScheduled) adc.cancelFeedEntryInterstitial();
            this.adScheduled = false;
        }
        this.refreshHud();
        if (this.started) this.syncAudio(this.entered);
    };

    private scheduleInterstitial(): void {
        if (!this.started || !this.feed || !this.entered || this.exited || this.adScheduled) return;
        this.adScheduled = true;
        adc.scheduleFeedEntryInterstitial(() => !this.disposed && !this.leaving && this.entered && !this.exited);
    }

    private get paused(): boolean {
        return this.hidden || this.leaving || this.disposed || this.exitOverlay.active ||
            this.adPending || SdkUtils.isRewardedVideoBusy();
    }

    private activate(): boolean {
        if (!this.started || this.exited || this.paused) return false;
        if (this.feed && !this.entered) FeedAcquisitionService.activateFromFirstTouch();
        if (!this.entered || this.exited) return false;
        if (this.recoverAudioOnTouch) {
            this.recoverAudioOnTouch = false;
            this.syncAudio(true);
        }
        return true;
    }

    private tap(): void {
        if (this.resultOverlay.active || !this.activate() || !this.round.cast(this.diveDistance)) return;
        this.messageAge = MESSAGE_SECONDS;
        this.ripple(0, true, 1);
        this.playClip(0, .66);
        this.refreshHud();
        this.drawField();
    }

    protected update(dt: number): void {
        if (!this.started || this.paused || !Number.isFinite(dt) || dt <= 0) return;
        // A host may deliver the entire background gap as the first foreground frame.
        if (this.resumed) {
            this.resumed = false;
            if (dt > .25) return;
        }
        if (this.resultOverlay.active) return;
        if (!this.entered || this.exited) {
            // Idle shoals keep swimming in the card. A cast already in flight
            // resumes from its actual contact time when the player returns.
            if (this.round.phase === 'ready') {
                this.round.advance(dt);
                this.ageFeedback(dt);
            }
            this.drawField();
            return;
        }
        this.ageFeedback(dt);
        if (this.resultDelay > 0) {
            this.resultDelay = Math.max(0, this.resultDelay - dt);
            if (this.resultDelay === 0) this.showResult();
        } else {
            const previousPhase = this.round.phase;
            const events = this.round.advance(dt);
            for (const event of events) this.onFishingEvent(event);
            if (events.length || previousPhase !== this.round.phase) this.refreshHud();
        }
        this.drawField();
    }

    private onFishingEvent(event: IceFishingEvent): void {
        if (event.kind === 'hook') {
            SdkUtils.vibrateShort();
            this.ripple(event.depth, false, 1);
            this.message(event.count > 1 ? `连串 ×${event.count}` : '上鱼！', event.depth);
            this.playClip(1, .52);
            return;
        }
        this.ripple(0, true, event.count > 1 ? 1.35 : 1);
        if (event.count) {
            const text = event.count > 1 ? `一叉${event.count}条！ +${event.points}` : `收获 +${event.points}`;
            this.message(text, 0);
            this.playClip(2, .72);
            SdkUtils.vibrateShort();
        } else {
            this.message('空叉了', 0);
        }
        if (this.round.phase === 'success' || this.round.phase === 'failure') this.resultDelay = .63;
    }

    private drawField(): void {
        const r = this.round;
        const tipY = this.yAtDepth(r.forkDepth);
        for (let i = 0; i < r.fish.length; i++) {
            const fish = r.fish[i];
            const node = this.fishNodes[i];
            node.active = fish.state !== 'landed';
            if (!node.active) continue;
            const base = this.fishScales[i];
            node.setScale(base.x * fish.direction, base.y, base.z);
            let x = fish.x;
            let y = this.yAtDepth(fish.depth);
            let angle: number;
            if (fish.state === 'hooked') {
                const side = fish.slot % 2 === 0 ? -1 : 1;
                const travel = this.restingTipY - tipY;
                const spread = Math.min(1, travel / 85);
                const rackX = side * 34 * spread;
                // The tip rests below the surface. Gather the fish at the
                // waterline in the last stretch of the return.
                const surfaceLift = (1 - spread) * RESTING_TIP_DEPTH;
                const row = 14 + 33 * Math.floor(fish.slot / 2) + (side > 0 ? 10 : 0);
                const rackY = tipY + surfaceLift + Math.min(travel * .66, row);
                const blend = 1 - Math.pow(1 - Math.min(1, (r.castAge - fish.hookedAt) / .11), 2);
                x += (rackX - x) * blend;
                y += (rackY - y) * blend;
                angle = side * (11 + 4 * Math.sin(r.castAge * 15 + i)) * blend;
            } else {
                angle = 3.2 * Math.sin(r.swimClock * 4.6 + i);
            }
            node.setPosition(x, y, 0);
            node.angle = angle;
        }
        this.fork.setPosition(0, tipY, 0);
        this.drawShaft(tipY);
        this.drawRipples();
        this.catchLabel.node.active = this.messageAge < MESSAGE_SECONDS && !this.resultOverlay.active && !this.exitOverlay.active;
        if (this.catchLabel.node.active) {
            const p = this.messageAge / MESSAGE_SECONDS;
            const y = this.messageDepth === 0 ? this.waterY : this.yAtDepth(this.messageDepth);
            this.catchLabel.node.setPosition(0, y + 54 + 26 * p, 0);
            const scale = 1 + .12 * Math.sin(Math.min(1, p * 5) * Math.PI);
            this.catchLabel.node.setScale(scale, scale, 1);
        }
    }

    private drawShaft(tipY: number): void {
        if (tipY === this.drawnTipY) return;
        this.drawnTipY = tipY;
        const topY = tipY + this.toolLength - SHAFT_WIDTH / 2;
        const jointY = tipY + this.forkHeight * .92;
        const g = this.line;
        g.clear();
        g.lineCap = Graphics.LineCap.ROUND;
        g.strokeColor = SHAFT_OUTLINE;
        g.lineWidth = SHAFT_WIDTH;
        g.moveTo(0, topY);
        g.lineTo(0, jointY);
        g.stroke();
        g.strokeColor = SHAFT_STEEL;
        g.lineWidth = SHAFT_WIDTH - 4;
        g.moveTo(0, topY);
        g.lineTo(0, jointY);
        g.stroke();
        g.strokeColor = SHAFT_GLINT;
        g.lineWidth = 2;
        g.moveTo(-2, topY);
        g.lineTo(-2, jointY);
        g.stroke();
    }

    private ripple(depth: number, surface: boolean, strength: number): void {
        this.ripples.push({ depth, age: 0, surface, strength });
    }

    private drawRipples(): void {
        const g = this.effects;
        g.clear();
        for (const ripple of this.ripples) {
            const y = ripple.surface ? this.waterY : this.yAtDepth(ripple.depth);
            const p = ripple.age / SPLASH_SECONDS;
            this.rippleColor.a = Math.round(230 * (1 - p));
            g.strokeColor = this.rippleColor;
            g.fillColor = this.rippleColor;
            g.lineWidth = 2.8 - 1.4 * p;
            if (ripple.surface) {
                const radius = (12 + 31 * p) * ripple.strength;
                g.ellipse(0, y, radius, radius * .22);
                g.stroke();
                for (const side of [-1, 1]) {
                    g.circle(side * (8 + 19 * p), y + 3 + 54 * p * (1 - p), 2.5 * (1 - p) + .4);
                    g.fill();
                }
            } else {
                for (let i = 0; i < 4; i++) {
                    const x = (i % 2 ? 1 : -1) * (10 + 5 * i + 12 * p);
                    g.circle(x, y + i * 2 + 24 * p, (3.7 - i * .5) * (1 - p) + .5);
                }
                g.stroke();
            }
        }
    }

    private ageFeedback(dt: number): void {
        this.messageAge = Math.min(MESSAGE_SECONDS, this.messageAge + dt);
        for (let i = this.ripples.length - 1; i >= 0; i--) {
            this.ripples[i].age += dt;
            if (this.ripples[i].age >= SPLASH_SECONDS) this.ripples.splice(i, 1);
        }
    }

    private message(text: string, depth: number): void {
        this.catchLabel.string = text;
        this.messageDepth = depth;
        this.messageAge = 0;
    }

    private refreshHud(): void {
        const r = this.round;
        this.stageLabel.string = `第${r.stage}关`;
        this.fishLabel.string = `×${ICE_FISH_PER_STAGE - r.landed - r.hooked}`;
        this.castIcons.forEach((node, index) => { node.active = index < r.casts; });
        this.scoreLabel.string = String(r.score);
        this.hint.active = r.phase === 'ready' && r.casts === ICE_CASTS_PER_STAGE && r.landed === 0;
        this.slowButton.interactable = r.canSlow && !this.exited && !this.paused;
        if (this.slowCaption) this.slowCaption.string = r.slowed ? '减速中' : '减速';
        if (this.slowBadge) this.slowBadge.active = !r.slowed;
        this.reviveButton.interactable = r.canRevive && !this.exited && !this.paused;
    }

    private openLake(): void {
        this.resultOverlay.active = false;
        this.exitOverlay.active = false;
        this.hud.active = true;
        this.messageAge = MESSAGE_SECONDS;
        this.resultDelay = 0;
        this.ripples.length = 0;
        this.refreshHud();
        this.drawField();
    }

    private showResult(): void {
        const r = this.round;
        const won = r.phase === 'success';
        this.resultTitle.string = won ? '挑战成功' : '挑战失败';
        const summary = won ? (r.stage === 2 ? '两关鱼群全部收齐！' : '这一湖的鱼收齐了！') : `还差 ${ICE_FISH_PER_STAGE - r.landed} 条鱼`;
        this.resultDetail.string = `第 ${r.stage} 关 · ${summary}\n收获 ${r.landed}/${ICE_FISH_PER_STAGE} 条　总分 ${r.score}`;
        this.nextButton.node.active = won && r.stage === 1;
        this.reviveButton.node.active = r.canRevive;
        this.replayButton.node.active = true;
        this.homeButton.node.active = true;
        this.hud.active = false;
        this.catchLabel.node.active = false;
        this.resultOverlay.active = true;
        AudioManager.playEffect(won ? soundName.up : soundName.fail);
        adc.onLevelResult(r.stage, won ? 'pass' : 'fail');
    }

    private next(): void {
        if (!this.resultOverlay.active || !this.activate() || !this.round.nextStage()) return;
        this.generation++;
        this.openLake();
    }

    private replay(): void {
        if (!this.resultOverlay.active || !this.activate()) return;
        this.generation++;
        this.round = new IceFishingRound();
        this.openLake();
    }

    private slowDown(): void { void this.reward('slow'); }
    private revive(): void { void this.reward('revive'); }

    private async reward(kind: 'slow' | 'revive'): Promise<void> {
        const r = this.round;
        const eligible = kind === 'slow' ? r.canSlow && !this.resultOverlay.active : r.canRevive && this.resultOverlay.active;
        if (!eligible || !this.activate() || SdkUtils.isFullscreenAdBusy()) return;
        const generation = this.generation;
        this.adPending = true;
        this.syncAudio();
        this.refreshHud();
        let granted = false;
        try {
            granted = await SdkUtils.showRewardedVideo();
        } catch (error) {
            console.warn('[IceFishing] 激励视频播放失败', error);
        }
        if (this.disposed || this.leaving || !this.node?.isValid) return;
        if (generation !== this.generation) {
            // The SDK can finish after feedExit and a new feedEnter. Refresh
            // the current controls when its busy flag clears, without granting.
            this.refreshHud();
            this.syncAudio();
            return;
        }
        this.adPending = false;
        this.resumed = true;
        if (granted && kind === 'revive' && r.revive()) {
            this.openLake();
            this.message('再出两叉！', 0);
        } else if (granted && kind === 'slow' && r.slowDown()) {
            this.message('鱼群已减速', 0);
        }
        this.refreshHud();
        this.drawField();
        this.syncAudio(true);
    }

    private pause(): void {
        if (this.resultOverlay.active || !this.activate()) return;
        this.exitOverlay.active = true;
        this.catchLabel.node.active = false;
        this.syncAudio();
    }

    private resume(): void {
        if (!this.exitOverlay.active || this.leaving || this.disposed || this.adPending || this.hidden || this.exited) return;
        this.exitOverlay.active = false;
        this.resumed = true;
        this.refreshHud();
        this.drawField();
        this.syncAudio(true);
    }

    private async home(): Promise<void> {
        if (this.leaving || this.disposed || this.adPending || this.hidden || this.exited) return;
        this.leaving = true;
        this.generation++;
        this.syncAudio();
        try {
            await GameSceneBundle.loadScene(GameSceneName.Main);
        } catch (error) {
            this.leaving = false;
            this.syncAudio();
            console.warn('[IceFishing] 返回大厅失败', error);
        }
    }

    private playClip(index: number, volume: number): void {
        const clip = this.clips[index];
        if (!clip || this.paused || !AudioManager.canPlaySound()) return;
        this.sfx.stop();
        this.sfx.clip = clip;
        this.sfx.volume = volume;
        this.sfx.play();
    }

    private syncAudio(recover = false): void {
        if (this.paused || this.exited) {
            this.sfx.stop();
            AudioManager.pauseBgmForVideo();
            return;
        }
        AudioManager.setSoundEvent();
        if (recover) AudioManager.restartMusic(soundName.getUserBgm);
        else AudioManager.playMusic(soundName.getUserBgm);
    }

    private onHide(): void {
        this.hidden = true;
        this.recoverAudioOnTouch = true;
        this.syncAudio();
    }

    private onShow(): void {
        this.hidden = false;
        this.resumed = true;
        void this.reportReady();
        this.refreshHud();
        this.syncAudio(true);
    }

    protected onDestroy(): void {
        this.disposed = true;
        this.generation++;
        if (this.sfx?.isValid) this.sfx.stop();
        if (this.surface?.isValid) this.surface.off(Node.EventType.TOUCH_START, this.tap, this);
        for (const [button, action] of this.bindings) {
            if (button?.node?.isValid) button.node.off(Button.EventType.CLICK, action, this);
        }
        view.off('canvas-resize', this.fitLake, this);
        game.off(Game.EVENT_HIDE, this.onHide, this);
        game.off(Game.EVENT_SHOW, this.onShow, this);
        if (this.feed) {
            FeedAcquisitionService.removeListener(this.onFeedState);
            adc.cancelFeedEntryInterstitial();
            FeedAcquisitionService.completeSession();
        }
    }
}
