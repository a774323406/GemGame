import {
    _decorator, AudioSource, Button, Component, Game, game, isValid, Label, Node,
    ResolutionPolicy, UIOpacity, Vec3, view,
} from 'cc';
import AudioManager from './framework/AudioManager';
import { GameSceneBundle, GameSceneName } from './framework/GameSceneBundle';
import { adc } from './framework/Platform/ADController';
import { FeedAcquisitionService, FeedAcquisitionState } from './framework/Platform/FeedAcquisitionService';
import { SdkUtils } from './framework/Platform/sdk/SdkUtils';
import { soundName } from './gamePrefabMgr';
import { DuelSide, SpiceDuelRound, STRIPS_PER_BAG, TakeCount } from './spiceDuelRules';

const { ccclass, property } = _decorator;
// Times on the same animation clock, so pausing between grip and release keeps the strip attached.
const GRIP_AT = .26;
const LIFT_AT = .34;
const CLEAR_AT = .60;
const CARRY_AT = .71;
const DROP_AT = .97;
const REST_AT = 1.19;

function eased(time: number, start: number, end: number): number {
    const x = Math.min(1, Math.max(0, (time - start) / (end - start)));
    return x * x * (3 - 2 * x);
}

interface Pull {
    side: DuelSide;
    index: number;
    age: number;
    counted: boolean;
}

@ccclass('spiceDuelFeedGameScene')
export class SpiceDuelFeedGameScene extends Component {
    @property(Node) counter: Node = null;
    @property(Node) pouchFront: Node = null;
    @property([Node]) strips: Node[] = [];
    @property([Node]) hands: Node[] = [];
    @property([Node]) openPoses: Node[] = [];
    @property([Node]) pinchPoses: Node[] = [];
    @property([Node]) winPoses: Node[] = [];
    @property(AudioSource) pullSound: AudioSource = null;
    @property(Node) hud: Node = null;
    @property([Node]) turnArrows: Node[] = [];
    @property([Button]) takeButtons: Button[] = [];
    @property([UIOpacity]) takeOpacity: UIOpacity[] = [];
    @property(Button) stepUndoButton: Button = null;
    @property(UIOpacity) stepUndoOpacity: UIOpacity = null;
    @property(Button) backButton: Button = null;
    @property(Node) exitOverlay: Node = null;
    @property(Button) pauseBack: Button = null;
    @property(Button) continueButton: Button = null;
    @property(Button) exitButton: Button = null;
    @property(Node) resultOverlay: Node = null;
    @property(Label) resultTitle: Label = null;
    @property(Label) resultDetail: Label = null;
    @property(Button) undoButton: Button = null;
    @property(Button) replayButton: Button = null;
    @property(Button) homeButton: Button = null;
    @property winDetail = '你拿到了最后一根辣条';
    @property loseDetail = '机械手拿到了最后一根辣条';

    private round = new SpiceDuelRound();
    private pull: Pull | null = null;
    private robotDelay = 0;
    private resultAge = 0;
    private clock = 0;
    private slots: Vec3[] = [];
    private angles: number[] = [];
    private rests: Vec3[] = [];
    private buttons: [Button, () => void][] = [];
    private ready = false;
    private feed = false;
    private entered = true;
    private exited = false;
    private hidden = false;
    private leaving = false;
    private adInFlight = false;
    private rewardVersion = 0;
    private recoverAudioOnTouch = true;

