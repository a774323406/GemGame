import { EnvTool } from "./framework/Platform/sdk/EnvTool";

export const GameConfig = {
  // 推荐流配置。测试和正式文件路径都相对于 CDN 公共目录。
  isRemoteConfig: EnvTool.isByteDanceMiniGame(), // 编辑器预览读本地 config，抖音小游戏读 CDN
  cdnOrigin: "https://cdn-res1.ziyouxi.com",
  remoteConfigDir: "test/other",
  remoteTestConfigPath: "testconfig/config.json",
  configVersion: "1.0.0",
  get remoteProductionConfigPath(): string {
    return `config/config${this.configVersion}.json`;
  },
  localConfigBundleName: "config",
  localConfigPath: "config", // Bundle 内的 JsonAsset 路径，省略 .json

  debugLogEnabled: EnvTool.isByteDanceMiniGame() ? false : true,
  showAd: EnvTool.isByteDanceMiniGame() ? true : false, // 是否显示广告
  // 抖音开放平台「分享管理」中的素材 ID。当前素材审核通过后即可直接生效。
  shareTemplateId: "82bm97b3hb7a7c1d7j",
  shareTitle: "一起来拼豆吧",
  shareDescription: "邀请好友一起挑战宝石分类",
};

/**
 * 保留原始 console.log，避免重复应用配置时把已经禁用的空函数当成原实现。
 * warn / error 不属于普通调试打印，始终保留，便于正式环境排查故障。
 */
const originalConsoleLog = console.log.bind(console);
const disabledConsoleLog: typeof console.log = () => {};

export function applyDebugLogConfig(): void {
  console.log = GameConfig.debugLogEnabled ? originalConsoleLog : disabledConsoleLog;
}

// GameConfig 会在启动场景加载 SdkUtils 时初始化，因此能统一接管后续业务日志。
applyDebugLogConfig();
