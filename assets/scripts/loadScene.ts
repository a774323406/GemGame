import {
  _decorator,
  Color,
  Component,
  HorizontalTextAlignment,
  Label,
  Node,
  ProgressBar,
  Tween,
  tween,
  UIOpacity,
  UITransform,
  isValid,
  view,
  ResolutionPolicy,
} from "cc";
import AudioManager from "./framework/AudioManager";
import gamePrefabMgr from "./gamePrefabMgr";
import { GameSceneBundle, GameSceneName } from "./framework/GameSceneBundle";
import {
  FeedAcquisitionService,
  FeedDirectPlayMode,
} from "./framework/Platform/FeedAcquisitionService";
import { isFixedFeedAcquisitionContentId } from "./framework/Platform/FeedRevisitConfig";
import { SdkUtils } from "./framework/Platform/sdk/SdkUtils";
import { adc } from "./framework/Platform/ADController";

const { ccclass, property } = _decorator;

const WAIT_PROGRESS = 0.9;
const INTRO_SECONDS = 0.6;

@ccclass("loadScene")
export class loadScene extends Component {
  @property(ProgressBar)
  public loading: ProgressBar = null;

  @property(UIOpacity)
  private loadingTextOpacity: UIOpacity | null = null;

  private barTween: Tween<ProgressBar> | null = null;
  private textTween: Tween<UIOpacity> | null = null;
  private isLoading: boolean = false;
  private loadErrorNode: Node | null = null;

  protected onLoad(): void {
    // Match the lobby before loading the first frame; short screens crop the
    // background vertically instead of shrinking the entire loading page.
    view.setDesignResolutionSize(750, 1624, ResolutionPolicy.FIXED_WIDTH);
  }

  start() {
    SdkUtils.requireSDK();
    FeedAcquisitionService.beginStartup();
    adc.initialize();
    void this.loadRes();
  }

  private startLoadingAnimation() {
    if (this.loading && this.loading.progress < WAIT_PROGRESS) {
      this.barTween = tween(this.loading)
        .to(INTRO_SECONDS, { progress: WAIT_PROGRESS }, { easing: "quadOut" })
        .start();
    }

    if (this.loadingTextOpacity) {
      this.textTween = tween(this.loadingTextOpacity)
        .to(0.85, { opacity: 200 }, { easing: "sineInOut" })
        .to(0.85, { opacity: 255 }, { easing: "sineInOut" })
        .union()
        .repeatForever()
        .start();
    }
  }

  private stopLoadingAnimation() {
    this.barTween?.stop();
    this.barTween = null;
    this.textTween?.stop();
    this.textTween = null;
    if (this.loadingTextOpacity?.isValid) this.loadingTextOpacity.opacity = 255;
  }

  /**
   * 加载资源
   */
  private async loadRes() {
    if (this.isLoading) return;
    this.isLoading = true;
    this.clearLoadError();
    this.startLoadingAnimation();

    const maxAttempts = 3;
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (!isValid(this, true)) return;
      gamePrefabMgr.Instance.resetLoadState();

      try {
        console.log(`[loadScene] 开始加载资源 (${attempt}/${maxAttempts})`);

        await gamePrefabMgr.Instance.loadBundle("res");
        // 复用启动时已发出的远程请求；本地预览在这里读取 res 中的 JSON。
        const entryConfig = FeedAcquisitionService.loadEntryConfig();
        await gamePrefabMgr.Instance.loadBundle("gamescene");
        await gamePrefabMgr.Instance.loadDefaultAssets();
        const config = await entryConfig;
        if (!isValid(this, true)) return;

        FeedAcquisitionService.resolveConfiguredEntry(config);
        const isFeedDirectPlay = FeedAcquisitionService.isActive();
        const feedEntry = isFeedDirectPlay ? this.resolveFeedEntry() : null;
        const nextScene = feedEntry?.sceneName ?? GameSceneName.Main;
        const entryReason = feedEntry?.reason ?? "正常进入新主界面";
        console.log(
          `[loadScene] 所有资源加载完成，准备进入 ${nextScene}（${entryReason}）`,
        );

        if (!isFeedDirectPlay) {
          AudioManager.playDefaultBgm();
        }

        await this.enterNextScene(nextScene);
        this.isLoading = false;
        return;
      } catch (err) {
        if (!isValid(this, true)) return;
        lastError = err;
        console.error(`[loadScene] 第 ${attempt} 次加载失败：`, err);
        if (attempt < maxAttempts) {
          await this.delay(600);
        }
      }
    }

