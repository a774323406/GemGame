import {
    _decorator, AudioClip, AudioSource, Button, Component, Game, game, Graphics, isValid, Label,
    Node, ResolutionPolicy, UITransform, view,
} from 'cc';
import AudioManager from './framework/AudioManager';
import { GameSceneBundle, GameSceneName } from './framework/GameSceneBundle';
import { adc } from './framework/Platform/ADController';
import { FeedAcquisitionService, FeedAcquisitionState } from './framework/Platform/FeedAcquisitionService';
import { SdkUtils } from './framework/Platform/sdk/SdkUtils';
import { soundName } from './gamePrefabMgr';
import {
    AIM_LIMIT, CAN_GOAL, CAN_HEIGHT, CAN_RADIUS, CAN_SHOTS, CanEvent, FlyingCanRound, HALF_CAN,
    PIXELS_PER_METER, SHOT_TIME,
} from './flyingCanRules';

const { ccclass, property } = _decorator;
const STAND_X = 150;
const GUN_X = -296;

@ccclass('flyingCanFeedGameScene')
export class FlyingCanFeedGameScene extends Component {
    @property(Node) surface: Node = null;
    @property(Node) scenery: Node = null;
    @property([Node]) skies: Node[] = [];
    @property([Node]) floors: Node[] = [];
    @property(Node) finish: Node = null;
    @property(Node) action: Node = null;
    @property([Node]) stands: Node[] = [];
    @property(Node) gun: Node = null;
    @property(Node) flash: Node = null;
    @property(Node) bullet: Node = null;
    @property(Node) streaks: Node = null;
    @property([Node]) cans: Node[] = [];
    @property(Graphics) impact: Graphics = null;
    @property([Node]) expressions: Node[] = [];
    @property(Node) header: Node = null;
    @property(Label) stageLabel: Label = null;
    @property(Label) shotsLabel: Label = null;
    @property(Label) distanceLabel: Label = null;
    @property(AudioSource) sound: AudioSource = null;
    @property([AudioClip]) clips: AudioClip[] = [];
    @property(Button) supplyButton: Button = null;
    @property(Button) backButton: Button = null;
    @property(Node) pauseOverlay: Node = null;
    @property(Button) pauseBack: Button = null;
    @property(Button) continueButton: Button = null;
    @property(Button) exitButton: Button = null;
    @property(Node) resultOverlay: Node = null;
    @property(Label) resultTitle: Label = null;
    @property(Label) resultDetail: Label = null;
    @property(Button) nextButton: Button = null;
    @property(Label) nextLabel: Label = null;
    @property(Button) reviveButton: Button = null;
    @property(Button) replayButton: Button = null;
    @property(Button) homeButton: Button = null;
    @property successTitle = '挑战成功';
    @property failureTitle = '挑战失败';
    @property finalCaption = '再玩一轮';

    private round = new FlyingCanRound();
    private stageFormat = '';
    private shotsFormat = '';
    private detailFormat = '';
    private nextCaption = '';
    private aimCenter = CAN_HEIGHT;
    private skyPeriod = 0;
    private floorPeriod = 0;
    private bindings: [Button, () => void][] = [];
    private feed = false;
    private entered = false;
    private exited = false;
    private preview = false;
    private hidden = false;
    private disposed = false;
    private leaving = false;
    private readyPending = false;
    private readyAttempts = 0;
    private rewardPending = false;
    private generation = 0;
    private recoverOnTouch = true;
    private skipFrame = false;

    protected onLoad(): void {
        view.setDesignResolutionSize(750, 1624, ResolutionPolicy.FIXED_WIDTH);
        const state = FeedAcquisitionService.getState();
        this.feed = state.active;
        this.entered = !state.active || state.entered;
        this.exited = state.active && state.exited;
        this.preview = !this.entered && !this.exited;
        this.stageFormat = this.stageLabel.string;
        this.shotsFormat = this.shotsLabel.string;
        this.detailFormat = this.resultDetail.string;
        this.nextCaption = this.nextLabel.string;
        this.bindings = [
            [this.backButton, this.pause], [this.pauseBack, this.resume], [this.continueButton, this.resume],
            [this.exitButton, this.home], [this.homeButton, this.home],
            [this.supplyButton, () => { void this.reward(false); }],
            [this.reviveButton, () => { void this.reward(true); }],
            [this.nextButton, this.advance], [this.replayButton, this.replay],
        ];
        this.openStage(1);
    }