    protected onLoad(): void {
        view.setDesignResolutionSize(750, 1624, ResolutionPolicy.FIXED_WIDTH);
        FeedAcquisitionService.init();
        this.feed = FeedAcquisitionService.isActive();
        this.entered = !this.feed;
        this.slots = this.strips.map(strip => strip.position.clone());
        this.angles = this.strips.map(strip => strip.angle);
        this.rests = this.hands.map(hand => hand.position.clone());
        this.buttons = [
            [this.takeButtons[0], () => this.choose(1)], [this.takeButtons[1], () => this.choose(2)],
            [this.backButton, this.pause], [this.pauseBack, this.resume], [this.continueButton, this.resume], [this.exitButton, this.home],
            [this.stepUndoButton, this.undo], [this.undoButton, this.undo], [this.replayButton, this.replay], [this.homeButton, this.home],
        ];
        for (const [button, action] of this.buttons) button.node.on(Button.EventType.CLICK, action, this);
        this.node.on(Node.EventType.TOUCH_START, this.activateTouch, this, true);
        game.on(Game.EVENT_HIDE, this.onHide, this);
        game.on(Game.EVENT_SHOW, this.onShow, this);
    }

    protected start(): void {
        this.ready = true;
        this.resetBoard();
        adc.onEnterGame(this.node);
        if (this.feed) {
            FeedAcquisitionService.addListener(this.feedChanged);
            void FeedAcquisitionService.reportSceneReadyAfterStableRender({
                owner: this.node, requiredVisibleNodes: [this.counter, this.pouchFront],
                isReady: () => this.ready && !this.leaving,
                stableFrameCount: 3, surfaceDelayMs: 180,
            });
        }
        this.syncMusic();
    }

    private feedChanged = (state: FeedAcquisitionState): void => {
        if (!this.ready || (this.entered === state.entered && this.exited === state.exited)) return;
        this.entered = state.entered;
        this.exited = state.exited;
        if (this.entered && !this.exited) {
            adc.scheduleFeedEntryInterstitial(() => this.ready && this.entered && !this.exited && !this.leaving);
        } else {
            adc.cancelFeedEntryInterstitial();
            this.rewardVersion++;
            this.adInFlight = false;
            this.recoverAudioOnTouch = true;
        }
        this.refreshHud();
        this.syncMusic();
    };

    private activateTouch(): void {
        if (!this.ready || this.hidden || this.leaving || this.adInFlight || SdkUtils.isRewardedVideoBusy()) return;
        if (this.feed && !this.entered) FeedAcquisitionService.activateFromFirstTouch();
        if (this.recoverAudioOnTouch && this.entered && !this.exited) {
            this.recoverAudioOnTouch = false;
            this.syncMusic(true);
        }
    }

    private get suspended(): boolean {
        return this.hidden || this.leaving || this.exitOverlay.active || this.adInFlight || SdkUtils.isRewardedVideoBusy();
    }

    private choose(count: TakeCount): void {
        this.activateTouch();
        if (!this.ready || this.suspended || !this.entered || this.exited || this.pull ||
            this.resultOverlay.active || this.round.turn !== 'player') return;
        if (this.round.startTake(count)) this.startPull();
    }

    private startPull(): void {
        this.pull = { side: this.round.turn, index: this.round.nextStrip, age: 0, counted: false };
        this.refreshHud();
    }

    protected update(dt: number): void {
        if (!this.ready || this.suspended || this.resultOverlay.active) return;
        const step = Number.isFinite(dt) ? Math.min(.08, Math.max(0, dt)) : 0;
        this.clock += step;
        if (!this.entered || this.exited) {
            if (!this.pull) this.poseHands();
            return;
        }
        if (this.pull) {
            const p = this.pull;
            p.age += step;
            this.poseHands();
            if (!p.counted && p.age >= CLEAR_AT) {
                p.counted = true;
                this.round.takeOne();
                this.refreshHud();
                if (this.pullSound.clip && AudioManager.canPlaySound()) this.pullSound.playOneShot(this.pullSound.clip, .78);
                SdkUtils.vibrateShort();
            }
            if (p.age >= REST_AT) this.finishPull();
            return;
        }
        if (this.round.winner) {
            this.resultAge += step;
            this.poseHands();
            if (this.resultAge >= .65) this.showResult();
            return;
        }
        this.poseHands();
        if (this.round.turn === 'robot') {
            this.robotDelay -= step;
            if (this.robotDelay <= 0 && this.round.startTake(this.round.chooseRobotTake())) this.startPull();
        }
    }

