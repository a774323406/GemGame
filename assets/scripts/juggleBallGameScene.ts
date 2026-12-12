import {
  _decorator,
  Button,
  Color,
  Component,
  director,
  EventTouch,
  game,
  Game,
  Graphics,
  HorizontalTextAlignment,
  input,
  Input,
  isValid,
  Label,
  Node,
  ResolutionPolicy,
  Sprite,
  SpriteFrame,
  tween,
  UIOpacity,
  UITransform,
  Vec3,
  VerticalTextAlignment,
  view,
  Widget,
} from "cc";
import AudioManager from "./framework/AudioManager";
import { GameSceneBundle, GameSceneName } from "./framework/GameSceneBundle";
import { SdkUtils } from "./framework/Platform/sdk/SdkUtils";
import { ResourceManager } from "./framework/ResourceManager";
import { soundName } from "./gamePrefabMgr";
import {
  FeedAcquisitionService,
  FeedAcquisitionState,
} from "./framework/Platform/FeedAcquisitionService";
import { FEED_JUGGLE_LEVEL2_CONTENT_ID } from "./framework/Platform/FeedRevisitConfig";
import { adc } from "./framework/Platform/ADController";

const { ccclass, property } = _decorator;

type JuggleState = "ready" | "playing" | "paused" | "result";
type JuggleLevel = 1 | 2;

const DESIGN_WIDTH = 750;
const DESIGN_HEIGHT = 1334;
// Fill the taller UI reference without changing the original playfield physics.
const SCREEN_REFERENCE_HEIGHT = 1624;
const BALL_RADIUS = 28;
const PADDLE_Y = -390;
const PADDLE_HALF_WIDTH = 112;
const PLAY_LEFT = -342;
const PLAY_RIGHT = 342;
const MISS_Y = -650;
const GRAVITY = -1950;
const PADDLE_HIT_HEIGHT = 54;
const BOUNCE_HEIGHT_SCALE = 0.85;
const BOUNCE_VELOCITY_SCALE = Math.sqrt(BOUNCE_HEIGHT_SCALE);
const BASE_SPEED_MULTIPLIER = 1.26;
const LEVEL_SPEED_RAMPS: Record<
  JuggleLevel,
  { startScore: number; bonusPerHit: number; maxBonus: number }
> = {
  1: { startScore: 5, bonusPerHit: 0.02, maxBonus: 0.5 },
  2: { startScore: 5, bonusPerHit: 0.03, maxBonus: 0.6 },
};
const MIN_HORIZONTAL_SPEED = 175;
const MAX_HORIZONTAL_SPEED = 680;
const RANDOM_LATERAL_IMPULSE = 75;
const VERTICAL_FORCE_VARIATION = 0.04;
const LEVEL_TARGET_SCORES: Record<JuggleLevel, number> = {
  1: 50,
  2: 50,
};
const TOP_DROP_Y = DESIGN_HEIGHT * 0.5 + BALL_RADIUS + 52;
const TOP_DROP_INITIAL_SPEED = -260;
const READY_COUNTDOWN_STEPS = 3;
const READY_COUNTDOWN_INTERVAL = 0.5;
const DEG = 180 / Math.PI;

/**
 * 视频参考版的颠球挑战。
 * 核心节点全部放在 BouncingBallGameScene.scene，方便在编辑器中微调排版。
 */
@ccclass("juggleBallGameScene")
export class juggleBallGameScene extends Component {
  @property(Node)
  sceneLevel2Background: Node | null = null;

  @property(Node)
  sceneHeaderPanel: Node | null = null;

  @property(Node)
  sceneGoalPanel: Node | null = null;

  @property(Node)
  scenePaddle: Node | null = null;

  @property(Node)
  sceneBall: Node | null = null;

  @property(Node)
  sceneBallTrail: Node | null = null;

  @property(Node)
  sceneMoveHint: Node | null = null;

  @property(Label)
  sceneLevelLabel: Label | null = null;

  @property(Label)
  sceneGoalLabel: Label | null = null;

  @property(Label)
  sceneChanceLabel: Label | null = null;

  @property(Label)
  sceneScoreLabel: Label | null = null;

  @property(Label)
  sceneStatusLabel: Label | null = null;

  @property(Node)
  sceneReadyArrow: Node | null = null;

  @property(Button)
  sceneBackButton: Button | null = null;

  @property(Button)
  sceneSlowdownButton: Button | null = null;

  @property(Button)
  sceneExtraChanceButton: Button | null = null;

  @property(Node)
  sceneResultOverlay: Node | null = null;

  @property(Node)
  sceneResultPanel: Node | null = null;

  @property(Label)
  sceneResultTitle: Label | null = null;

  @property(Label)
  sceneResultDetail: Label | null = null;

  @property(Button)
  sceneResultActionButton: Button | null = null;

  @property(Label)
  sceneResultActionLabel: Label | null = null;

  @property(Button)
  sceneResultHomeButton: Button | null = null;

  @property(Node)
  scenePauseOverlay: Node | null = null;

  @property(Button)
  sceneContinueButton: Button | null = null;

  @property(Button)
  sceneRestartButton: Button | null = null;

  @property(Button)
  sceneExitButton: Button | null = null;

  private state: JuggleState = "ready";
  private score = 0;
  /** 额外重玩次数；首次挑战本身不计入。 */
  private chances = 0;
  private speedMultiplier = BASE_SPEED_MULTIPLIER;
  private ballPosition = new Vec3();
  private ballVelocity = new Vec3();
  private paddleX = 0;
  private targetPaddleX = 0;
  private isDragging = false;
  private adInFlight = false;
  private appHidden = false;
  private leaving = false;
  private feedMode = false;
  private feedEntered = false;
  private feedExited = false;
  private feedAudioForeground = false;
  private feedAudioGestureRecovered = false;
  private feedInterstitialScheduled = false;
  private feedExperienceFinished = false;
  private nativeTouchApi: any | null = null;
  private nativeTouchBound = false;
  private resultSucceeded = false;
  private artworkReadyPromise: Promise<void> | null = null;
  private currentLevel: JuggleLevel = 1;
  private pendingTopDrop = false;
  private readyTriangleCount = 0;
  private menuPaused = false;
  private stateBeforePause: "ready" | "playing" = "ready";
  private pauseHud: Array<{ node: Node; active: boolean }> = [];

  protected onLoad(): void {
    view.setDesignResolutionSize(DESIGN_WIDTH, SCREEN_REFERENCE_HEIGHT, ResolutionPolicy.FIXED_WIDTH);
    FeedAcquisitionService.init();
    this.feedMode = FeedAcquisitionService.isActive();
    this.currentLevel = this.resolveEntryLevel();
    this.buildEditorNodesIfNeeded();
    this.ensureLevelSpecificNodes();
    this.fitBackgroundsToCanvas();
    this.bindEvents();
    this.drawSceneArtwork();
    this.applyLevelPresentation();
    this.artworkReadyPromise = this.loadArtwork();
    if (this.sceneResultOverlay) this.sceneResultOverlay.active = false;
    if (this.scenePauseOverlay) this.scenePauseOverlay.active = false;
  }

