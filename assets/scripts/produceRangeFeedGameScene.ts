import {
    _decorator, Button, Color, Component, Game, game, Label, Node, ResolutionPolicy,
    Sprite, SpriteFrame, UIOpacity, UITransform, view, Widget,
} from 'cc';
import AudioManager from './framework/AudioManager';
import { GameSceneBundle, GameSceneName } from './framework/GameSceneBundle';
import { adc } from './framework/Platform/ADController';
import { FeedAcquisitionService, FeedAcquisitionState } from './framework/Platform/FeedAcquisitionService';
import { EnvTool } from './framework/Platform/sdk/EnvTool';
import { SdkUtils } from './framework/Platform/sdk/SdkUtils';
import { soundName } from './gamePrefabMgr';
import { ProduceRangeRound, RANGE_BOARD, RANGE_REFILL, RANGE_STAGES, RangeImpact, RangeReward } from './produceRangeRules';

const { ccclass, property } = _decorator;
const EMPTY_SLOT_COLOR = new Color(96, 88, 76, 180);

@ccclass('produceRangeFeedGameScene')
export class produceRangeFeedGameScene extends Component {
    @property(Node) surface: Node = null;
    @property(Sprite) backdrop: Sprite = null;
    @property([SpriteFrame]) backdrops: SpriteFrame[] = [];
    @property(Node) launcher: Node = null;
    @property(UITransform) upperGate: UITransform = null;
    @property(UITransform) lowerGate: UITransform = null;
    @property(Node) ball: Node = null;
    @property(Sprite) target: Sprite = null;
    @property([SpriteFrame]) targetFrames: SpriteFrame[] = [];
    @property([Sprite]) halves: Sprite[] = [];
    @property(UIOpacity) halvesOpacity: UIOpacity = null;
    @property(Node) hud: Node = null;
    @property(Label) stageLabel: Label = null;
    @property([Sprite]) ammoSlots: Sprite[] = [];
    @property(Label) reserveLabel: Label = null;
    @property(Label) hint: Label = null;
    @property(Button) slowButton: Button = null;
    @property(Label) slowCaption: Label = null;
    @property(Node) slowBadge: Node = null;
    @property(Button) supplyButton: Button = null;
    @property(Button) backButton: Button = null;
    @property(Node) pauseOverlay: Node = null;
    @property(Button) resumeButton: Button = null;
    @property(Button) exitButton: Button = null;
    @property(Node) resultOverlay: Node = null;
    @property(Label) resultTitle: Label = null;
    @property(Label) resultDetail: Label = null;
    @property(Button) nextButton: Button = null;
    @property(Button) reviveButton: Button = null;
    @property(Button) replayButton: Button = null;
    @property(Label) replayCaption: Label = null;
    @property(Button) homeButton: Button = null;

    private round: ProduceRangeRound;
    private surfaceSize: UITransform;
    private feed = false;
    private entered = true;
    private exited = false;
    private hidden = false;
    private leaving = false;
    private rewardPending = false;
    private readyPending = false;
    private generation = 0;
    private skipFrame = false;
    private firstTouch = true;
    private bindings: [Button, () => void][] = [];

    protected onLoad(): void {
        view.setDesignResolutionSize(750, 1624, ResolutionPolicy.FIXED_WIDTH);
        const state = FeedAcquisitionService.getState();
        this.feed = state.active;
        this.entered = !this.feed || state.entered;
        this.exited = this.feed && state.exited;
        this.surfaceSize = this.surface.getComponent(UITransform);
        this.bindings = [
            [this.slowButton, () => this.reward('slow')], [this.supplyButton, () => this.reward('supply')],
            [this.reviveButton, () => this.reward('revive')], [this.nextButton, this.next],
            [this.replayButton, this.replay], [this.homeButton, this.home],
            [this.backButton, this.pause], [this.resumeButton, this.resume], [this.exitButton, this.home],
        ];
        for (const [button, action] of this.bindings) button.node.on(Button.EventType.CLICK, action, this);
        this.surface.on(Node.EventType.TOUCH_START, this.fire, this);
        game.on(Game.EVENT_HIDE, this.onHide, this);
        game.on(Game.EVENT_SHOW, this.onShow, this);
        this.startStage(0);
    }

