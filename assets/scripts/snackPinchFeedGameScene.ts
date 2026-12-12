import {
    _decorator, AudioClip, AudioSource, Button, Component, EventTouch, Game, game, Label, Node,
    ResolutionPolicy, SpriteFrame, UITransform, Vec2, Vec3, view,
} from 'cc';
import AudioManager from './framework/AudioManager';
import { GameSceneBundle, GameSceneName } from './framework/GameSceneBundle';
import { adc } from './framework/Platform/ADController';
import { FeedAcquisitionService, FeedAcquisitionState } from './framework/Platform/FeedAcquisitionService';
import { SdkUtils } from './framework/Platform/sdk/SdkUtils';
import { soundName } from './gamePrefabMgr';
import { SnackPinchPlayfield, SNACK_LONG_PRESS_SECONDS } from './snackPinchPlayfield';

const { ccclass, property } = _decorator;
const SNACKS = ['奶油菠萝包', '芝士汉堡', '榛果生巧砖', '海苔烤年糕', '开心果白巧菇'] as const;
const AUTO_ADVANCE_SECONDS = .6;
const HOLD_PULSE_INTERVAL = .06;

@ccclass('snackPinchFeedGameScene')
export class SnackPinchFeedGameScene extends Component {
    @property(SnackPinchPlayfield) playfield: SnackPinchPlayfield = null;
    @property([SpriteFrame]) outerFrames: SpriteFrame[] = [];
    @property([SpriteFrame]) innerFrames: SpriteFrame[] = [];
    @property([AudioClip]) sounds: AudioClip[] = [];
    @property([AudioClip]) alternatePressSounds: AudioClip[] = [];
    @property([AudioClip]) crumbleSounds: AudioClip[] = [];
    @property(Node) hud: Node = null;
    @property(Node) hintNode: Node = null;
    @property(Label) titleLabel: Label = null;
    @property(Label) collectionLabel: Label = null;
    @property([Button]) choiceButtons: Button[] = [];
    @property([Node]) selectionMarks: Node[] = [];
    @property([Node]) doneMarks: Node[] = [];
    @property(Button) finishButton: Button = null;
    @property(Button) backButton: Button = null;
    @property(Node) exitOverlay: Node = null;
    @property(Button) continueButton: Button = null;
    @property(Button) exitButton: Button = null;
    @property(Node) resultOverlay: Node = null;
    @property(Label) resultTitle: Label = null;
    @property(Label) resultDetail: Label = null;
    @property(Button) replayButton: Button = null;
    @property(Button) homeButton: Button = null;

    private readonly completedSnacks = new Set<number>();
    private selected = 0;
    private showInstructions = true;
    private touchId: number | null = null;
    private readonly uiPoint = new Vec2();
    private readonly localPoint = new Vec3();
    private fieldTransform: UITransform;
    private audio: AudioSource;
    private hintLabel: Label;
    private soundDelay = 0;
    private timeUntilHoldPulse = SNACK_LONG_PRESS_SECONDS;
    private useAlternateTake = false;
    private previousOpenedCells = 0;
    private playedBreakThisTouch = false;
    private advanceRemaining = 0;
    private previewTime = 0;
    private feed = false;
    private entered = true;
    private exited = false;
    private hidden = false;
    private leaving = false;
    private ready = false;
    private recoverOnTouch = true;
    private bindings: [Button, () => void][] = [];

    protected onLoad(): void {
        view.setDesignResolutionSize(750, 1624, ResolutionPolicy.FIXED_WIDTH);
        FeedAcquisitionService.init();
        this.feed = FeedAcquisitionService.isActive();
        this.entered = !this.feed;
        this.audio = this.getComponent(AudioSource);
        this.hintLabel = this.hintNode.getComponent(Label);
        const field = this.playfield.node;
        this.fieldTransform = field.getComponent(UITransform);
        field.on(Node.EventType.TOUCH_START, this.touchStart, this);
        field.on(Node.EventType.TOUCH_MOVE, this.touchMove, this);
        field.on(Node.EventType.TOUCH_END, this.touchEnd, this);
        field.on(Node.EventType.TOUCH_CANCEL, this.touchCancel, this);
        this.bindings = [
            [this.finishButton, this.finish], [this.replayButton, this.replay], [this.homeButton, this.home],
            [this.backButton, this.pause], [this.continueButton, this.resume], [this.exitButton, this.home],
        ];
        this.choiceButtons.forEach((button, index) => {
            const { width, height } = this.outerFrames[index].originalSize;
            const scale = Math.min(86 / width, 70 / height);
            button.node.getChildByName('Thumbnail').getComponent(UITransform).setContentSize(width * scale, height * scale);
            this.bindings.push([button, () => {
                if (this.activate() && !this.resultOverlay.active && this.selected !== index) this.selectSnack(index);
            }]);
        });
        for (const [button, callback] of this.bindings) button.node.on(Button.EventType.CLICK, callback, this);
        game.on(Game.EVENT_HIDE, this.onHide, this);
        game.on(Game.EVENT_SHOW, this.onShow, this);
    }