    private finishPull(): void {
        this.pull = null;
        if (this.round.pending > 0) {
            this.startPull();
        } else {
            this.robotDelay = .42 + Math.random() * .25;
            this.refreshHud();
        }
    }

    private poseHands(): void {
        for (let i = 0; i < this.hands.length; i++) {
            const side: DuelSide = i === 0 ? 'player' : 'robot';
            const hand = this.hands[i], rest = this.rests[i], p = this.pull;
            const direction = side === 'player' ? 1 : -1;
            const bob = Math.sin(this.clock * 2.3 + i * 2);
            const celebrating = !p && this.round.winner === side && this.resultAge >= .08;
            this.winPoses[i].active = celebrating;
            if (!p || p.side !== side) {
                const finish = eased(this.resultAge, 0, .4);
                const reaction = this.round.winner === side ? 1 : -.95;
                hand.setPosition(rest.x, rest.y + bob * 3 + 54 * reaction * finish, 0);
                hand.angle = direction * (bob * 1.2 + (celebrating ? -4 : 21) * finish);
                this.openPoses[i].active = !celebrating;
                this.pinchPoses[i].active = false;
                continue;
            }
            const slot = this.slots[p.index], t = p.age;
            const reach = eased(t, 0, GRIP_AT), lift = eased(t, LIFT_AT, CARRY_AT);
            const carry = eased(t, CARRY_AT, DROP_AT), release = eased(t, DROP_AT, REST_AT);
            const pinchY = slot.y - 9;
            // Raise the stick clear of the packet before moving sideways. Both poses
            // use the contact point between the fingertips as their local origin.
            const overheadX = slot.x + direction * 38;
            const edge = direction * 445;
            let x = rest.x + (slot.x - rest.x) * reach + direction * 38 * lift;
            let y = rest.y + (pinchY - rest.y) * reach + 214 * lift;
            x += (edge - overheadX) * carry + (rest.x - edge) * release;
            y += 24 * Math.sin(Math.PI * carry) + (rest.y - pinchY - 214) * release;
            y += 12 * Math.sin(Math.PI * reach);
            hand.setPosition(x, y, 0);
            hand.angle = direction * (-5 * Math.sin(Math.PI * reach) + 6 * (lift - release));
            const pinched = t >= GRIP_AT && t < DROP_AT;
            this.openPoses[i].active = !pinched;
            this.pinchPoses[i].active = pinched;
            const strip = this.strips[p.index];
            strip.active = t < DROP_AT;
            if (pinched) {
                strip.setPosition(x, y + 9, 0);
                strip.angle = this.angles[p.index] * (1 - lift) + direction * 11 * Math.sin(Math.PI * carry);
            }
        }
    }

    private resetBoard(): void {
        this.pull = null;
        this.robotDelay = 0;
        this.resultAge = 0;
        this.clock = 0;
        this.resultOverlay.active = false;
        this.exitOverlay.active = false;
        this.hud.active = true;
        this.strips.forEach((strip, i) => {
            strip.setPosition(this.slots[i]);
            strip.angle = this.angles[i];
            strip.active = i >= this.round.robotTaken && i < STRIPS_PER_BAG - this.round.playerTaken;
        });
        this.poseHands();
        this.refreshHud();
    }

    private refreshHud(): void {
        const player = (this.pull?.side ?? this.round.turn) === 'player';
        const showTurn = this.hud.active && this.round.winner === null;
        this.turnArrows[0].active = showTurn && player;
        this.turnArrows[1].active = showTurn && !player;
        this.takeButtons.forEach((button, i) => {
            // A touch on an available choice also activates a feed preview.
            const enabled = !this.suspended && !this.pull && player && this.round.canTake(i === 0 ? 1 : 2);
            button.interactable = enabled;
            this.takeOpacity[i].opacity = enabled ? 255 : 142;
        });
        const canUndoStep = this.entered && !this.exited && !this.suspended && this.round.canUndoStep;
        this.stepUndoButton.interactable = canUndoStep;
        this.stepUndoOpacity.opacity = canUndoStep ? 255 : 145;
        this.undoButton.node.active = this.round.canUndoLoss;
        for (const button of [this.undoButton, this.replayButton, this.homeButton]) {
            button.interactable = !this.adInFlight && !this.leaving;
        }
    }