    protected onEnable(): void {
        this.surface.on(Node.EventType.TOUCH_START, this.shoot, this);
        for (const [button, action] of this.bindings) button.node.on(Button.EventType.CLICK, action, this);
        view.on('canvas-resize', this.fitField, this);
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

    private openStage(stage: number): void {
        this.generation++;
        this.round = new FlyingCanRound(stage);
        this.resultOverlay.active = false;
        this.pauseOverlay.active = false;
        const index = stage - 1;
        for (const group of [this.skies, this.floors, this.stands, this.cans]) {
            group.forEach((node, i) => { node.active = i === index; });
        }
        this.skyPeriod = this.skies[index].getComponent(UITransform).width * 2;
        this.floorPeriod = this.floors[index].getComponent(UITransform).width * 2;
        this.stageLabel.string = this.stageFormat.replace(/\d+/, String(stage));
        this.nextLabel.string = stage === this.cans.length ? this.finalCaption : this.nextCaption;
        this.fitField();
        this.refreshControls();
    }

    private fitField(): void {
        const screen = view.getVisibleSize();
        if (screen.height <= 0 || screen.width <= 0) return;
        const sx = screen.width / 592;
        const sy = screen.height / 1280;
        // Keep the goal plaque clear of the distance readout on shorter screens.
        const headerScale = Math.min(1, sy / sx);
        this.header.setScale(headerScale, headerScale, 1);
        this.scenery.setScale(sx, sy, 1);
        this.action.setScale(sx, sx, 1);
        this.action.setPosition(0, -363 * sy, 0);
        // Move the top of the stand with the can, keeping both the can and gun
        // at their natural aspect ratio even on a shorter screen.
        this.aimCenter = CAN_HEIGHT * sy / sx;
        const standScale = (this.aimCenter - HALF_CAN + 50) / (CAN_HEIGHT - HALF_CAN + 50);
        this.stands[this.round.stage - 1].setScale(1, standScale, 1);
        this.draw();
    }

    private shoot(): void {
        if (this.pauseOverlay.active || this.resultOverlay.active) return;
        const enteringDemo = this.preview && this.round.phase !== 'aim';
        if (!this.activate() || enteringDemo || !this.round.fire()) return;
        this.playSound(0);
        this.refreshControls();
        this.draw();
    }

    protected update(dt: number): void {
        if (this.blocked || this.exited || this.pauseOverlay.active || this.resultOverlay.active) return;
        if (this.skipFrame) { this.skipFrame = false; return; }
        const r = this.round;
        const previous = r.phase;
        const event = r.tick(Math.min(.1, dt));
        if (this.preview) {
            // The card demonstrates the flight without spending any of the player's shots.
            if (r.finished || r.phase === 'rewind') {
                this.openStage(1);
                return;
            }
            if (r.phase === 'aim' && r.aim >= 18) r.fire();
        } else if (event) {
            this.feedback(event);
        }
        if (previous === 'aim' && r.phase === 'aim') {
            this.gun.setPosition(GUN_X, this.aimCenter + r.aim, 0);
            return;
        }
        this.draw();
        if (previous !== r.phase) this.refreshControls();
        if (r.finished) this.showResult();
    }

    private draw(): void {
        const r = this.round;
        const index = r.stage - 1;
        const distance = r.distance;
        const track = 1 - r.returning;
        const travel = distance * PIXELS_PER_METER;
        const follow = STAND_X * distance * distance / (distance * distance + 44 * 44);
        const camera = (travel + follow) * track;
        const sky = this.skies[index];
        const floor = this.floors[index];
        sky.setPosition(-(distance * track * 1.5 % this.skyPeriod), sky.position.y, 0);
        floor.setPosition(-(camera % this.floorPeriod), floor.position.y, 0);
        const finishX = STAND_X + CAN_GOAL * PIXELS_PER_METER - camera;
        this.finish.active = Math.abs(finishX) < 345;
        if (this.finish.active) this.finish.setPosition(finishX, this.finish.position.y, 0);
        const stand = this.stands[index];
        stand.setPosition(STAND_X - camera, stand.position.y, 0);
        const resetting = r.returning > .5;
        const can = this.cans[index];
        const lift = Math.max(0, (r.height - CAN_RADIUS) / (CAN_HEIGHT - CAN_RADIUS));
        const height = r.height + (this.aimCenter - CAN_HEIGHT) * lift;
        can.setPosition(STAND_X + (resetting ? 0 : travel) - camera, resetting ? this.aimCenter : height, 0);
        can.angle = resetting ? 0 : r.angle;
        this.drawShot(camera, resetting);
        this.drawFlight();
        const text = distance.toFixed(1) + 'm';
        if (this.distanceLabel.string !== text) this.distanceLabel.string = text;
    }

    private drawShot(camera: number, resetting: boolean): void {
        const r = this.round;
        const inShot = r.phase === 'shot';
        const muzzle = this.aimCenter + (resetting ? -AIM_LIMIT : r.aim);
        const kick = inShot ? Math.sin(Math.PI * Math.min(1, r.age / .15)) : 0;
        this.gun.setPosition(GUN_X - camera - 13 * kick, muzzle, 0);
        this.gun.angle = 5 * kick;
        this.flash.active = inShot && r.age < .085;
        if (this.flash.active) this.flash.setPosition(-85, muzzle, 0);
        this.bullet.active = inShot && r.age < .29;
        if (this.bullet.active) this.bullet.setPosition(-78 + 161 * r.age / SHOT_TIME, muzzle, 0);
        const ring = this.impact.node;
        ring.active = r.phase === 'flight' && r.age < .19;
        if (ring.active) {
            ring.setPosition(107 - camera * .38, muzzle, 0);
            this.impact.clear();
            this.impact.circle(0, 0, 10 + 162 * r.age);
            this.impact.stroke();
        }
    }

    private drawFlight(): void {
        const r = this.round;
        this.streaks.active = r.phase === 'flight' && r.speed > 95;
        if (this.streaks.active) {
            const lines = this.streaks.children;
            for (let i = 0; i < lines.length; i++) {
                const x = 410 - (r.distance * (7 + i * .43) + i * 193) % 820;
                lines[i].setPosition(x, lines[i].position.y, 0);
            }
        }
        const selected = r.overGoal ? 1 : 0;
        this.expressions[0].active = r.showReaction && selected === 0;
        this.expressions[1].active = r.showReaction && selected === 1;
        if (r.showReaction) {
            const pop = r.finished ? 1 : 1 + .12 * Math.sin(Math.PI * Math.min(1, r.age / .18));
            this.expressions[selected].setScale(pop, pop, 1);
        }
    }

    private feedback(event: CanEvent): void {
        if (event === 'hit') SdkUtils.vibrateShort();
        else if (event === 'bounce') this.playSound(1, Math.min(.95, .35 + this.round.speed / 190));
        else this.playSound(event === 'happy' ? 3 : 2);
    }

    private playSound(index: number, volume = 1): void {
        if (AudioManager.canPlaySound() && this.clips[index]) this.sound.playOneShot(this.clips[index], volume);
    }

    private refreshControls(): void {
        const r = this.round;
        this.shotsLabel.string = this.shotsFormat.replace(/\d+/, String(this.preview ? CAN_SHOTS : r.shots));
        this.supplyButton.interactable = !this.blocked && (this.preview || r.phase === 'aim');
        this.reviveButton.interactable = !this.blocked && r.phase === 'lost';
    }

    private showResult(): void {
        const r = this.round;
        const won = r.phase === 'won';
        this.resultTitle.string = won ? this.successTitle : this.failureTitle;
        this.resultDetail.string = this.detailFormat.replace('{distance}', r.best.toFixed(1))
            .replace('{goal}', String(CAN_GOAL)).replace('{shots}', String(r.shots));
        this.nextButton.node.active = won;
        this.reviveButton.node.active = !won;
        this.resultOverlay.active = true;
        void AudioManager.playEffect(won ? soundName.up : soundName.fail);
        adc.onLevelResult(r.stage, won ? 'pass' : 'fail');
    }

    private replay(): void {
        if (this.resultOverlay.active && this.activate()) this.openStage(this.round.stage);
    }

    private advance(): void {
        if (this.round.phase !== 'won' || !this.resultOverlay.active || !this.activate()) return;
        this.openStage(this.round.stage % this.cans.length + 1);
    }

    private async reward(revive: boolean): Promise<void> {
        if (this.pauseOverlay.active || this.resultOverlay.active !== revive ||
            SdkUtils.isFullscreenAdBusy() || !this.activate()) return;
        if (this.round.phase !== (revive ? 'lost' : 'aim')) return;
        const version = this.generation;
        this.rewardPending = true;
        this.refreshControls();
        this.syncMusic();
        let granted = false;
        try {
            granted = await SdkUtils.showRewardedVideo();
        } catch (error) {
            console.warn('[FlyingCan] 激励视频未完成', error);
        }
        if (this.disposed || this.leaving || version !== this.generation) return;
        this.rewardPending = false;
        this.skipFrame = true;
        if (granted) {
            this.round.addShots();
            this.resultOverlay.active = false;
            this.draw();
        }
        this.refreshControls();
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
            console.error('[FlyingCan] 返回大厅失败', error);
            this.leaving = false;
            this.refreshControls();
            this.syncMusic();
        }
    }