    protected start(): void {
        this.resetTray();
        this.ready = true;
        adc.onEnterGame(this.node);
        if (this.feed) {
            FeedAcquisitionService.addListener(this.feedChanged);
            void FeedAcquisitionService.reportSceneReadyAfterStableRender({
                owner: this.node, requiredVisibleNodes: [this.playfield.node, this.playfield.foodNode],
                isReady: () => this.ready && !this.leaving,
                stableFrameCount: 3, surfaceDelayMs: 180,
            });
        }
        this.syncMusic();
    }

    private resetTray(): void {
        this.endPress();
        this.playfield.resetAll();
        this.completedSnacks.clear();
        this.showInstructions = true;
        this.soundDelay = 0;
        this.resultOverlay.active = false;
        this.exitOverlay.active = false;
        this.hud.active = true;
        this.doneMarks.forEach(mark => { mark.active = false; });
        this.refreshCollection();
        this.selectSnack(0);
    }

    private selectSnack(index: number): void {
        this.endPress();
        this.advanceRemaining = 0;
        this.selected = index;
        this.playfield.select(index, this.outerFrames[index], this.innerFrames[index]);
        this.previousOpenedCells = this.playfield.openedCells;
        this.useAlternateTake = false;
        this.titleLabel.string = SNACKS[index];
        this.selectionMarks.forEach((mark, i) => { mark.active = i === index; });
        this.refreshHint();
    }

    private refreshHint(): void {
        const done = this.completedSnacks.has(this.selected);
        this.hintNode.active = this.advanceRemaining > 0 || (!done && this.showInstructions && this.playfield.requiredPresses === 1);
        if (!this.hintNode.active) return;
        if (done) this.hintLabel.string = '捏好了！';
        else this.hintLabel.string = '轻捏或划过点心';
    }

    private refreshCollection(): void {
        const finished = this.completedSnacks.size;
        this.collectionLabel.string = `已捏完 ${finished}/${SNACKS.length}`;
        this.finishButton.node.active = finished === SNACKS.length;
    }

    private playPinchSound(firstContact: boolean, changed: boolean): void {
        const opened = this.playfield.openedCells;
        const cracked = this.playfield.requiredPresses > 1 && opened > this.previousOpenedCells;
        this.previousOpenedCells = opened;
        const firstBreak = cracked && !this.playedBreakThisTouch;
        if ((!firstContact && !firstBreak && this.soundDelay > 0) || !AudioManager.canPlaySound()) return;

        const press = this.useAlternateTake ? this.alternatePressSounds : this.sounds;
        const shedding = cracked || (!firstContact && this.playfield.requiredPresses === 1 && this.useAlternateTake);
        const clip = (shedding ? this.crumbleSounds : press)[this.selected];
        if (!clip) return;
        if (cracked) this.playedBreakThisTouch = true;
        this.useAlternateTake = !this.useAlternateTake;
        this.soundDelay = Math.max(.095, Math.min(.23, clip.getDuration() * .86));
        let volume = changed ? .63 : .44;
        if (firstBreak) volume = .86;
        else if (firstContact && changed) volume = .80;
        this.audio.playOneShot(clip, volume);
    }

    private onPinch(firstContact: boolean, changed: boolean): void {
        this.playPinchSound(firstContact, changed);
        if (!changed) return;
        const justFinished = this.playfield.completed && !this.completedSnacks.has(this.selected);
        if (!this.showInstructions && !justFinished) return;
        this.showInstructions = false;
        if (justFinished) {
            this.endPress();
            this.completedSnacks.add(this.selected);
            this.doneMarks[this.selected].active = true;
            this.refreshCollection();
            if (this.completedSnacks.size < SNACKS.length) this.advanceRemaining = AUTO_ADVANCE_SECONDS;
        }
        this.refreshHint();
    }

    private stepAutoAdvance(dt: number): void {
        if (this.advanceRemaining <= 0) return;
        this.advanceRemaining = Math.max(0, this.advanceRemaining - dt);
        if (this.advanceRemaining > 0) return;
        for (let offset = 1; offset < SNACKS.length; offset++) {
            const next = (this.selected + offset) % SNACKS.length;
            if (!this.completedSnacks.has(next)) {
                this.selectSnack(next);
                return;
            }
        }
    }

    private get suspended(): boolean {
        return this.hidden || this.leaving || this.exitOverlay.active || SdkUtils.isRewardedVideoBusy();
    }

    private activate(): boolean {
        if (!this.ready || this.suspended) return false;
        if (this.feed && !this.entered) FeedAcquisitionService.activateFromFirstTouch();
        if (!this.entered || this.exited) return false;
        if (this.recoverOnTouch) {
            this.recoverOnTouch = false;
            this.syncMusic(true);
        }
        return true;
    }

    private touchStart(event: EventTouch): void {
        if (this.touchId !== null || !this.activate() || this.resultOverlay.active || this.playfield.completed) return;
        this.touchId = event.getID() ?? 0;
        this.playedBreakThisTouch = false;
        this.pressAt(event);
    }

    private touchMove(event: EventTouch): void {
        if (this.touchId !== (event.getID() ?? 0)) return;
        if (this.suspended || this.exited) this.endPress();
        else this.pressAt(event);
    }