    protected start(): void {
        adc.onEnterGame(this.node);
        if (this.feed) {
            FeedAcquisitionService.addListener(this.feedChanged);
            void this.reportReady();
            if (this.entered && !this.exited) this.scheduleInterstitial();
        }
        this.syncAudio();
    }

    private feedChanged = (state: FeedAcquisitionState): void => {
        if (this.entered === state.entered && this.exited === state.exited) return;
        this.entered = state.entered;
        this.exited = state.exited;
        this.skipFrame = true;
        this.firstTouch = true;
        if (this.entered && !this.exited) {
            void this.reportReady();
            this.scheduleInterstitial();
        } else {
            adc.cancelFeedEntryInterstitial();
            this.generation++;
            this.rewardPending = false;
        }
        this.refreshControls();
        this.syncAudio(true);
    };

    private scheduleInterstitial(): void {
        adc.scheduleFeedEntryInterstitial(() => this.node.isValid && this.entered && !this.exited && !this.leaving);
    }

    private async reportReady(): Promise<void> {
        // An exited but visible preload card still needs 7001 before the host will offer entry.
        if (!this.feed || this.leaving || this.hidden || this.readyPending || FeedAcquisitionService.getState().sceneReadyReported) return;
        this.readyPending = true;
        try {
            await FeedAcquisitionService.reportSceneReadyAfterStableRender({
                owner: this.node, requiredVisibleNodes: [this.surface, this.backdrop.node, this.launcher, this.upperGate.node],
                stableFrameCount: 3, surfaceDelayMs: 180, isReady: () => !this.leaving && !this.hidden,
            });
        } finally {
            this.readyPending = false;
        }
    }

    private get paused(): boolean {
        return this.hidden || this.leaving || this.pauseOverlay.active ||
            this.rewardPending || SdkUtils.isRewardedVideoBusy();
    }

    private activate(): boolean {
        if (this.paused) return false;
        if (this.feed && !this.entered) FeedAcquisitionService.activateFromFirstTouch();
        if (!this.entered || this.exited) return false;
        if (this.firstTouch) {
            this.firstTouch = false;
            this.syncAudio(true);
        }
        return true;
    }

    private syncAudio(restart = false): void {
        if (this.hidden) {
            AudioManager.stopMusic();
            return;
        }
        if (this.paused) {
            AudioManager.pauseBgmForVideo();
            return;
        }
        AudioManager.setSoundEvent();
        if (restart) AudioManager.restartMusic(soundName.getUserBgm);
        else AudioManager.playMusic(soundName.getUserBgm);
    }

    private onHide(): void {
        this.hidden = true;
        this.syncAudio();
    }

    private onShow(): void {
        this.hidden = false;
        this.skipFrame = true;
        void this.reportReady();
        this.syncAudio(true);
    }

    private startStage(index: number): void {
        this.generation++;
        this.round = new ProduceRangeRound(index);
        const { stage } = this.round;
        this.resultOverlay.active = false;
        this.pauseOverlay.active = false;
        this.hud.active = true;
        this.stageLabel.string = `第${index + 1}关　${stage.name}打靶`;
        this.backdrop.spriteFrame = this.backdrops[index];
        this.ammoSlots.forEach((slot, i) => {
            slot.node.active = i < stage.ammo;
            slot.node.setPosition((i - (stage.ammo - 1) / 2) * (stage.ammo === 5 ? 41 : 36), -2, 0);
        });
        this.setTarget();
        this.setHint('');
        this.refreshControls();
        this.drawField();
    }

    private fire(): void {
        if (!this.activate() || this.resultOverlay.active || !this.round.fire()) return;
        this.setHint('');
        AudioManager.playEffect(soundName.pingPongHit);
        this.refreshControls();
        this.drawField();
    }

    protected update(dt: number): void {
        if (this.paused || this.resultOverlay.active) {
            this.skipFrame = true;
            return;
        }
        if (this.skipFrame) { this.skipFrame = false; return; }
        const step = Math.min(dt, .1);
        if (!this.entered || this.exited) {
            // A visible feed card can advertise the timing without spending a ball.
            // Preserve an in-flight shot if the player returns to the card mid-round.
            if (this.round.phase === 'playing' && !this.round.shot && !this.round.impact) {
                this.round.step(step);
                this.drawField();
            }
            return;
        }
        const impact = this.round.step(step);
        if (impact) this.onImpact(impact);
        this.drawField();
        if (this.round.phase !== 'playing' && !this.round.impact) this.showResult();
    }