    private showResult(): void {
        const won = this.round.winner === 'player';
        this.resultTitle.string = won ? '挑战成功' : '挑战失败';
        this.resultDetail.string = won ? this.winDetail : this.loseDetail;
        this.refreshHud();
        this.resultOverlay.active = true;
        AudioManager.playEffect(won ? soundName.up : soundName.fail);
        adc.onLevelResult(1, won ? 'pass' : 'fail');
    }

    private replay(): void {
        if (!this.entered || this.exited || this.suspended || !this.resultOverlay.active) return;
        this.rewardVersion++;
        this.round = new SpiceDuelRound();
        this.resetBoard();
    }

    private async undo(): Promise<void> {
        const fromResult = this.resultOverlay.active;
        const available = fromResult ? this.round.canUndoLoss : this.round.canUndoStep;
        if (!this.ready || !this.entered || this.exited || this.suspended || !available) return;
        const version = ++this.rewardVersion;
        this.adInFlight = true;
        this.refreshHud();
        this.syncMusic();
        let rewarded = false;
        try {
            rewarded = await SdkUtils.showRewardedVideo();
        } catch (err) {
            console.warn('[SpiceDuel] 悔棋激励视频未完成', err);
        }
        if (!this.ready || this.leaving || version !== this.rewardVersion) return;
        this.adInFlight = false;
        const restored = rewarded && (fromResult ? this.round.undoLoss() : this.round.undoStep());
        if (restored) this.resetBoard();
        else this.refreshHud();
        this.syncMusic();
    }

    private pause(): void {
        this.activateTouch();
        if (!this.entered || this.exited || this.suspended || this.resultOverlay.active) return;
        this.exitOverlay.active = true;
        this.hud.active = false;
        this.refreshHud();
        this.syncMusic();
    }

    private resume(): void {
        if (!this.exitOverlay.active || this.hidden || this.leaving) return;
        this.exitOverlay.active = false;
        this.hud.active = true;
        this.refreshHud();
        this.syncMusic();
    }

    private async home(): Promise<void> {
        if (this.hidden || this.leaving || this.adInFlight || !(this.exitOverlay.active || this.resultOverlay.active)) return;
        this.leaving = true;
        this.syncMusic();
        try {
            await GameSceneBundle.loadScene(GameSceneName.Main);
        } catch (err) {
            this.leaving = false;
            this.refreshHud();
            this.syncMusic();
            console.warn('[SpiceDuel] 返回大厅失败', err);
        }
    }

    private syncMusic(recover = false): void {
        if (this.suspended) {
            AudioManager.pauseBgmForVideo();
            return;
        }
        AudioManager.setSoundEvent();
        if (recover) AudioManager.restartMusic(soundName.getUserBgm);
        else AudioManager.playMusic(soundName.getUserBgm);
    }

    private onHide(): void { this.hidden = true; this.syncMusic(); }
    private onShow(): void {
        this.hidden = false;
        this.recoverAudioOnTouch = true;
        this.refreshHud();
        this.syncMusic(true);
    }

    protected onDestroy(): void {
        this.ready = false;
        this.rewardVersion++;
        if (isValid(this.node, true)) this.node.off(Node.EventType.TOUCH_START, this.activateTouch, this, true);
        for (const [button, action] of this.buttons) {
            if (isValid(button, true) && isValid(button.node, true)) button.node.off(Button.EventType.CLICK, action, this);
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
