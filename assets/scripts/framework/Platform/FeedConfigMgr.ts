import { sys } from "cc";
import { PREVIEW } from "cc/env";
import { GameConfig } from "../../GameConfig";
import { GameSceneName } from "../GameSceneBundle";
import { ResourceManager } from "../ResourceManager";
import { isFixedFeedAcquisitionContentId, isValidFeedContentId } from "./FeedRevisitConfig";
import { EnvTool } from "./sdk/EnvTool";

// 配置只能替换 ID。落点由包内定义，不能通过远程 JSON 指定任意场景。
const FEED_SCENES = {
  heart: GameSceneName.Game,
  brickChop: GameSceneName.BrickChopFeedGame,
  foodDelivery: GameSceneName.FoodDeliveryFeedGame,
  knifeClimb: GameSceneName.KnifeClimbFeedGame,
  marbleBottle: GameSceneName.MarbleBottleFeedGame,
  snackPinch: GameSceneName.SnackPinchFeedGame,
  orbitPeel: GameSceneName.OrbitPeelFeedGame,
  spiceDuel: GameSceneName.SpiceDuelFeedGame,
  produceRange: GameSceneName.ProduceRangeFeedGame,
  iceFishing: GameSceneName.IceFishingFeedGame,
} as const;

type FeedKey = keyof typeof FEED_SCENES;

export interface FeedConfigEntry {
  readonly key: FeedKey;
  readonly variant: "old" | "new";
  readonly sceneName: GameSceneName;
}

export interface FeedConfigResult {
  entries: ReadonlyMap<string, FeedConfigEntry>;
  source: "remote" | "local" | "cache" | "failed";
  error?: string;
}

/** 每次启动共用同一份配置，路由及场景使用同一次匹配结果。 */
export class FeedConfigMgr {
  private static remote: Promise<FeedConfigResult> | null = null;
  private static loading: Promise<FeedConfigResult> | null = null;
  private static diagnostics: boolean | undefined;

  public static get diagnosticsEnabled(): boolean {
    if (!GameConfig.feedDiagnosticsEnabled) return false;
    if (this.diagnostics !== undefined) return this.diagnostics;
    if (!EnvTool.isByteDanceMiniGame()) return PREVIEW;
    try {
      const api = typeof tt !== "undefined" ? tt : EnvTool.getMiniGameApi();
      const env = api?.getEnvInfoSync?.()?.microapp?.envType;
      this.diagnostics = env === "development" || env === "preview";
    } catch (err) {
      console.warn("[FeedConfig] 无法判断版本，按正式版读取配置", err);
      this.diagnostics = false;
    }
    return this.diagnostics;
  }

  /** 远程配置可与资源并行加载。编辑器的本地读取等 res 加载后再开始。 */
  public static preloadRemote(): void {
    if (GameConfig.isRemoteConfig && !this.remote) this.remote = this.loadRemote();
  }

  public static load(): Promise<FeedConfigResult> {
    if (!this.loading) {
      this.preloadRemote();
      this.loading = this.loadWithFallback();
    }
    return this.loading;
  }

  /** 整份校验通过后才更新缓存，防止错配或只上传了部分配置。 */
  private static readEntries(data: unknown): Map<string, FeedConfigEntry> {
    const entries = new Map<string, FeedConfigEntry>();
    const config = data as Partial<Record<FeedKey, { old: unknown; new: unknown }>>;
    for (const key of Object.keys(FEED_SCENES) as FeedKey[]) {
      for (const variant of ["old", "new"] as const) {
        const raw = config?.[key]?.[variant];
        if (typeof raw !== "string") throw new Error(`配置缺少字符串 ${key}.${variant}`);
        const id = raw.trim();
        if (!id) continue; // 空字符串明确停用该入口。
        if (!isValidFeedContentId(id) || isFixedFeedAcquisitionContentId(id) || entries.has(id)) {
          throw new Error(`配置 ${key}.${variant} 的 ID 无效或重复: ${id}`);
        }
        entries.set(id, { key, variant, sceneName: FEED_SCENES[key] });
      }
    }
    return entries;
  }

  private static async loadWithFallback(): Promise<FeedConfigResult> {
    const remote = await this.remote;
    if (remote && remote.source !== "failed") return remote;

    // 编辑器直接读本地。抖音首次启动时若远程和缓存都不可用，也能用随包的配置。
    const { localConfigBundleName, localConfigPath } = GameConfig;
    try {
      const data = await ResourceManager.ins.loadBundleJson(localConfigBundleName, localConfigPath);
      const entries = this.readEntries(data);
      console.info("[FeedConfig] 已读取本地配置", localConfigBundleName, localConfigPath);
      return { entries, source: "local", error: remote?.error };
    } catch (err) {
      console.warn("[FeedConfig] 本地配置不可用", err);
      return { entries: new Map(), source: "failed", error: "本地配置读取失败" };
    }
  }

  private static async loadRemote(): Promise<FeedConfigResult> {
    const url = `${GameConfig.cdnOrigin}/${GameConfig.remoteConfigPath}`;
    const cacheKey = `gem_feed_config:v2:${url}`;
    // 仅调试请求绕过 HTTP 缓存。上次成功配置仍按固定地址保存。
    const requestUrl = this.diagnosticsEnabled ? `${url}?_cfg_t=${Date.now()}` : url;
    let error: string;
    try {
      const data = await ResourceManager.ins.loadRemoteJson(requestUrl, 3000);
      const entries = this.readEntries(data);
      try {
        sys.localStorage.setItem(cacheKey, JSON.stringify(data));
      } catch (err) {
        console.warn("[FeedConfig] 无法保存配置缓存", err);
      }
      console.info("[FeedConfig] 已读取远程配置", url);
      return { entries, source: "remote" };
    } catch (err) {
      console.warn("[FeedConfig] 远程配置不可用", url, err);
      const message = err instanceof Error ? err.message : String(err);
      const status = message.match(/status=(\d+)/);
      if (/timeout/i.test(message)) error = "远程请求超时";
      else if (status) error = `HTTP ${status[1]}`;
      else if (/domain|合法域名/i.test(message)) error = "请求域名校验失败";
      else if (err instanceof SyntaxError) error = "JSON 解析失败";
      else if (message.startsWith("配置")) error = message;
      else error = "远程请求失败";
    }
    // 仅在请求或解析失败时回退，避免用历史 ID 覆盖新配置中已停用的入口。
    try {
      const cached = sys.localStorage.getItem(cacheKey);
      if (cached) {
        const entries = this.readEntries(JSON.parse(cached));
        console.info("[FeedConfig] 已读取上次成功的配置", url);
        return { entries, source: "cache", error };
      }
    } catch (err) {
      console.warn("[FeedConfig] 缓存不可用", err);
    }
    return { entries: new Map(), source: "failed", error };
  }
}
