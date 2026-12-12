import { _decorator, Button, Component, game, Game, Node, ScrollView, view, ResolutionPolicy } from "cc";
import AudioManager from "./framework/AudioManager";
import { GameSceneBundle, GameSceneName } from "./framework/GameSceneBundle";
import { SidebarRewardService, SidebarRewardState } from "./framework/Platform/SidebarRewardService";
import { ShareRewardService } from "./framework/Platform/ShareRewardService";
import { FeedAcquisitionService } from "./framework/Platform/FeedAcquisitionService";
import { SdkUtils } from "./framework/Platform/sdk/SdkUtils";
import UIManager from "./framework/ui/UIManager";
import { GameConfig } from "./GameConfig";
import { uiName } from "./gamePrefabMgr";
import { ToolInventory } from "./ToolInventory";

const { ccclass, property } = _decorator;

/**
 * 新主界面控制器。
 *
 * 所有固定 UI、尺寸和排版均保存在 NewMainScene.scene；这里只绑定交互，
 * 避免运行时创建节点后无法在 Creator 编辑器里直接调整。
 */
@ccclass("newMainScene")
export class newMainScene extends Component {
  @property(Button)
  settingButton: Button = null;

  @property(Button)
  shareButton: Button = null;

  @property(Button)
  sidebarButton: Button = null;

  @property(Node)
  shareRedDot: Node = null;

  @property(ScrollView)
  gameList: ScrollView = null;

  @property(Button)
  puzzleButton: Button = null;

  @property(Button)
  brickChopButton: Button = null;

  @property(Button)
  ropeDuckButton: Button = null;

  @property(Button)
  foodDeliveryButton: Button = null;

  @property(Button)
  jellyCrushButton: Button = null;

  @property(Button)
  marbleBottleButton: Button = null;

  @property(Button)
  knifeClimbButton: Button = null;

  @property(Button)
  juggleButton: Button = null;

  @property(Button)
  orbitPeelButton: Button = null;

  @property(Button)
  veggieSliceButton: Button = null;

  @property(Button)
  snackPinchButton: Button = null;

  @property(Button)
  spiceDuelButton: Button = null;

  @property(Button)
  produceRangeButton: Button = null;

  @property(Button)
  iceFishingButton: Button = null;

  @property(Button)
  meadowScopeButton: Button = null;

  @property(Button)
  fruitDartButton: Button = null;

  @property(Button)
  rhythmHammerButton: Button = null;

  private navigating = false;
  private shareInFlight = false;

  protected onLoad(): void {
    // The lobby must not inherit the startup or previous game resolution policy.
    // Keep cards at the same width; shorter screens scroll instead of shrinking.
    view.setDesignResolutionSize(750, 1624, ResolutionPolicy.FIXED_WIDTH);
    this.settingButton?.node?.on(Button.EventType.CLICK, this.openSettings, this);
    this.shareButton?.node?.on(Button.EventType.CLICK, this.onShareClicked, this);
    this.sidebarButton?.node?.on(Button.EventType.CLICK, this.openSidebarReward, this);
    this.puzzleButton?.node?.on(Button.EventType.CLICK, this.openPuzzle, this);
    this.ropeDuckButton?.node?.on(Button.EventType.CLICK, this.openRopeDuck, this);
    this.brickChopButton?.node?.on(Button.EventType.CLICK, this.openBrickChop, this);
    this.foodDeliveryButton?.node?.on(Button.EventType.CLICK, this.openFoodDelivery, this);
    this.jellyCrushButton?.node?.on(Button.EventType.CLICK, this.openJellyCrush, this);
    this.marbleBottleButton?.node?.on(Button.EventType.CLICK, this.openMarbleBottle, this);
    this.knifeClimbButton?.node?.on(Button.EventType.CLICK, this.openKnifeClimb, this);
    this.juggleButton?.node?.on(Button.EventType.CLICK, this.openJuggle, this);
    this.orbitPeelButton?.node?.on(Button.EventType.CLICK, this.openOrbitPeel, this);
    this.veggieSliceButton?.node?.on(Button.EventType.CLICK, this.openVeggieSlice, this);
    this.snackPinchButton?.node?.on(Button.EventType.CLICK, this.openSnackPinch, this);
    this.spiceDuelButton?.node?.on(Button.EventType.CLICK, this.openSpiceDuel, this);
    this.produceRangeButton?.node?.on(Button.EventType.CLICK, this.openProduceRange, this);
    this.iceFishingButton?.node?.on(Button.EventType.CLICK, this.openIceFishing, this);
    this.meadowScopeButton?.node?.on(Button.EventType.CLICK, this.openMeadowScope, this);
    this.fruitDartButton?.node?.on(Button.EventType.CLICK, this.openFruitDart, this);
    this.rhythmHammerButton?.node?.on(Button.EventType.CLICK, this.openRhythmHammer, this);
    game.on(Game.EVENT_SHOW, this.onGameShow, this);

    SidebarRewardService.addListener(this.onSidebarStateChanged);
    SidebarRewardService.init();
    void SidebarRewardService.checkAvailability();
    ShareRewardService.refreshDailyState();
    this.refreshShareEntry();
  }