  protected start(): void {
    AudioManager.setSoundEvent();
    if (this.feedMode) {
      FeedAcquisitionService.addListener(this.onFeedStateChanged);
      this.node.on(Node.EventType.TOUCH_START, this.onFeedFallbackTouch, this, true);
      this.bindNativeFeedTouchFallback();
    } else {
      AudioManager.playMusic(soundName.getUserBgm);
    }
    this.startChallenge();
    if (this.feedMode) {
      console.log(`[JuggleFeed] 场景已启动: contentId=${FeedAcquisitionService.getContentId()}, artwork=${this.artworkReadyPromise ? "fallback-loading" : "scene-ready"}`);
    }
    // Like the other feed games, an authored scene is ready without another
    // bundle.load round trip. Only legacy/generated nodes need the fallback.
    if (this.artworkReadyPromise) {
      void this.artworkReadyPromise.then(() => this.onSceneArtworkReady());
    } else this.onSceneArtworkReady();
  }

  protected update(deltaTime: number): void {
    if (this.menuPaused || this.leaving) return;
    if (this.feedMode && this.feedExited) return;
    const dt = Math.min(0.035, Math.max(0, deltaTime));
    this.updatePaddle(dt);
    if (this.state === "playing") {
      if (this.feedMode && !this.feedEntered) {
        this.updateFeedPreviewBall(dt);
      } else {
        this.updateBall(dt);
      }
    }
  }