    private pressAt(event: EventTouch): void {
        const point = event.getUILocation(this.uiPoint);
        this.localPoint.set(point.x, point.y, 0);
        this.fieldTransform.convertToNodeSpaceAR(this.localPoint, this.localPoint);
        const { firstContact, changed } = this.playfield.press(this.localPoint.x, this.localPoint.y);
        if (!this.playfield.pressingFood) this.timeUntilHoldPulse = SNACK_LONG_PRESS_SECONDS;
        if (firstContact || changed) this.onPinch(firstContact, changed);
    }

    private touchEnd(event: EventTouch): void {
        if (this.touchId !== (event.getID() ?? 0)) return;
        if (!this.suspended && !this.exited) this.pressAt(event);
        this.endPress();
    }

    private touchCancel(event: EventTouch): void {
        if (this.touchId === (event.getID() ?? 0)) this.endPress();
    }

    private endPress(): void {
        this.touchId = null;
        this.timeUntilHoldPulse = SNACK_LONG_PRESS_SECONDS;
        this.playfield.release();
    }

    protected update(dt: number): void {
        if (!this.ready) return;
        if (this.suspended || this.exited || this.resultOverlay.active) {
            if (this.touchId !== null) this.endPress();
            return;
        }
        const elapsed = Math.max(0, dt);
        const step = Math.min(.05, elapsed);
        if (!this.entered) {
            this.previewTime += step;
            const breath = .012 * Math.sin(this.previewTime * 2.3);
            this.playfield.node.setScale(1 - breath, 1 + breath, 1);
            return;
        }
        this.soundDelay = Math.max(0, this.soundDelay - elapsed);
        this.stepAutoAdvance(elapsed);
        if (this.playfield.step(step)) this.onPinch(false, true);
        if (this.playfield.pressingFood) {
            this.timeUntilHoldPulse -= step;
            if (this.timeUntilHoldPulse <= 0) {
                SdkUtils.vibrateShort();
                this.timeUntilHoldPulse = HOLD_PULSE_INTERVAL;
            }
        }
    }

    private feedChanged = (state: FeedAcquisitionState): void => {
        if (state.entered === this.entered && state.exited === this.exited) return;
        this.entered = state.entered;
        this.exited = state.exited;
        this.endPress();
        this.playfield.node.setScale(1, 1, 1);
        if (this.entered && !this.exited) {
            adc.scheduleFeedEntryInterstitial(() => this.ready && !this.leaving && this.entered && !this.exited);
        } else {
            adc.cancelFeedEntryInterstitial();
            this.recoverOnTouch = true;
        }
        this.syncMusic();
    };

    private syncMusic(recover = false): void {
        if (this.suspended || !this.entered || this.exited) {
            AudioManager.pauseBgmForVideo();
            return;
        }
        AudioManager.setSoundEvent();
        if (recover) AudioManager.restartMusic(soundName.getUserBgm);
        else AudioManager.playMusic(soundName.getUserBgm);
    }

    private finish(): void {
        if (!this.activate() || this.resultOverlay.active || this.completedSnacks.size !== SNACKS.length) return;
        this.endPress();
        this.resultTitle.string = '挑战成功';
        this.resultDetail.string = '五款点心都捏好了！';
        this.hud.active = false;
        this.resultOverlay.active = true;
        AudioManager.playEffect(soundName.up);
        adc.onLevelResult(1, 'pass');
    }

    private replay(): void {
        if (this.resultOverlay.active && this.activate()) this.resetTray();
    }

    private pause(): void {
        if (!this.activate() || this.resultOverlay.active) return;
        this.endPress();
        this.exitOverlay.active = true;
        this.syncMusic();
    }

    private resume(): void {
        if (!this.exitOverlay.active || this.leaving || this.hidden) return;
        this.exitOverlay.active = false;
        this.syncMusic(true);
    }

    private onHide(): void {
        this.hidden = true;
        this.endPress();
        this.syncMusic();
    }

    private onShow(): void {
        this.hidden = false;
        this.recoverOnTouch = true;
        this.syncMusic();
    }

    private async home(): Promise<void> {
        if (this.leaving || this.hidden || !(this.exitOverlay.active || this.resultOverlay.active)) return;
        this.leaving = true;
        this.endPress();
        this.syncMusic();
        try {
            await GameSceneBundle.loadScene(GameSceneName.Main);
        } catch (error) {
            this.leaving = false;
            this.syncMusic();
            console.warn('[SnackPinch] 返回大厅失败', error);
        }
    }

    protected onDestroy(): void {
        this.ready = false;
        this.leaving = true;
        const field = this.playfield?.node;
        if (field?.isValid) {
            field.off(Node.EventType.TOUCH_START, this.touchStart, this);
            field.off(Node.EventType.TOUCH_MOVE, this.touchMove, this);
            field.off(Node.EventType.TOUCH_END, this.touchEnd, this);
            field.off(Node.EventType.TOUCH_CANCEL, this.touchCancel, this);
        }
        for (const [button, callback] of this.bindings) {
            if (button?.node?.isValid) button.node.off(Button.EventType.CLICK, callback, this);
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