    private onImpact(impact: RangeImpact): void {
        if (impact.kind === 'target') {
            const oldFrame = this.target.spriteFrame;
            const size = this.target.getComponent(UITransform).contentSize;
            for (const half of this.halves) {
                half.spriteFrame = oldFrame;
                half.getComponent(UITransform).setContentSize(size.width, size.height);
            }
            this.setTarget();
            AudioManager.playEffect(soundName.up);
        } else {
            this.setHint(impact.kind === 'wood' ? '木板挡住了，再试一次' : '瞄准果蔬，再试一次');
            if (impact.kind === 'wood') AudioManager.playEffect(soundName.buttonClick);
        }
        if (impact.kind !== 'miss') SdkUtils.vibrateShort();
        this.refreshControls();
    }

    private setTarget(): void {
        const { diameter, frame } = this.round.target;
        this.target.spriteFrame = this.targetFrames[frame];
        this.target.getComponent(UITransform).setContentSize(diameter, diameter);
    }

    private setHint(text: string): void {
        this.hint.string = text || `穿过窄缝，击中${this.round.stage.name}`;
    }

    private refreshControls(): void {
        const r = this.round;
        this.ammoSlots.forEach((slot, i) => {
            slot.grayscale = i >= r.ammo;
            slot.color = i < r.ammo ? Color.WHITE : EMPTY_SLOT_COLOR;
        });
        const reserve = r.ammo - r.stage.ammo;
        this.reserveLabel.node.active = reserve > 0;
        if (reserve > 0) this.reserveLabel.string = '+' + reserve;
        this.slowCaption.string = r.slowed ? '已减速' : '减速';
        this.slowBadge.active = !r.slowed;
        const enabled = !this.rewardPending && !this.leaving && !this.exited;
        this.slowButton.interactable = enabled && r.canReward('slow');
        this.supplyButton.interactable = enabled && r.canReward('supply');
        for (const button of [this.replayButton, this.reviveButton, this.nextButton, this.homeButton]) {
            button.interactable = enabled;
        }
    }

    private drawField(): void {
        const r = this.round;
        const t = r.impactProgress;
        const breaking = r.impact?.kind === 'target';
        const bounced = r.impact?.kind === 'wood';
        const shakeX = bounced ? 5 * (1 - t) * Math.sin(3 * Math.PI * t) : 0;
        const gap = r.gateOffset;
        const length = this.surfaceSize.height / 2 + 16 - gap;
        if (this.upperGate.height !== length) {
            this.upperGate.height = length;
            this.lowerGate.height = length;
        }
        this.upperGate.node.setPosition(RANGE_BOARD.gateX + shakeX, gap, 0);
        this.lowerGate.node.setPosition(RANGE_BOARD.gateX + shakeX, -gap, 0);
        const kick = r.shot ? Math.max(0, 1 - (RANGE_BOARD.muzzleX - r.shot.x) / 135) : 0;
        this.launcher.setPosition(RANGE_BOARD.muzzleX + 9 * kick, r.launcherY, 0);
        this.launcher.angle = -3 * kick;

        this.ball.active = !!r.shot || bounced;
        if (r.shot) {
            this.ball.angle = 90;
            this.ball.setPosition(r.shot.x, r.shot.impact.y, 0);
        } else if (bounced) {
            this.ball.angle = 90 - 185 * t;
            this.ball.setPosition(r.impact.x + 48 * t, r.impact.y + 16 * t - 65 * t * t, 0);
        }

        this.target.node.active = r.phase !== 'won' && (!breaking || t > .35);
        const grow = breaking ? Math.min(1, (t - .35) / .5) : 1;
        const scale = .84 + .16 * Math.max(0, grow);
        this.target.node.setScale(scale, scale, 1);
        this.halvesOpacity.node.active = breaking;
        if (breaking) {
            this.halvesOpacity.opacity = Math.round(255 * Math.min(1, (1 - t) * 3));
            this.halves.forEach((half, i) => {
                const side = i === 0 ? -1 : 1;
                half.node.setPosition(side * 57 * t, 39 * t - 113 * t * t, 0);
                half.node.angle = -side * 47 * t;
            });
        }
    }