  protected start(): void {
    AudioManager.setSoundEvent();
    AudioManager.playDefaultBgm();
    this.scheduleOnce(() => this.gameList?.scrollToTop(0), 0);
    // Retired or unknown feed links now land here; release the host's loading state.
    FeedAcquisitionService.reportSceneReady();
  }

  protected onDestroy(): void {
    game.off(Game.EVENT_SHOW, this.onGameShow, this);
    SidebarRewardService.removeListener(this.onSidebarStateChanged);
    this.settingButton?.node?.off(Button.EventType.CLICK, this.openSettings, this);
    this.shareButton?.node?.off(Button.EventType.CLICK, this.onShareClicked, this);
    this.sidebarButton?.node?.off(Button.EventType.CLICK, this.openSidebarReward, this);
    this.puzzleButton?.node?.off(Button.EventType.CLICK, this.openPuzzle, this);
    this.ropeDuckButton?.node?.off(Button.EventType.CLICK, this.openRopeDuck, this);
    this.brickChopButton?.node?.off(Button.EventType.CLICK, this.openBrickChop, this);
    this.foodDeliveryButton?.node?.off(Button.EventType.CLICK, this.openFoodDelivery, this);
    this.jellyCrushButton?.node?.off(Button.EventType.CLICK, this.openJellyCrush, this);
    this.marbleBottleButton?.node?.off(Button.EventType.CLICK, this.openMarbleBottle, this);
    this.knifeClimbButton?.node?.off(Button.EventType.CLICK, this.openKnifeClimb, this);
    this.juggleButton?.node?.off(Button.EventType.CLICK, this.openJuggle, this);
    this.orbitPeelButton?.node?.off(Button.EventType.CLICK, this.openOrbitPeel, this);
    this.veggieSliceButton?.node?.off(Button.EventType.CLICK, this.openVeggieSlice, this);
    this.snackPinchButton?.node?.off(Button.EventType.CLICK, this.openSnackPinch, this);
    this.spiceDuelButton?.node?.off(Button.EventType.CLICK, this.openSpiceDuel, this);
    this.produceRangeButton?.node?.off(Button.EventType.CLICK, this.openProduceRange, this);
    this.iceFishingButton?.node?.off(Button.EventType.CLICK, this.openIceFishing, this);
    this.meadowScopeButton?.node?.off(Button.EventType.CLICK, this.openMeadowScope, this);
    this.fruitDartButton?.node?.off(Button.EventType.CLICK, this.openFruitDart, this);
    this.rhythmHammerButton?.node?.off(Button.EventType.CLICK, this.openRhythmHammer, this);
  }

  private openSettings(): void {
    UIManager.instance?.open(uiName.settingPanel, { enterType: 0 });
  }

  private openSidebarReward(): void {
    UIManager.instance?.open(uiName.rewardPanel);
  }

  private openPuzzle(): void { void this.enterGame(GameSceneName.Game); }
  private openRopeDuck(): void { void this.enterGame(GameSceneName.RopeDuckFeedGame); }

