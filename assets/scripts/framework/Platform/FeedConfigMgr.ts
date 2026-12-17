import { sys } from "cc";
import { PREVIEW } from "cc/env";
import { GameConfig } from "../../GameConfig";
import { ResourceManager } from "../ResourceManager";
import { isValidFeedContentId } from "./FeedRevisitConfig";
import { EnvTool } from "./sdk/EnvTool";

type SnackPinchIds = { old: string; new: string };
export type SnackPinchVariant = keyof SnackPinchIds;

export interface FeedConfigResult {
  ids: SnackPinchIds | null;
  source: "remote" | "local" | "cache" | "failed";
  error?: string;
}

/** 每次启动共用同一份配置，路由及场景使用同一次匹配结果。 */
export class FeedConfigMgr {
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
    if (GameConfig.isRemoteConfig) void this.load();
  }

  public static load(): Promise<FeedConfigResult> {
    if (!this.loading) this.loading = this.loadIds();
    return this.loading;
  }

  public static matchSnackPinchVariant(contentId: string, ids: SnackPinchIds | null): SnackPinchVariant | null {
    if (!isValidFeedContentId(contentId)) return null;
    if (contentId === ids?.old) return "old";
    if (contentId === ids?.new) return "new";
    return null;
  }

  private static readIds(data: { snackPinch?: SnackPinchIds } | null): SnackPinchIds {
    const pair = data?.snackPinch;
    if (typeof pair?.old !== "string" || typeof pair?.new !== "string") {
      throw new Error("配置缺少 snackPinch.old 或 snackPinch.new");
    }
    const old = pair.old.trim();
    const next = pair.new.trim();
    // 空字符串表示停用该入口。两个有效 ID 需能区分来源。
    if ((old && !isValidFeedContentId(old)) || (next && !isValidFeedContentId(next)) || (old && old === next)) {
      throw new Error("snackPinch.old 和 snackPinch.new 的 ID 无效或重复");
    }
    return { old, new: next };
  }

  private static async loadIds(): Promise<FeedConfigResult> {
    if (!GameConfig.isRemoteConfig) {
      const { localConfigBundleName, localConfigPath } = GameConfig;
      try {
        const data = await ResourceManager.ins.loadBundleJson(localConfigBundleName, localConfigPath);
        const ids = this.readIds(data);
        console.info("[FeedConfig] 已读取本地配置", localConfigBundleName, localConfigPath);
        return { ids, source: "local" };
      } catch (err) {
        console.warn("[FeedConfig] 本地配置不可用", err);
        return { ids: null, source: "failed", error: "本地配置读取失败" };
      }
    }

    const url = `${GameConfig.cdnOrigin}/${GameConfig.remoteConfigPath}`;
    const cacheKey = `gem_feed_config:snackPinch:${url}`;
    // 仅调试请求绕过 HTTP 缓存。上次成功配置仍按固定地址保存。
    const requestUrl = this.diagnosticsEnabled ? `${url}?_cfg_t=${Date.now()}` : url;
    let error: string;
    try {
      const ids = this.readIds(await ResourceManager.ins.loadRemoteJson(requestUrl, 3000));
      try {
        sys.localStorage.setItem(cacheKey, JSON.stringify({ snackPinch: ids }));
      } catch (err) {
        console.warn("[FeedConfig] 无法保存配置缓存", err);
      }
      console.info("[FeedConfig] 已读取远程配置", url);
      return { ids, source: "remote" };
    } catch (err) {
      console.warn("[FeedConfig] 远程配置不可用", url, err);
      const message = err instanceof Error ? err.message : String(err);
      const status = message.match(/status=(\d+)/);
      if (/timeout/i.test(message)) error = "远程请求超时";
      else if (status) error = `HTTP ${status[1]}`;
      else if (/domain|合法域名/i.test(message)) error = "请求域名校验失败";
      else if (err instanceof SyntaxError) error = "JSON 解析失败";
      else if (message.includes("snackPinch.old")) error = message;
      else error = "远程请求失败";
    }
    // 仅在请求或解析失败时回退，避免用历史 ID 覆盖新配置中已停用的入口。
    try {
      const cached = sys.localStorage.getItem(cacheKey);
      if (cached) {
        const ids = this.readIds(JSON.parse(cached));
        console.info("[FeedConfig] 已读取上次成功的配置", url);
        return { ids, source: "cache", error };
      }
    } catch (err) {
      console.warn("[FeedConfig] 缓存不可用", err);
    }
    return { ids: null, source: "failed", error };
  }
}
