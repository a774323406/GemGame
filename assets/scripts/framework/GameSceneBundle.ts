import { assetManager, AssetManager, director, SceneAsset } from "cc";
import { ResourceManager } from "./ResourceManager";

export const GAME_SCENE_BUNDLE = "gamescene";

export enum GameSceneName {
  /** 当前正式主界面。 */
  Main = "NewMainScene",
  Game = "GameScene",
  JuggleBallGame = "JuggleBallGameScene",
  RopeDuckFeedGame = "RopeDuckFeedGameScene",
  BrickChopFeedGame = "BrickChopFeedGameScene",
  FoodDeliveryFeedGame = "FoodDeliveryFeedGameScene",
  JellyCrushFeedGame = "JellyCrushFeedGameScene",
  MarbleBottleFeedGame = "MarbleBottleFeedGameScene",
  KnifeClimbFeedGame = "KnifeClimbFeedGameScene",
  OrbitPeelFeedGame = "OrbitPeelFeedGameScene",
  VeggieSliceFeedGame = "VeggieSliceFeedGameScene",
  SnackPinchFeedGame = "SnackPinchFeedGameScene",
  SpiceDuelFeedGame = "SpiceDuelFeedGameScene",
  ProduceRangeFeedGame = "ProduceRangeFeedGameScene",
  IceFishingFeedGame = "IceFishingFeedGameScene",
  MeadowScopeFeedGame = "MeadowScopeFeedGameScene",
  FruitDartFeedGame = "FruitDartFeedGameScene",
  RhythmHammerFeedGame = "RhythmHammerFeedGameScene",
}

const GAME_SCENE_UUIDS: Record<GameSceneName, string> = {
  [GameSceneName.Main]: "e2f66be5-60ce-4ebc-90a4-d99841dd2b9a",
  [GameSceneName.Game]: "f1b4dce3-df3d-4fdd-b734-66899ef83623",
  [GameSceneName.JuggleBallGame]: "222c590e-82b2-4778-b62d-acf4b3829c0b",
  [GameSceneName.RopeDuckFeedGame]: "442f9dd3-9660-556d-af7a-0736c0cf27d6",
  [GameSceneName.BrickChopFeedGame]: "b3c0567c-f955-53eb-a799-7318d480bf2d",
  [GameSceneName.FoodDeliveryFeedGame]: "fccc8a6c-9bab-5757-a411-a8bf4c40935b",
  [GameSceneName.JellyCrushFeedGame]: "da36427c-0c6e-504e-a0f7-1db5ce7b2342",
  [GameSceneName.MarbleBottleFeedGame]: "d4c65195-d6af-592d-a729-43934d9d090b",
  [GameSceneName.KnifeClimbFeedGame]: "d8ed0e37-bbcd-5992-a390-fbe2dfb13e21",
  [GameSceneName.OrbitPeelFeedGame]: "43584f61-2d60-571c-a242-558023928b11",
  [GameSceneName.VeggieSliceFeedGame]: "b057e158-011b-5907-afe6-b979747cf6a2",
  [GameSceneName.SnackPinchFeedGame]: "71bacfbf-845e-5dc7-a901-026372e9038d",
  [GameSceneName.SpiceDuelFeedGame]: "0c79c729-8cb0-5511-a2c3-3aab35dc6a45",
  [GameSceneName.ProduceRangeFeedGame]: "6a04d20b-9b8e-5c9e-a075-8788b1083318",
  [GameSceneName.IceFishingFeedGame]: "cdecaf21-0ff3-53a5-a844-d0e1450f451b",
  [GameSceneName.MeadowScopeFeedGame]: "23071d0a-ba43-506a-a7f8-9bea144e7901",
  [GameSceneName.FruitDartFeedGame]: "57643b63-d53c-53c5-a1c8-07a1b950e65e",
  [GameSceneName.RhythmHammerFeedGame]: "ad87b97b-dc07-5898-a61a-d6419e69b904",
};

/**
 * 主界面和玩法场景位于独立 Asset Bundle，不能再使用 director.loadScene。
 */
export class GameSceneBundle {
  private static loadingScene = false;
  private static sceneLaunchPending = false;

  public static get isLoadingScene(): boolean {
    return this.loadingScene || this.sceneLaunchPending;
  }

  public static async preload(): Promise<void> {
    await ResourceManager.ins.loadBundle(GAME_SCENE_BUNDLE);
  }

