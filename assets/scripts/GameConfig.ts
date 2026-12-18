import { EnvTool } from "./framework/Platform/sdk/EnvTool";

export const GameConfig = {
  // 推荐流 ID 配置。抖音读远程 JSON，编辑器默认读 res Bundle。抓鸭子仍用固定入口。
  isRemoteConfig: EnvTool.isByteDanceMiniGame(),
  cdnOrigin: "https://chrzfc888888.com",
  remoteConfigPath: "yddbjd/testconfig/config.json",
  localConfigBundleName: "res",
  localConfigPath: "config", // JsonAsset 路径不带 .json
  // 预览时补收稍后到达的推荐流 ID，并为远程配置请求附加时间戳。
  feedDiagnosticsEnabled: true,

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