    private get blocked(): boolean {
        return this.disposed || this.leaving || this.hidden || this.rewardPending || SdkUtils.isRewardedVideoBusy();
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

    private feedChanged = (state: FeedAcquisitionState): void => {
        if (this.entered === state.entered && this.exited === state.exited) return;
        this.entered = state.entered;
        this.exited = state.exited;
        this.skipFrame = true;
        if (this.entered && !this.exited) {
            if (this.preview && this.round.phase !== 'aim') this.openStage(1);
            this.preview = false;
            void this.reportReady();
            this.scheduleInterstitial();
        } else {
            this.generation++;
            this.rewardPending = false;
            this.recoverOnTouch = true;
            adc.cancelFeedEntryInterstitial();
        }
        this.refreshControls();
        this.syncMusic();
    };

    private scheduleInterstitial(): void {
        if (this.entered && !this.exited) {
            adc.scheduleFeedEntryInterstitial(() => !this.disposed && !this.leaving && this.entered && !this.exited);
        }
    }

    private reportReady = async (): Promise<void> => {
        if (!this.feed || this.hidden || this.disposed || this.leaving || this.readyPending ||
            FeedAcquisitionService.getState().sceneReadyReported) return;
        this.readyPending = true;
        this.readyAttempts++;
        const index = this.round.stage - 1;
        try {
            await FeedAcquisitionService.reportSceneReadyAfterStableRender({
                owner: this.node, requiredVisibleNodes: [this.skies[index].children[1], this.floors[index].children[1], this.cans[index]],
                isReady: () => !this.disposed && !this.leaving && !this.hidden,
                stableFrameCount: 3, surfaceDelayMs: 180,
            });
        } catch (error) {
            console.warn('[FlyingCan] 推荐流就绪上报失败', error);
        } finally {
            this.readyPending = false;
            if (!this.disposed && !this.leaving && !this.hidden && this.readyAttempts < 3 &&
                !FeedAcquisitionService.getState().sceneReadyReported) this.scheduleOnce(this.reportReady, .3);
        }
    };

    private syncMusic(recover = false): void {
        if (this.hidden) { AudioManager.stopMusic(); return; }
        if (this.rewardPending || this.pauseOverlay.active || SdkUtils.isRewardedVideoBusy()) {
            AudioManager.pauseBgmForVideo();
            return;
        }
        AudioManager.setSoundEvent();
        if (recover) AudioManager.restartMusic(soundName.getUserBgm);
        else AudioManager.playMusic(soundName.getUserBgm);
    }

    private onHide(): void {
        this.hidden = true;
        this.recoverOnTouch = true;
        this.syncMusic();
    }

    private onShow(): void {
        this.hidden = false;
        this.skipFrame = true;
        this.readyAttempts = 0;
        this.refreshControls();
        void this.reportReady();
        this.syncMusic(true);
    }

    protected onDisable(): void {
        if (isValid(this.surface, true)) this.surface.off(Node.EventType.TOUCH_START, this.shoot, this);
        for (const [button, action] of this.bindings) {
            if (isValid(button?.node, true)) button.node.off(Button.EventType.CLICK, action, this);
        }
        view.off('canvas-resize', this.fitField, this);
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