    private async reward(kind: RangeReward): Promise<void> {
        if (!this.activate() || SdkUtils.isFullscreenAdBusy() || !this.round.canReward(kind) ||
            (kind === 'revive') !== this.resultOverlay.active) return;
        const generation = this.generation;
        this.rewardPending = true;
        this.refreshControls();
        this.syncAudio();
        let granted = false;
        try {
            granted = await SdkUtils.showRewardedVideo();
        } catch (error) {
            console.warn('[ProduceRange] 激励视频未完成', error);
        }
        if (!this.node?.isValid) return;
        if (generation !== this.generation) {
            if (this.hidden && !this.leaving) AudioManager.stopMusic();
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
            this.setHint(kind === 'slow' ? '本关已减速' : `已补充 ${RANGE_REFILL} 发子弹`);
        } else {
            try {
                EnvTool.getMiniGameApi()?.showToast?.({ title: '奖励未领取', icon: 'none' });
            } catch (error) {
                console.warn('[ProduceRange] 奖励提示不可用', error);
            }
        }
        this.refreshControls();
        this.syncAudio();
    }

    private showResult(): void {
        const r = this.round;
        const won = r.phase === 'won';
        const final = won && r.stageIndex === RANGE_STAGES.length - 1;
        this.resultTitle.string = won ? '挑战成功' : '挑战失败';
        this.resultDetail.string = won
            ? (final ? '两关全部通关！\n水果和蔬菜都打中了' : '水果靶全部击中！\n下一关挑战蔬菜靶')
            : `子弹用完了\n本关击中 ${r.cleared} / ${r.stage.targets.length} 个目标`;
        this.nextButton.node.active = won && !final;
        this.reviveButton.node.active = !won;
        this.replayCaption.string = final ? '再玩一轮' : '重玩本关';
        this.resultOverlay.active = true;
        const setRow = (button: Button, y: number) => {
            const widget = button.getComponent(Widget);
            widget.verticalCenter = y / 1334;
            widget.updateAlignment();
        };
        setRow(this.replayButton, final ? -270 : -345);
        setRow(this.homeButton, final ? -445 : -510);
        if (!won) AudioManager.playEffect(soundName.fail);
        adc.onLevelResult(r.stageIndex + 1, won ? 'pass' : 'fail');
    }

    private next(): void {
        if (this.resultOverlay.active && this.round.phase === 'won' && this.round.stageIndex === 0 && this.activate()) {
            this.startStage(1);
        }
    }

    private replay(): void {
        if (!this.resultOverlay.active || !this.activate()) return;
        const final = this.round.phase === 'won' && this.round.stageIndex === RANGE_STAGES.length - 1;
        this.startStage(final ? 0 : this.round.stageIndex);
    }

    private pause(): void {
        if (!this.activate() || this.round.phase !== 'playing' || this.resultOverlay.active) return;
        this.pauseOverlay.active = true;
        this.syncAudio();
    }

    private resume(): void {
        this.pauseOverlay.active = false;
        this.skipFrame = true;
        this.syncAudio();
    }

    private async home(): Promise<void> {
        if (this.leaving || this.rewardPending || this.hidden || this.exited || SdkUtils.isRewardedVideoBusy()) return;
        this.leaving = true;
        this.generation++;
        this.syncAudio();
        try {
            await GameSceneBundle.loadScene(GameSceneName.Main);
        } catch (error) {
            console.error('[ProduceRange] 返回大厅失败', error);
            this.leaving = false;
            this.refreshControls();
            this.syncAudio();
        }
    }

    protected onDestroy(): void {
        this.generation++;
        if (this.surface?.isValid) this.surface.off(Node.EventType.TOUCH_START, this.fire, this);
        for (const [button, action] of this.bindings) {
            if (button?.node?.isValid) button.node.off(Button.EventType.CLICK, action, this);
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