    this.isLoading = false;
    this.stopLoadingAnimation();
    console.error("[loadScene] 多次加载仍失败：", lastError);
    this.showLoadError();
  }

  private async enterNextScene(sceneName: GameSceneName): Promise<void> {
    let sceneReady = false;
    await GameSceneBundle.loadScene(sceneName, async () => {
      const bar = this.loading;
      if (isValid(this, true) && bar?.isValid && bar.progress < WAIT_PROGRESS) {
        // 缓存命中时也先显示 90%。用短定时器兼容推荐流预览降帧。
        this.barTween?.stop();
        bar.progress = WAIT_PROGRESS;
        await this.delay(100);
      }
      if (!isValid(this, true)) throw new Error("启动页已退出");
      sceneReady = true;
    });

    if (!sceneReady) throw new Error("其他场景正在切换");
    // runScene 已成功排入帧末，当前启动页还能渲染一帧满格。
    this.stopLoadingAnimation();
    if (this.loading?.isValid) this.loading.progress = 1;
  }

  /** 推荐流按 Content_ID 进入对应玩法；已停用复访与未知 ID 返回大厅。 */
  private resolveFeedEntry(): { sceneName: GameSceneName; reason: string } {
    const state = FeedAcquisitionService.getState();
    const contentId = String(state.contentId || "").trim();

    if (state.mode === "revisit") {
      return {
        sceneName: GameSceneName.Main,
        reason: `推荐流旧复访返回大厅（${contentId || "无 Content_ID"}）`,
      };
    }

    if (isFixedFeedAcquisitionContentId(contentId)) {
      return {
        sceneName: GameSceneName.DuckGrabFeedGame,
        reason: `推荐流抓鸭子挑战方案（${contentId}）`,
      };
    }

    if (state.mode === "acquisition" && state.configEntry) {
      const { sceneName, key, variant } = state.configEntry;
      return { sceneName, reason: `推荐流 ${key}（${variant}，${contentId}）` };
    }

    this.warnUnknownFeedContentId(state.mode, contentId);
    return {
      sceneName: GameSceneName.Main,
      reason: `推荐流未知方案返回大厅（${contentId || "无 Content_ID"}）`,
    };
  }

  private warnUnknownFeedContentId(mode: FeedDirectPlayMode, contentId: string): void {
    console.warn(
      `[loadScene] 未配置推荐流 Content_ID 映射，返回大厅: mode=${mode}, contentId=${contentId || "empty"}`,
    );
  }

  private showLoadError() {
    if (this.loadErrorNode?.isValid) return;

    const node = new Node("LoadErrorLabel");
    node.parent = this.node;
    node.setPosition(0, -180, 0);
    node.addComponent(UITransform).setContentSize(650, 80);
    const label = node.addComponent(Label);
    label.string = "加载失败，点击屏幕重试";
    label.fontSize = 30;
    label.lineHeight = 42;
    label.color = new Color(255, 255, 255, 255);
    label.horizontalAlign = HorizontalTextAlignment.CENTER;
    this.loadErrorNode = node;

    this.node.off(Node.EventType.TOUCH_END, this.retryLoad, this);
    this.node.on(Node.EventType.TOUCH_END, this.retryLoad, this);
  }

  private retryLoad() {
    void this.loadRes();
  }

  private clearLoadError() {
    this.node.off(Node.EventType.TOUCH_END, this.retryLoad, this);
    if (this.loadErrorNode?.isValid) {
      this.loadErrorNode.destroy();
    }
    this.loadErrorNode = null;
  }

  private delay(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
  }

  onDestroy() {
    FeedAcquisitionService.endStartup();
    this.stopLoadingAnimation();
    if (this.loadErrorNode?.isValid && isValid(this.node, true)) this.clearLoadError();
  }
}
