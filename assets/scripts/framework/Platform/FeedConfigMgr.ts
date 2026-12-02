import { sys } from "cc";
import { GameConfig } from "../../GameConfig";
import { ResourceManager } from "../ResourceManager";
import { isValidFeedContentId } from "./FeedRevisitConfig";
import { EnvTool } from "./sdk/EnvTool";

/** 读取 Test 推荐流入口的新旧 ID，同一次启动共用一次读取。 */
export class FeedConfigMgr {
  private static loading: Promise<string[]> | null = null;

  public static async matchesTestEntry(contentId: string): Promise<boolean> {
    if (!this.loading) this.loading = this.loadIds();
    return (await this.loading).indexOf(contentId) >= 0;
  }

  private static readIds(data: any): string[] {
    const pair = data?.feedRoutes?.test;
    if (typeof pair?.oldId !== "string" || typeof pair?.newId !== "string") {
      throw new Error("配置缺少 feedRoutes.test.oldId 或 newId");
    }
    const ids = [pair.oldId.trim(), pair.newId.trim()].filter(Boolean);
    if (ids.some(id => !isValidFeedContentId(id))) throw new Error("Test 推荐流 ID 格式无效");
    return ids;
  }

  private static async loadIds(): Promise<string[]> {
    if (!GameConfig.isRemoteConfig) {
      const { localConfigBundleName, localConfigPath } = GameConfig;
      try {
        const data = await ResourceManager.ins.loadBundleJson(localConfigBundleName, localConfigPath);
        const ids = this.readIds(data);
        console.info("[FeedConfig] 已读取本地配置", localConfigBundleName, localConfigPath);
        return ids;
      } catch (err) {
        console.warn("[FeedConfig] 本地配置不可用", err);
        return [];
      }
    }
    let envType: string | undefined;
    try {
      envType = EnvTool.getMiniGameApi()?.getEnvInfoSync?.()?.microapp?.envType;
    } catch (err) {
      console.warn("[FeedConfig] 无法获取抖音环境，使用测试配置", err);
    }
    const production = envType === "production" || envType === "gray";
    const path = production ? GameConfig.remoteProductionConfigPath : GameConfig.remoteTestConfigPath;
    const cacheKey = `gem_feed_config:${GameConfig.configVersion}:${path}`;
    const configUrl = `${GameConfig.cdnOrigin}/${GameConfig.remoteConfigDir}/${path}`;
    const url = production ? configUrl : `${configUrl}?_cfg_t=${Date.now()}`;
    try {
      const data = await ResourceManager.ins.loadRemoteJson(url, 3000);
      const ids = this.readIds(data);
      try {
        sys.localStorage.setItem(cacheKey, JSON.stringify(data));
      } catch (err) {
        console.warn("[FeedConfig] 无法保存缓存", err);
      }
      console.info("[FeedConfig] 已读取 CDN 配置", path);
      return ids;
    } catch (err) {
      console.warn("[FeedConfig] CDN 配置不可用", path, err);
    }
    try {
      const cached = sys.localStorage.getItem(cacheKey);
      if (cached) {
        const ids = this.readIds(JSON.parse(cached));
        console.info("[FeedConfig] 已读取上次成功的配置", path);
        return ids;
      }
    } catch (err) {
      console.warn("[FeedConfig] 忽略无效缓存", err);
    }
    return [];
  }
}