  public static async loadScene(
    sceneName: GameSceneName,
    beforeLaunch?: () => Promise<void>,
  ): Promise<void> {
    if (this.isLoadingScene) return;
    this.loadingScene = true;

    try {
      let bundle = await ResourceManager.ins.loadBundle(GAME_SCENE_BUNDLE);
      let hasReloadedBundle = false;

      if (!bundle.getSceneInfo(sceneName)) {
        bundle = await this.reloadBundle();
        hasReloadedBundle = true;
      }

      let scene: SceneAsset;
      if (!bundle.getSceneInfo(sceneName)) {
        scene = await this.loadSceneByUuid(sceneName);
      } else {
        try {
          scene = await this.loadSceneFromBundle(bundle, sceneName);
        } catch (err) {
          if (!this.isMissingSceneError(err)) throw err;

          if (!hasReloadedBundle) {
            bundle = await this.reloadBundle();
            hasReloadedBundle = true;
          }

          if (!bundle.getSceneInfo(sceneName)) {
            scene = await this.loadSceneByUuid(sceneName);
          } else {
            try {
              scene = await this.loadSceneFromBundle(bundle, sceneName);
            } catch (retryErr) {
              if (!this.isMissingSceneError(retryErr)) throw retryErr;
              scene = await this.loadSceneByUuid(sceneName);
            }
          }
        }
      }

      // 所有加载路径到这里都已拿到 SceneAsset，启动页可以收尾。
      if (beforeLaunch) await beforeLaunch();

      // 仅标记下一帧的场景提交，不等待场景回调、不暂停引擎。
      this.sceneLaunchPending = true;
      try {
        director.runScene(scene, undefined, () => { this.sceneLaunchPending = false; });
      } catch (err) {
        this.sceneLaunchPending = false;
        throw err;
      }
    } finally {
      this.loadingScene = false;
    }
  }

  private static loadSceneFromBundle(
    bundle: AssetManager.Bundle,
    sceneName: GameSceneName,
  ): Promise<SceneAsset> {
    return new Promise<SceneAsset>((resolve, reject) => {
      bundle.loadScene(sceneName, (err, sceneAsset) => {
        if (err || !sceneAsset) {
          reject(
            err ??
              new Error(
                `加载场景失败: ${GAME_SCENE_BUNDLE}/${sceneName}`,
              ),
          );
          return;
        }
        resolve(sceneAsset);
      });
    });
  }

  private static async reloadBundle(): Promise<AssetManager.Bundle> {
    ResourceManager.ins.removeBundle(GAME_SCENE_BUNDLE);

    // ResourceManager normally removes this instance too. Clear any remaining
    // AssetManager copy so a fresh bundle config is fetched on the retry.
    const staleBundle = assetManager.getBundle(GAME_SCENE_BUNDLE);
    if (staleBundle) {
      assetManager.removeBundle(staleBundle);
    }

    return ResourceManager.ins.loadBundle(GAME_SCENE_BUNDLE);
  }

  private static loadSceneByUuid(
    sceneName: GameSceneName,
  ): Promise<SceneAsset> {
    const uuid = GAME_SCENE_UUIDS[sceneName];

    return new Promise<SceneAsset>((resolve, reject) => {
      assetManager.loadAny(
        { uuid, bundle: GAME_SCENE_BUNDLE },
        { preset: "scene" },
        (err, asset) => {
          const sceneAsset = asset as SceneAsset | null;
          if (err || !sceneAsset) {
            reject(
              err ??
                new Error(
                  `加载场景失败: ${GAME_SCENE_BUNDLE}/${sceneName} (${uuid})`,
                ),
            );
            return;
          }

          if (!sceneAsset.scene) {
            reject(new Error(`The asset ${uuid} is not a scene`));
            return;
          }

          // Match the scene metadata initialization performed by Bundle.loadScene.
          // Scene.id exists at runtime (Bundle.loadScene writes it as well), but
          // Creator 3.8.5 does not expose that internal field in the public type.
          (sceneAsset.scene as any).id = sceneAsset.uuid;
          sceneAsset.scene.name = sceneAsset.name;
          resolve(sceneAsset);
        },
      );
    });
  }

  private static isMissingSceneError(err: unknown): boolean {
    const message = err instanceof Error ? err.message : String(err ?? "");
    return message.includes("doesn't contain scene");
  }
}