  protected onDestroy(): void {
    this.unscheduleAllCallbacks();
    director.getScheduler().resumeTarget(this);
    adc.cancelFeedEntryInterstitial();
    FeedAcquisitionService.removeListener(this.onFeedStateChanged);
    if (this.feedMode && !this.feedExperienceFinished) {
      this.feedExperienceFinished = true;
      FeedAcquisitionService.completeSession();
    }
    game.off(Game.EVENT_HIDE, this.onGameHide, this);
    game.off(Game.EVENT_SHOW, this.onGameShow, this);
    input.off(Input.EventType.TOUCH_START, this.onTouchStart, this);
    input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
    input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    input.off(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    for (const [button, callback] of this.buttonActions()) {
      this.safeNodeOff(button?.node, Button.EventType.CLICK, callback);
    }
    this.safeNodeOff(this.node, Node.EventType.TOUCH_START, this.onFeedFallbackTouch, true);
    this.unbindNativeFeedTouchFallback();
  }

  private safeNodeOff(node: Node | null | undefined, event: string, callback: () => void, useCapture = false): void {
    if (!node || !isValid(node, true)) return;
    try {
      node.off(event, callback, this, useCapture);
    } catch {
      // Parent-driven destruction can clear the event processor before onDestroy,
      // while isValid still returns true for this node.
    }
  }

  private buttonActions(): Array<[Button | null, () => void]> {
    return [
      [this.sceneBackButton, this.openPauseMenu],
      [this.sceneSlowdownButton, this.onSlowdownPressed],
      [this.sceneExtraChanceButton, this.onExtraChancePressed],
      [this.sceneResultActionButton, this.onResultAction],
      [this.sceneResultHomeButton, this.onResultRevive],
      [this.sceneContinueButton, this.continueFromPause],
      [this.sceneRestartButton, this.restartFromPause],
      [this.sceneExitButton, this.returnToMain],
    ];
  }

  private bindEvents(): void {
    for (const [button, callback] of this.buttonActions()) {
      button?.node?.on(Button.EventType.CLICK, callback, this);
    }
    game.on(Game.EVENT_HIDE, this.onGameHide, this);
    game.on(Game.EVENT_SHOW, this.onGameShow, this);
    input.on(Input.EventType.TOUCH_START, this.onTouchStart, this);
    input.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
    input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    input.on(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
  }

  /** 场景初次导入时也能直接运行；所有节点名称与层级保持稳定，方便后续在编辑器中固化和调整。 */
  private buildEditorNodesIfNeeded(): void {
    if (this.scenePaddle?.isValid) return;
    const root = this.node;

    const background = this.createVisualNode("JuggleBackground", root, 0, 0, 750, 1334, true);
    const backgroundGraphics = background.getComponent(Graphics);
    if (backgroundGraphics) {
      backgroundGraphics.fillColor = new Color(45, 194, 242, 255);
      backgroundGraphics.rect(-375, -667, 750, 1334);
      backgroundGraphics.fill();
    }
    background.addComponent(Sprite);

    this.sceneHeaderPanel = this.createVisualNode("HeaderPanel", root, 0, 535, 480, 128, false);
    this.sceneHeaderPanel.addComponent(Sprite);
    this.sceneGoalPanel = this.createVisualNode("GoalPanel", root, -300, 428, 130, 100, true);
    this.sceneLevelLabel = this.createLabel(
      "LevelLabel",
      root,
      0,
      537,
      430,
      70,
      42,
      new Color(82, 48, 28, 255),
      "",
    );
    this.sceneGoalLabel = this.createLabel(
      "GoalLabel",
      root,
      -300,
      428,
      118,
      88,
      35,
      Color.WHITE,
      `目标\n${LEVEL_TARGET_SCORES[1]}`,
    );
    this.sceneChanceLabel = this.createLabel("ChanceLabel", root, 0, 480, 180, 38, 25, new Color(119, 74, 24, 255), "次数：0次");
    this.sceneChanceLabel.node.active = false;

    const back = this.createVisualNode("BackButton", root, -329, 535, 82, 82, false);
    back.addComponent(Sprite);
    this.sceneBackButton = back.addComponent(Button);
    this.sceneBackButton.transition = Button.Transition.SCALE;
    this.sceneBackButton.zoomScale = 1.06;

    this.sceneScoreLabel = this.createLabel("ScoreLabel", root, 0, 195, 300, 170, 132, new Color(209, 153, 33, 255), "0");
    this.sceneStatusLabel = this.createLabel("StatusLabel", root, 0, 95, 260, 58, 42, new Color(209, 153, 33, 255), "准备");

    this.sceneBallTrail = this.createVisualNode("BallTrail", root, 0, PADDLE_Y + 150, 100, 42, true);
    this.sceneBall = this.createVisualNode("Ball", root, 0, PADDLE_Y + 150, 70, 70, true);
    this.scenePaddle = this.createVisualNode("MushroomPaddle", root, 0, PADDLE_Y, 270, 162, false);
    this.scenePaddle.addComponent(Sprite);
    this.sceneMoveHint = this.createLabel("MoveHint", root, 0, PADDLE_Y + 8, 320, 60, 60, new Color(245, 202, 55, 255), "‹      ›").node;

    this.sceneSlowdownButton = this.createRewardImageButton("SlowdownButton", root, -100, -555, "降速");
    this.sceneExtraChanceButton = this.createRewardImageButton("ExtraChanceButton", root, 100, -555, "次数+3");

    const resultSize = view.getVisibleSize();
    this.sceneResultOverlay = this.createVisualNode("ResultOverlay", root, 0, 0, resultSize.width, resultSize.height, true);
    const overlayGraphics = this.sceneResultOverlay.getComponent(Graphics);
    if (overlayGraphics) {
      overlayGraphics.fillColor = new Color(13, 50, 78, 175);
      overlayGraphics.rect(-resultSize.width / 2, -resultSize.height / 2, resultSize.width, resultSize.height);
      overlayGraphics.fill();
    }
    this.sceneResultPanel = this.createVisualNode("ResultPanel", this.sceneResultOverlay, 0, 0, resultSize.width, resultSize.height, false);
    this.sceneResultTitle = this.createLabel("ResultTitle", this.sceneResultPanel, 0, 400, 650, 110, 76, new Color(255, 235, 155, 255), "挑战成功");
    this.sceneResultDetail = this.createLabel(
      "ResultDetail",
      this.sceneResultPanel,
      0,
      150,
      650,
      160,
      36,
      new Color(255, 255, 255, 255),
      `目标达成\n本次颠球：${LEVEL_TARGET_SCORES[1]}`,
    );
    const resultAction = this.createActionButton("ResultActionButton", this.sceneResultPanel, 0, -445, 340, 94, "再玩一次", 31);
    this.sceneResultActionButton = resultAction.button;
    this.sceneResultActionLabel = resultAction.label;
    this.sceneResultHomeButton = this.createActionButton("ResultHomeButton", this.sceneResultPanel, 0, -300, 340, 94, "复活", 31).button;
  }

  /** 兼容旧场景资源；正式节点已经固化在编辑器场景中。 */
  private ensureLevelSpecificNodes(): void {
    if (!this.sceneLevel2Background?.isValid) {
      this.sceneLevel2Background = this.node.getChildByName("Level2Background");
    }
    if (!this.sceneLevel2Background?.isValid) {
      this.sceneLevel2Background = this.createVisualNode(
        "Level2Background",
        this.node,
        0,
        0,
        DESIGN_WIDTH,
        DESIGN_HEIGHT,
        false,
      );
      this.sceneLevel2Background.addComponent(Sprite);
      const level1Background = this.node.getChildByName("JuggleBackground");
      this.sceneLevel2Background.setSiblingIndex((level1Background?.getSiblingIndex() ?? 0) + 1);
    }

    if (!this.sceneReadyArrow?.isValid) {
      this.sceneReadyArrow = this.node.getChildByName("ReadyArrow");
    }
    if (!this.sceneReadyArrow?.isValid) {
      const arrowLabel = this.createLabel(
        "ReadyArrow",
        this.node,
        0,
        350,
        90,
        110,
        34,
        new Color(209, 153, 33, 255),
        "▼\n▼\n▼",
      );
      arrowLabel.lineHeight = 30;
      this.sceneReadyArrow = arrowLabel.node;
      const statusSibling = this.sceneStatusLabel?.node?.getSiblingIndex() ?? 0;
      this.sceneReadyArrow.setSiblingIndex(statusSibling + 1);
    }
  }

  private resolveEntryLevel(): JuggleLevel {
    if (!this.feedMode || !FEED_JUGGLE_LEVEL2_CONTENT_ID) return 1;
    const contentId = String(FeedAcquisitionService.getContentId() || "").trim();
    return contentId === FEED_JUGGLE_LEVEL2_CONTENT_ID ? 2 : 1;
  }

  private fitBackgroundsToCanvas(): void {
    const size = view.getVisibleSize();
    for (const background of [this.node.getChildByName("JuggleBackground"), this.sceneLevel2Background]) {
      if (!background?.isValid) continue;
      background.setPosition(0, 0, 0);
      background.setScale(1, 1, 1);
      background.getComponent(UITransform)?.setContentSize(size.width, size.height);
      const sprite = background.getComponent(Sprite);
      if (sprite) sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      const widget = background.getComponent(Widget) ?? background.addComponent(Widget);
      widget.alignMode = Widget.AlignMode.ON_WINDOW_RESIZE;
      widget.isAlignHorizontalCenter = false;
      widget.isAlignVerticalCenter = false;
      widget.isAlignLeft = widget.isAlignRight = widget.isAlignTop = widget.isAlignBottom = true;
      widget.isAbsoluteLeft = widget.isAbsoluteRight = widget.isAbsoluteTop = widget.isAbsoluteBottom = true;
      widget.left = widget.right = widget.top = widget.bottom = 0;
      widget.updateAlignment();
    }
  }

  /** 广告按当前关卡打点，支持主页顺序通关及推荐流直接进入第二关。 */
  public get adAnalyticsFeedType(): string {
    return this.currentLevel === 2 ? "乒乓球第二关" : "乒乓球第一关";
  }

  private applyLevelPresentation(): void {
    const level1Background = this.node.getChildByName("JuggleBackground");
    if (level1Background) level1Background.active = this.currentLevel === 1;
    if (this.sceneLevel2Background) this.sceneLevel2Background.active = this.currentLevel === 2;
    this.drawBall(this.getGraphics(this.sceneBall));
  }

  private getCurrentBackground(): Node | null {
    return this.currentLevel === 2
      ? this.sceneLevel2Background
      : this.node.getChildByName("JuggleBackground");
  }

  private getCurrentTargetScore(): number {
    return LEVEL_TARGET_SCORES[this.currentLevel];
  }

  private createVisualNode(
    name: string,
    parent: Node,
    x: number,
    y: number,
    width: number,
    height: number,
    withGraphics: boolean,
  ): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.parent = parent;
    node.setPosition(x, y, 0);
    node.addComponent(UITransform).setContentSize(width, height);
    if (withGraphics) node.addComponent(Graphics);
    return node;
  }

  private createLabel(
    name: string,
    parent: Node,
    x: number,
    y: number,
    width: number,
    height: number,
    size: number,
    color: Color,
    text: string,
  ): Label {
    const node = this.createVisualNode(name, parent, x, y, width, height, false);
    const label = node.addComponent(Label);
    label.string = text;
    label.fontSize = size;
    label.lineHeight = Math.round(size * 1.08);
    label.color = color;
    label.horizontalAlign = HorizontalTextAlignment.CENTER;
    label.verticalAlign = VerticalTextAlignment.CENTER;
    label.isBold = true;
    return label;
  }

  private createActionButton(
    name: string,
    parent: Node,
    x: number,
    y: number,
    width: number,
    height: number,
    text: string,
    fontSize: number,
  ): { button: Button; label: Label } {
    const node = this.createVisualNode(name, parent, x, y, width, height, true);
    const button = node.addComponent(Button);
    button.transition = Button.Transition.SCALE;
    button.zoomScale = 1.06;
    const label = this.createLabel("Label", node, 0, -4, width - 12, height - 8, fontSize, Color.WHITE, text);
    return { button, label };
  }

  private createRewardImageButton(name: string, parent: Node, x: number, y: number, text: string): Button {
    const node = this.createVisualNode(name, parent, x, y, 128, 128, false);
    node.addComponent(Sprite);
    const button = node.addComponent(Button);
    button.transition = Button.Transition.SCALE;
    button.zoomScale = 1.06;

    const label = this.createLabel("Label", node, 0, -39, 116, 38, 25, Color.WHITE, text);
    label.enableOutline = true;
    label.outlineColor = new Color(91, 54, 29, 255);
    label.outlineWidth = 3;

    const adBadge = this.createVisualNode("AdBadge", node, 44, 43, 18, 20, false);
    adBadge.addComponent(Sprite);
    adBadge.addComponent(UIOpacity).opacity = 150;
    return button;
  }

  private loadArtwork(): Promise<void> | null {
    const entries: Array<[Node | null | undefined, string]> = [
      [this.node.getChildByName("JuggleBackground"), "juggleBallGame/sky-background/spriteFrame"],
      // Level2Background 的 SpriteFrame 已固化在场景中，避免编辑器预览时重复请求
      // 尚未刷新路径表的 res bundle 并产生 “Bundle doesn't contain” 报错。
      [this.sceneHeaderPanel, "juggleBallGame/title-plaque/spriteFrame"],
      [this.sceneBackButton?.node, "juggleBallGame/back-button/spriteFrame"],
      [this.scenePaddle, "juggleBallGame/mushroom-paddle/spriteFrame"],
      [this.sceneSlowdownButton?.node, "juggleBallGame/slowdown-button/spriteFrame"],
      [this.sceneExtraChanceButton?.node, "juggleBallGame/extra-chance-button/spriteFrame"],
    ];

    const missingArtwork = entries.filter(([node]) => {
      const sprite = node?.getComponent(Sprite);
      return !!sprite && !sprite.spriteFrame?.isValid;
    });
    if (missingArtwork.length === 0) return null;
    if (this.feedMode) {
      console.warn("[JuggleFeed] 场景图片缺失，启用旧场景补载", missingArtwork.map(([node, path]) => `${node?.name}:${path}`));
    }
    return Promise.all(missingArtwork.map(([node, path]) => this.loadSprite(node, path)))
      .then(() => undefined);
  }

  private onSceneArtworkReady(): void {
    if (!isValid(this.node, true) || this.leaving) return;
    adc.onEnterGame(this.node);
    if (this.feedMode) {
      void this.reportFeedSceneReady().catch(error => {
        console.error("[JuggleFeed] 推荐流就绪上报异常", error);
      });
    }
  }

  private async reportFeedSceneReady(): Promise<void> {
    if (!isValid(this.node, true) || !this.feedMode || this.leaving) return;
    const background = this.getCurrentBackground();
    console.log("[JuggleFeed] 初始画面已准备，开始等待稳定渲染");
    const reported = await FeedAcquisitionService.reportSceneReadyAfterStableRender({
      owner: this.node,
      requiredVisibleNodes: [background, this.scenePaddle, this.sceneBall],
      stableFrameCount: 3,
      surfaceDelayMs: 180,
      // The host may send feedEnter before start(), leaving the first ball in
      // its launch delay. A rendered ready state must still report 7001.
      isReady: () => !this.leaving && !this.feedExited,
    });
    if (isValid(this.node, true) && this.feedMode && !this.leaving) {
      console.log(`[JuggleFeed] 稳定渲染检查结束: reported=${reported}, entered=${this.feedEntered}, exited=${this.feedExited}`);
    }
  }

  private async loadSprite(node: Node | null | undefined, path: string): Promise<void> {
    const sprite = node?.getComponent(Sprite);
    if (!sprite || sprite.spriteFrame?.isValid) return;
    try {
      const frame = await ResourceManager.ins.loadBundleAsset("res", path, SpriteFrame);
      if (!node?.isValid) return;
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.spriteFrame = frame;
    } catch (err) {
      console.warn(`[juggleBallGameScene] 图片加载失败: ${path}`, err);
    }
  }

  private startChallenge(): void {
    this.closePauseMenu();
    this.unschedule(this.launchBall);
    this.unschedule(this.tickReadyCountdown);
    this.pendingTopDrop = false;
    this.readyTriangleCount = 0;
    this.score = 0;
    this.chances = 0;
    this.resultSucceeded = false;
    this.speedMultiplier = BASE_SPEED_MULTIPLIER;
    this.paddleX = 0;
    this.targetPaddleX = 0;
    if (this.sceneResultOverlay) this.sceneResultOverlay.active = false;
    const isFeedPreview = this.feedMode && !this.feedEntered && !this.feedExited;
    if (isFeedPreview) {
      // 推荐流预览直接展示真实下落与回弹；正式进入前保持纯竖直运动，不计分、不扣次数。
      this.state = "playing";
      this.ballPosition.set(0, 230, 0);
      this.ballVelocity.set(0, -260, 0);
    } else {
      this.state = "ready";
      this.ballPosition.set(0, PADDLE_Y + PADDLE_HIT_HEIGHT + BALL_RADIUS + 24, 0);
      this.ballVelocity.set(0, 0, 0);
    }
    this.renderBall();
    this.renderPaddle();
    if (isFeedPreview) this.updateLabels("");
    else {
      // 首次进入、下一关和重新挑战保持原来的快速开局，不显示复活倒计时。
      this.updateLabels("");
      this.scheduleOnce(this.launchBall, 0.7);
    }
  }

  /** 仅复活时显示三个三角形，总计 1.5 秒，每 0.5 秒从下方消失一个。 */
  private beginReadyCountdown(): void {
    this.unschedule(this.launchBall);
    this.unschedule(this.tickReadyCountdown);
    this.state = "ready";
    this.readyTriangleCount = READY_COUNTDOWN_STEPS;
    this.updateLabels("准备");
    // Cocos 对正在执行的同一回调再次 scheduleOnce 会忽略重复注册，
    // 因此在这里一次注册完整的三次倒计时。
    this.schedule(
      this.tickReadyCountdown,
      READY_COUNTDOWN_INTERVAL,
      READY_COUNTDOWN_STEPS - 1,
    );
  }

  private readonly tickReadyCountdown = (): void => {
    if (this.leaving || this.state !== "ready") return;
    this.readyTriangleCount = Math.max(0, this.readyTriangleCount - 1);
    this.updateLabels("准备");
    if (this.readyTriangleCount <= 0) {
      this.launchBall();
    }
  };

  private launchBall = (): void => {
    if (this.leaving || this.state !== "ready" || !this.isFeedInteractionEnabled()) return;

    if (this.pendingTopDrop) {
      this.pendingTopDrop = false;
      this.ballPosition.set(this.paddleX, TOP_DROP_Y, 0);
      this.ballVelocity.set(0, TOP_DROP_INITIAL_SPEED, 0);
      this.state = "playing";
      this.updateLabels("");
      this.renderBall();
      return;
    }

    const direction = this.score % 2 === 0 ? 1 : -1;
    this.ballPosition.set(
      this.paddleX + direction * 28,
      PADDLE_Y + PADDLE_HIT_HEIGHT + BALL_RADIUS + 18,
      0,
    );
    this.ballVelocity.set(
      direction * (290 + this.score * 9),
      (1260 + Math.min(this.score * 12, 360)) * BOUNCE_VELOCITY_SCALE,
      0,
    );
    this.state = "playing";
    this.updateLabels("");
    this.renderBall();
  };

  private updatePaddle(dt: number): void {
    this.paddleX += (this.targetPaddleX - this.paddleX) * Math.min(1, dt * 17);
    this.renderPaddle();
  }

  private updateBall(dt: number): void {
    const speed = this.getGameplaySpeedMultiplier();
    this.ballVelocity.y += GRAVITY * speed * dt;
    this.ballPosition.x += this.ballVelocity.x * speed * dt;
    this.ballPosition.y += this.ballVelocity.y * speed * dt;

    if (this.ballPosition.x <= PLAY_LEFT + BALL_RADIUS) {
      this.ballPosition.x = PLAY_LEFT + BALL_RADIUS;
      this.ballVelocity.x = Math.abs(this.ballVelocity.x);
    } else if (this.ballPosition.x >= PLAY_RIGHT - BALL_RADIUS) {
      this.ballPosition.x = PLAY_RIGHT - BALL_RADIUS;
      this.ballVelocity.x = -Math.abs(this.ballVelocity.x);
    }

    const paddleTop = PADDLE_Y + PADDLE_HIT_HEIGHT;
    const isDescending = this.ballVelocity.y < 0;
    const isAtPaddleHeight =
      this.ballPosition.y - BALL_RADIUS <= paddleTop && this.ballPosition.y > PADDLE_Y - 18;
    const isOnPaddle = Math.abs(this.ballPosition.x - this.paddleX) <= PADDLE_HALF_WIDTH;
    if (isDescending && isAtPaddleHeight && isOnPaddle) {
      this.bounceBall();
    } else if (this.ballPosition.y < MISS_Y) {
      this.handleMiss();
    }

    this.renderBall();
  }

  /** 两关都在第 5 次后提速；第二关的单次增幅和最高增幅更高。 */
  private getGameplaySpeedMultiplier(): number {
    const ramp = LEVEL_SPEED_RAMPS[this.currentLevel];
    const rampHits = Math.max(0, this.score - ramp.startScore);
    const scoreBonus = Math.min(ramp.maxBonus, rampHits * ramp.bonusPerHit);
    return this.speedMultiplier * (1 + scoreBonus);
  }

  /** 推荐流卡片预览：使用同一套重力参数真实弹跳，但不产生横向角度或玩法结算。 */
  private updateFeedPreviewBall(dt: number): void {
    const speed = this.speedMultiplier;
    this.ballVelocity.x = 0;
    this.ballPosition.x = this.paddleX;
    this.ballVelocity.y += GRAVITY * speed * dt;
    this.ballPosition.y += this.ballVelocity.y * speed * dt;

    const paddleTop = PADDLE_Y + PADDLE_HIT_HEIGHT;
    const isDescending = this.ballVelocity.y < 0;
    const isAtPaddleHeight =
      this.ballPosition.y - BALL_RADIUS <= paddleTop && this.ballPosition.y > PADDLE_Y - 18;
    if (isDescending && isAtPaddleHeight) {
      this.ballPosition.y = paddleTop + BALL_RADIUS;
      this.ballVelocity.y = 1260 * BOUNCE_VELOCITY_SCALE;
    } else if (this.ballPosition.y < MISS_Y) {
      // 极端掉帧时直接恢复到预览下落状态，避免卡片里永久丢球。
      this.ballPosition.set(this.paddleX, 230, 0);
      this.ballVelocity.set(0, -260, 0);
    }

    this.renderBall();
  }

  private bounceBall(): void {
    this.score += 1;
    const offset = (this.ballPosition.x - this.paddleX) / PADDLE_HALF_WIDTH;
    const verticalVariation = 1 + (Math.random() * 2 - 1) * VERTICAL_FORCE_VARIATION;
    const riseSpeed =
      (1260 + Math.min(this.score * 20, 360)) *
      BOUNCE_VELOCITY_SCALE *
      verticalVariation;
    const lateralImpulse = (Math.random() * 2 - 1) * RANDOM_LATERAL_IMPULSE;
    const previousHorizontalSpeed = this.ballVelocity.x;
    let nextHorizontalSpeed = previousHorizontalSpeed + offset * 360 + lateralImpulse;

    // 只在球拍接触瞬间施加轻微扰动；若横向速度几乎被抵消，保留一个自然的最低侧向速度。
    if (Math.abs(nextHorizontalSpeed) < MIN_HORIZONTAL_SPEED) {
      const preferredDirection =
        Math.abs(offset) > 0.08
          ? Math.sign(offset)
          : Math.sign(previousHorizontalSpeed || lateralImpulse || (Math.random() - 0.5));
      nextHorizontalSpeed = preferredDirection * (MIN_HORIZONTAL_SPEED + Math.random() * 25);
    }

    this.ballPosition.y = PADDLE_Y + PADDLE_HIT_HEIGHT + BALL_RADIUS;
    this.ballVelocity.y = riseSpeed;
    this.ballVelocity.x = Math.max(
      -MAX_HORIZONTAL_SPEED,
      Math.min(MAX_HORIZONTAL_SPEED, nextHorizontalSpeed),
    );
    AudioManager.playEffect(soundName.pingPongHit);
    if (!this.appHidden) SdkUtils.vibrateShort();
    this.pulsePaddle();
    this.updateLabels("");

    if (this.score >= this.getCurrentTargetScore()) {
      this.state = "result";
      this.scheduleOnce(() => this.showResult(true, "目标达成，颠球高手！"), 0.45);
    }
  }

  private handleMiss(): void {
    AudioManager.playEffect(soundName.fail);
    if (this.chances <= 0) {
      this.state = "result";
      this.showResult(false, "再接住几次，就能完成挑战！");
      return;
    }

    this.chances -= 1;
    this.prepareTopDropRevive();
  }

  /** 复活后先显示准备提示，再让球从屏幕上方自然落入画面。 */
  private prepareTopDropRevive(): void {
    this.unschedule(this.launchBall);
    this.unschedule(this.tickReadyCountdown);
    this.pendingTopDrop = true;
    this.state = "ready";
    this.ballPosition.set(this.paddleX, TOP_DROP_Y, 0);
    this.ballVelocity.set(0, 0, 0);
    this.renderBall();
    this.beginReadyCountdown();
  }

  private onTouchStart(event: EventTouch): void {
    this.activateFeedFromGesture();
    if (
      !this.isFeedInteractionEnabled() ||
      (this.state !== "ready" && this.state !== "playing") ||
      this.adInFlight
    ) return;
    this.isDragging = true;
    this.movePaddleFromTouch(event);
  }

  private onTouchMove(event: EventTouch): void {
    // 抖音推荐流正式进入时，宿主有可能消费首个 TOUCH_START，
    // Cocos 真机侧只收到后续 TOUCH_MOVE。移动事件也要能够激活 Feed
    // 并补建拖动状态，否则必须切到后台再回来后球拍才可操作。
    this.activateFeedFromGesture();
    if (
      !this.isFeedInteractionEnabled() ||
      (this.state !== "ready" && this.state !== "playing") ||
      this.adInFlight
    ) return;
    if (!this.isDragging) this.isDragging = true;
    this.movePaddleFromTouch(event);
  }

  private onTouchEnd(): void {
    this.isDragging = false;
  }

  private movePaddleFromTouch(event: EventTouch): void {
    const location = event.getUILocation();
    const visibleSize = view.getVisibleSize();
    const normalizedX = visibleSize.width > 0 ? location.x / visibleSize.width : 0.5;
    this.movePaddleFromNormalizedX(normalizedX);
  }

  private movePaddleFromNormalizedX(normalizedX: number): void {
    const x = (normalizedX - 0.5) * DESIGN_WIDTH;
    this.targetPaddleX = Math.max(-252, Math.min(252, x));
  }

  /**
   * 推荐流直玩会异步重绑游戏 Surface，部分真机会令 Cocos 的 input 监听失效，
   * 因此直接监听抖音小游戏原生触摸作为兜底。普通入口不注册这组监听。
   */
  private bindNativeFeedTouchFallback(): void {
    if (!this.feedMode || this.nativeTouchBound) return;
    try {
      const api = typeof tt !== "undefined" ? tt : null;
      if (
        !api ||
        typeof api.onTouchStart !== "function" ||
        typeof api.onTouchMove !== "function" ||
        typeof api.onTouchEnd !== "function"
      ) {
        return;
      }
      api.onTouchStart(this.onNativeTouchStart);
      api.onTouchMove(this.onNativeTouchMove);
      api.onTouchEnd(this.onNativeTouchEnd);
      if (typeof api.onTouchCancel === "function") {
        api.onTouchCancel(this.onNativeTouchEnd);
      }
      this.nativeTouchApi = api;
      this.nativeTouchBound = true;
      console.log("[juggleBallGameScene] 推荐流原生触摸兜底已启用");
    } catch (err) {
      console.warn("[juggleBallGameScene] 推荐流原生触摸兜底注册失败", err);
    }
  }

  private unbindNativeFeedTouchFallback(): void {
    if (!this.nativeTouchBound || !this.nativeTouchApi) return;
    const api = this.nativeTouchApi;
    try {
      api.offTouchStart?.(this.onNativeTouchStart);
      api.offTouchMove?.(this.onNativeTouchMove);
      api.offTouchEnd?.(this.onNativeTouchEnd);
      api.offTouchCancel?.(this.onNativeTouchEnd);
    } catch (err) {
      console.warn("[juggleBallGameScene] 推荐流原生触摸兜底解绑失败", err);
    }
    this.nativeTouchApi = null;
    this.nativeTouchBound = false;
  }

  private readonly onNativeTouchStart = (event: any): void => {
    const wasEntered = FeedAcquisitionService.getState().entered;
    this.activateFeedFromGesture();
    if (
      !this.isFeedInteractionEnabled() ||
      (this.state !== "ready" && this.state !== "playing") ||
      this.adInFlight
    ) return;
    this.isDragging = true;
    // 点击“立即去玩”本身只负责进入，避免把入口按钮的横坐标当成拖球拍操作。
    if (wasEntered) this.movePaddleFromNativeTouch(event);
  };

  private readonly onNativeTouchMove = (event: any): void => {
    this.activateFeedFromGesture();
    if (
      !this.isFeedInteractionEnabled() ||
      (this.state !== "ready" && this.state !== "playing") ||
      this.adInFlight
    ) return;
    this.isDragging = true;
    this.movePaddleFromNativeTouch(event);
  };

  private readonly onNativeTouchEnd = (): void => {
    this.isDragging = false;
  };

  private movePaddleFromNativeTouch(event: any): void {
    const touch = event?.touches?.[0] ?? event?.changedTouches?.[0];
    const rawX = Number(touch?.clientX ?? touch?.pageX ?? touch?.x);
    if (!Number.isFinite(rawX)) return;

    let windowWidth = 0;
    try {
      const systemInfo = this.nativeTouchApi?.getSystemInfoSync?.();
      windowWidth = Number(systemInfo?.windowWidth ?? systemInfo?.screenWidth ?? 0);
    } catch {
      // 系统信息不可用时使用 Cocos 当前可见宽度。
    }
    if (!(windowWidth > 0)) windowWidth = view.getVisibleSize().width;
    if (!(windowWidth > 0)) return;
    const normalizedX = Math.max(0, Math.min(1, rawX / windowWidth));
    this.movePaddleFromNormalizedX(normalizedX);
  }

  private async onSlowdownPressed(): Promise<void> {
    await this.runRewardAction(this.sceneSlowdownButton, () => {
      this.speedMultiplier *= 0.72;
      this.showDouyinToast("球速已降低");
    });
  }

  private async onExtraChancePressed(): Promise<void> {
    await this.runRewardAction(this.sceneExtraChanceButton, () => {
      this.chances += 3;
      this.updateLabels("");
      this.showDouyinToast("次数 +3");
    });
  }

  private async runRewardAction(button: Button | null, onRewarded: () => void): Promise<void> {
    if (
      !this.isFeedInteractionEnabled() ||
      this.state !== "playing" ||
      this.adInFlight ||
      !button?.interactable
    ) return;
    AudioManager.playEffect(soundName.buttonClick);
    this.adInFlight = true;
    this.state = "paused";
    button.interactable = false;
    const rewarded = await SdkUtils.showRewardedVideo();
    if (!this.node?.isValid || this.leaving) return;

    this.adInFlight = false;
    button.interactable = true;
    if (rewarded) {
      onRewarded();
      if (this.state === "paused") this.state = "playing";
      return;
    }
    this.state = "playing";
    this.showDouyinToast("完整看完广告才能获得奖励");
  }

  private showResult(success: boolean, detail: string): void {
    if (this.leaving) return;
    this.state = "result";
    this.resultSucceeded = success;
    if (this.sceneResultOverlay) this.sceneResultOverlay.active = true;
    if (this.sceneResultHomeButton?.node) this.sceneResultHomeButton.node.active = !success;
    if (this.sceneResultPanel) {
      this.sceneResultPanel.setScale(1, 1, 1);
    }
    if (this.sceneResultTitle) {
      this.sceneResultTitle.string = success ? "挑战成功" : "挑战失败";
      this.sceneResultTitle.color = success ? new Color(255, 232, 153, 255) : new Color(255, 255, 255, 255);
    }
    if (this.sceneResultDetail) this.sceneResultDetail.string = `${detail}\n本次颠球：${this.score}`;
    if (this.sceneResultActionLabel) {
      this.sceneResultActionLabel.string =
        success && this.currentLevel === 1
          ? "下一关"
          : success
            ? "再玩一次"
            : "重新挑战";
    }
  }

  private onResultAction(): void {
    AudioManager.playEffect(soundName.buttonClick);
    if (this.resultSucceeded && this.currentLevel === 1) {
      this.currentLevel = 2;
      this.applyLevelPresentation();
    }
    this.startChallenge();
  }

  /** 失败结算时看完激励广告，从当前分数继续挑战。 */
  private async onResultRevive(): Promise<void> {
    const button = this.sceneResultHomeButton;
    if (
      this.state !== "result" ||
      this.resultSucceeded ||
      this.adInFlight ||
      !button?.interactable ||
      !this.isFeedInteractionEnabled()
    ) return;

    AudioManager.playEffect(soundName.buttonClick);
    this.adInFlight = true;
    this.state = "paused";
    button.interactable = false;
    const rewarded = await SdkUtils.showRewardedVideo();
    if (!this.node?.isValid || this.leaving) return;

    this.adInFlight = false;
    button.interactable = true;
    if (!rewarded) {
      this.state = "result";
      this.showDouyinToast("完整看完广告才能复活");
      return;
    }

    this.resultSucceeded = false;
    if (this.sceneResultOverlay) this.sceneResultOverlay.active = false;
    this.prepareTopDropRevive();
  }

  private openPauseMenu(): void {
    this.activateFeedFromGesture();
    if (this.leaving || this.menuPaused || this.adInFlight || SdkUtils.isRewardedVideoBusy()
      || !this.isFeedInteractionEnabled() || !this.scenePauseOverlay?.isValid
      || (this.state !== "ready" && this.state !== "playing")) return;
    AudioManager.playEffect(soundName.buttonClick);
    this.stateBeforePause = this.state;
    this.menuPaused = true;
    this.state = "paused";
    this.isDragging = false;
    // Preserve the remaining launch/countdown delay; never pause the engine or ads.
    director.getScheduler().pauseTarget(this);
    const hud = [
      this.sceneHeaderPanel, this.sceneGoalPanel, this.sceneLevelLabel?.node,
      this.sceneGoalLabel?.node, this.sceneChanceLabel?.node, this.sceneBackButton?.node,
      this.sceneScoreLabel?.node, this.sceneStatusLabel?.node, this.sceneReadyArrow,
      this.sceneMoveHint, this.sceneSlowdownButton?.node, this.sceneExtraChanceButton?.node,
    ];
    this.pauseHud = hud.filter((node): node is Node => !!node?.isValid)
      .map(node => ({ node, active: node.active }));
    for (const { node } of this.pauseHud) node.active = false;
    this.scenePauseOverlay.active = true;
    AudioManager.pauseBgmForVideo();
  }

  private closePauseMenu(): void {
    if (!this.menuPaused) return;
    this.menuPaused = false;
    this.state = this.stateBeforePause;
    this.isDragging = false;
    if (this.scenePauseOverlay?.isValid) this.scenePauseOverlay.active = false;
    for (const { node, active } of this.pauseHud) if (node.isValid) node.active = active;
    this.pauseHud = [];
    director.getScheduler().resumeTarget(this);
  }

  private continueFromPause(): void {
    if (!this.menuPaused || this.leaving) return;
    AudioManager.playEffect(soundName.buttonClick);
    this.closePauseMenu();
    if (!this.appHidden) AudioManager.restartMusic(soundName.getUserBgm);
  }

  private restartFromPause(): void {
    if (!this.menuPaused || this.leaving) return;
    AudioManager.playEffect(soundName.buttonClick);
    this.startChallenge();
    if (!this.appHidden) AudioManager.restartMusic(soundName.getUserBgm);
  }

  private returnToMain(): void {
    if (this.leaving || this.adInFlight) return;
    this.leaving = true;
    this.finishFeedExperience();
    AudioManager.playDefaultBgm();
    AudioManager.playEffect(soundName.buttonClick);
    void GameSceneBundle.loadScene(GameSceneName.Main).catch((err) => {
      console.error("[juggleBallGameScene] 返回主页失败", err);
      this.leaving = false;
      if (this.menuPaused) AudioManager.pauseBgmForVideo();
    });
  }

  private updateLabels(status: string): void {
    if (this.sceneGoalLabel) {
      this.sceneGoalLabel.string = `目标\n${this.getCurrentTargetScore()}`;
    }
    if (this.sceneChanceLabel) {
      this.sceneChanceLabel.node.active = this.chances > 0;
      this.sceneChanceLabel.string = `次数：${this.chances}次`;
    }
    if (this.sceneScoreLabel) this.sceneScoreLabel.string = String(this.score);
    const showingReady = this.state === "ready" && status === "准备";
    if (this.sceneStatusLabel) {
      this.sceneStatusLabel.node.active = !!status;
      this.sceneStatusLabel.string = status;
    }
    if (this.sceneReadyArrow) {
      const arrowLabel = this.sceneReadyArrow.getComponent(Label);
      if (arrowLabel) {
        arrowLabel.string = Array.from(
          { length: this.readyTriangleCount },
          () => "▼",
        ).join("\n");
      }
      this.sceneReadyArrow.active = showingReady && this.readyTriangleCount > 0;
    }
    if (this.sceneMoveHint) this.sceneMoveHint.active = this.score < 2 && this.state === "playing";
  }

  private renderPaddle(): void {
    if (this.scenePaddle?.isValid) this.scenePaddle.setPosition(this.paddleX, PADDLE_Y, 0);
    if (this.sceneMoveHint?.isValid) this.sceneMoveHint.setPosition(this.paddleX, PADDLE_Y + 8, 0);
  }

  private renderBall(): void {
    if (this.sceneBall?.isValid) this.sceneBall.setPosition(this.ballPosition);
    if (this.sceneBallTrail?.isValid) {
      this.sceneBallTrail.setPosition(this.ballPosition);
      this.sceneBallTrail.active = this.state === "playing";
      const velocityAngle = Math.atan2(this.ballVelocity.y, this.ballVelocity.x) * DEG;
      this.sceneBallTrail.angle = velocityAngle + 180;
    }
  }

  private pulsePaddle(): void {
    if (!this.scenePaddle?.isValid) return;
    tween(this.scenePaddle)
      .to(0.06, { scale: new Vec3(1.08, 0.91, 1) })
      .to(0.1, { scale: Vec3.ONE })
      .start();
  }

  private drawSceneArtwork(): void {
    // The authored scene uses a full-stretch Sprite/Widget, editable in Creator.
    // Do not add a second, fixed-size Graphics dim layer on top of that sprite.
    if (!this.sceneResultOverlay?.getComponent(Sprite)) {
      this.drawResultOverlay(this.getGraphics(this.sceneResultOverlay));
    }
    this.drawGoalPanel(this.getGraphics(this.sceneGoalPanel));
    this.drawBall(this.getGraphics(this.sceneBall));
    this.drawTrail(this.getGraphics(this.sceneBallTrail));

    for (const button of [this.sceneResultActionButton, this.sceneResultHomeButton]) {
      if (!button?.node?.getComponent(Sprite)) {
        this.drawButton(this.getGraphics(button?.node), new Color(255, 194, 53, 255));
      }
    }
    // Result content stays transparent over the full-screen dim layer.
    this.sceneResultPanel?.getComponent(Graphics)?.clear();
  }

  private getGraphics(node: Node | null | undefined): Graphics | null {
    if (!node?.isValid) return null;
    return node.getComponent(Graphics) ?? node.addComponent(Graphics);
  }

  private drawResultOverlay(graphics: Graphics | null): void {
    if (!graphics) return;
    const transform = graphics.node.getComponent(UITransform);
    if (!transform) return;
    const { width, height } = transform.contentSize;
    graphics.clear();
    graphics.fillColor = new Color(13, 50, 78, 175);
    graphics.rect(-width * transform.anchorX, -height * transform.anchorY, width, height);
    graphics.fill();
  }

  private drawGoalPanel(graphics: Graphics | null): void {
    if (!graphics) return;
    graphics.clear();
    graphics.fillColor = new Color(94, 222, 244, 255);
    graphics.strokeColor = new Color(31, 104, 138, 255);
    graphics.lineWidth = 6;
    graphics.roundRect(-65, -50, 130, 100, 18);
    graphics.fill();
    graphics.stroke();
  }

  private drawBall(graphics: Graphics | null): void {
    if (!graphics) return;
    graphics.clear();
    graphics.fillColor = new Color(25, 41, 57, 255);
    graphics.circle(0, 0, BALL_RADIUS);
    graphics.fill();
    graphics.fillColor =
      this.currentLevel === 2
        ? new Color(61, 240, 112, 255)
        : new Color(53, 189, 249, 255);
    graphics.circle(0, 0, BALL_RADIUS - 6);
    graphics.fill();
    graphics.fillColor = Color.WHITE;
    graphics.circle(-8, 10, 7);
    graphics.fill();
  }

  private drawTrail(graphics: Graphics | null): void {
    if (!graphics) return;
    graphics.clear();
    graphics.fillColor = new Color(255, 255, 255, 145);
    graphics.moveTo(3, -13);
    graphics.lineTo(3, 13);
    graphics.lineTo(78, 0);
    graphics.close();
    graphics.fill();
  }

  private drawButton(graphics: Graphics | null, color: Color): void {
    if (!graphics) return;
    graphics.clear();
    graphics.fillColor = new Color(117, 75, 32, 255);
    graphics.roundRect(-72, -47, 144, 94, 21);
    graphics.fill();
    graphics.fillColor = color;
    graphics.roundRect(-68, -43, 136, 84, 18);
    graphics.fill();
    graphics.fillColor = new Color(255, 234, 137, 255);
    graphics.roundRect(-59, 8, 118, 25, 11);
    graphics.fill();
  }

  private readonly onFeedFallbackTouch = (): void => {
    this.activateFeedFromGesture();
  };

  private readonly onFeedStateChanged = (state: FeedAcquisitionState): void => {
    this.feedMode = state.active;
    this.feedEntered = state.entered;
    this.feedExited = state.exited;

    // 展示阶段也播放 BGM，不提前启动正式挑战或插屏。
    if (!this.appHidden && !this.menuPaused && !this.adInFlight && !SdkUtils.isRewardedVideoBusy()) {
      if (!this.feedAudioForeground) {
        this.feedAudioForeground = true;
        AudioManager.restartMusic(soundName.getUserBgm);
      } else AudioManager.playMusic(soundName.getUserBgm);
    }
    if (!state.active) return;

    if (state.exited) {
      this.isDragging = false;
      adc.cancelFeedEntryInterstitial();
      this.feedInterstitialScheduled = false;
      this.feedAudioGestureRecovered = false;
      return;
    }

    if (!state.entered) return;
    if (!this.feedInterstitialScheduled) {
      this.feedInterstitialScheduled = true;
      adc.scheduleFeedEntryInterstitial(() => {
        const current = FeedAcquisitionService.getState();
        return !!this.node?.isValid && current.active && current.entered && !current.exited;
      });
    }

    if (this.state === "ready") {
      this.unschedule(this.launchBall);
      this.scheduleOnce(this.launchBall, 0.25);
    }
  };

  private activateFeedFromGesture(): void {
    if (this.menuPaused || this.leaving) return;
    if (FeedAcquisitionService.isActive()) {
      FeedAcquisitionService.activateFromFirstTouch();
    }
    const state = FeedAcquisitionService.getState();
    if (state.active && (!state.entered || state.exited)) return;

    if (state.active && !this.feedAudioGestureRecovered) {
      this.feedAudioGestureRecovered = true;
      AudioManager.restartMusic(soundName.getUserBgm);
    } else if (!state.active) {
      AudioManager.playMusic(soundName.getUserBgm);
    }
  }

  private isFeedInteractionEnabled(): boolean {
    return !this.feedMode || (this.feedEntered && !this.feedExited);
  }

  private finishFeedExperience(): void {
    if (!this.feedMode || this.feedExperienceFinished) return;
    this.feedExperienceFinished = true;
    adc.cancelFeedEntryInterstitial();
    this.safeNodeOff(this.node, Node.EventType.TOUCH_START, this.onFeedFallbackTouch, true);
    this.unbindNativeFeedTouchFallback();
    FeedAcquisitionService.removeListener(this.onFeedStateChanged);
    FeedAcquisitionService.completeSession();
    this.feedMode = false;
  }

  private onGameHide = (): void => {
    this.appHidden = true;
    this.isDragging = false;
    if (this.feedMode) {
      this.feedAudioForeground = false;
      AudioManager.pauseBgmForVideo();
    }
  };

  private onGameShow = (): void => {
    this.appHidden = false;
    if (!this.feedMode || this.menuPaused || this.adInFlight || SdkUtils.isRewardedVideoBusy()) return;
    this.feedAudioForeground = true;
    AudioManager.restartMusic(soundName.getUserBgm);
  };

  private showDouyinToast(title: string): void {
    try {
      const api = typeof tt !== "undefined" ? tt : null;
      if (typeof api?.showToast === "function") {
        api.showToast({ title, icon: "none" });
      } else {
        console.log(`[juggleBallGameScene] ${title}`);
      }
    } catch {
      console.log(`[juggleBallGameScene] ${title}`);
    }
  }
}