  private openBrickChop(): void { void this.enterGame(GameSceneName.BrickChopFeedGame); }
  private openFoodDelivery(): void { void this.enterGame(GameSceneName.FoodDeliveryFeedGame); }
  private openJellyCrush(): void { void this.enterGame(GameSceneName.JellyCrushFeedGame); }
  private openMarbleBottle(): void { void this.enterGame(GameSceneName.MarbleBottleFeedGame); }
  private openKnifeClimb(): void { void this.enterGame(GameSceneName.KnifeClimbFeedGame); }
  private openJuggle(): void { void this.enterGame(GameSceneName.JuggleBallGame); }
  private openOrbitPeel(): void { void this.enterGame(GameSceneName.OrbitPeelFeedGame); }
  private openVeggieSlice(): void { void this.enterGame(GameSceneName.VeggieSliceFeedGame); }
  private openSnackPinch(): void { void this.enterGame(GameSceneName.SnackPinchFeedGame); }
  private openSpiceDuel(): void { void this.enterGame(GameSceneName.SpiceDuelFeedGame); }
  private openProduceRange(): void { void this.enterGame(GameSceneName.ProduceRangeFeedGame); }
  private openIceFishing(): void { void this.enterGame(GameSceneName.IceFishingFeedGame); }
  private openMeadowScope(): void { void this.enterGame(GameSceneName.MeadowScopeFeedGame); }
  private openFruitDart(): void { void this.enterGame(GameSceneName.FruitDartFeedGame); }
  private openRhythmHammer(): void { void this.enterGame(GameSceneName.RhythmHammerFeedGame); }

  private async enterGame(sceneName: GameSceneName): Promise<void> {
    if (this.navigating || GameSceneBundle.isLoadingScene) return;
    this.navigating = true;
    this.setGameButtonsInteractable(false);
    this.gameList?.stopAutoScroll();
    try {
      await GameSceneBundle.loadScene(sceneName);
    } catch (error) {
      console.error("[newMainScene] 玩法场景加载失败", sceneName, error);
      if (this.node?.isValid) {
        this.navigating = false;
        this.setGameButtonsInteractable(true);
        this.showDouyinToast("加载失败，请重试");
      }
    }
  }

  private setGameButtonsInteractable(interactable: boolean): void {
    for (const button of this.gameButtons) {
      if (button?.node?.isValid) button.interactable = interactable;
    }
  }

  private get gameButtons(): Button[] {
    return [
      this.puzzleButton,
      this.brickChopButton,
      this.ropeDuckButton,
      this.foodDeliveryButton,
      this.jellyCrushButton,
      this.marbleBottleButton,
      this.knifeClimbButton,
      this.juggleButton,
      this.orbitPeelButton,
      this.veggieSliceButton,
      this.snackPinchButton,
      this.spiceDuelButton,
      this.produceRangeButton,
      this.iceFishingButton,
      this.meadowScopeButton,
      this.fruitDartButton,
      this.rhythmHammerButton,
    ].filter(Boolean);
  }

  private onSidebarStateChanged = (state: SidebarRewardState): void => {
    if (this.sidebarButton?.node?.isValid) {
      this.sidebarButton.node.active = state.supported || state.checking;
    }
  };

  private onGameShow(): void {
    ShareRewardService.refreshDailyState();
    this.refreshShareEntry();
  }

  private refreshShareEntry(): void {
    if (!this.shareRedDot?.isValid) return;
    this.shareRedDot.active =
      ShareRewardService.isHomeRewardAvailable() &&
      ToolInventory.getCount("magic") < ToolInventory.MAX_COUNT;
  }

  private async onShareClicked(): Promise<void> {
    if (this.shareInFlight || !this.shareButton?.interactable) return;
    this.shareInFlight = true;
    this.shareButton.interactable = false;
    try {
      const success = await SdkUtils.share({
        channel: "invite",
        templateId: GameConfig.shareTemplateId,
        title: GameConfig.shareTitle,
        desc: GameConfig.shareDescription,
        query: "share_scene=home",
      });
      if (!success) {
        this.showDouyinToast("分享未完成");
        return;
      }

      if (ShareRewardService.claimHomeMagicReward()) {
        this.showDouyinToast("获得魔法棒 ×1");
      } else if (
        ShareRewardService.isHomeRewardAvailable() &&
        ToolInventory.getCount("magic") >= ToolInventory.MAX_COUNT
      ) {
        this.showDouyinToast("分享成功，魔法棒已达上限");
      } else {
        this.showDouyinToast("分享成功，今日奖励已领取");
      }
    } catch (error) {
      console.warn("[newMainScene] 分享失败", error);
      this.showDouyinToast("分享失败，请稍后重试");
    } finally {
      this.shareInFlight = false;
      if (this.shareButton?.node?.isValid) this.shareButton.interactable = true;
      this.refreshShareEntry();
    }
  }

  private showDouyinToast(title: string): void {
    try {
      const api = typeof tt !== "undefined" ? tt : null;
      if (typeof api?.showToast === "function") api.showToast({ title, icon: "none" });
      else console.log(`[newMainScene] ${title}`);
    } catch {
      console.log(`[newMainScene] ${title}`);
    }
  }
}
