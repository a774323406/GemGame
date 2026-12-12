/** 拼豆推荐流从第 1 关开始。 */
export const FEED_PUZZLE_LEVEL1_CONTENT_ID: string = "CONTENT17554025730";

/**
 * 颠球挑战推荐流方案 ID。
 * 加载页会根据该 ID 自动路由到 JuggleBallGameScene。
 */
export const FEED_JUGGLE_CONTENT_ID = "CONTENT16964270594";

/**
 * 颠球挑战第二关推荐流方案 ID。
 * 该方案直接进入 JuggleBallGameScene 第二关。
 */
export const FEED_JUGGLE_LEVEL2_CONTENT_ID = "CONTENT14759731202";

/** 抓鸭子挑战推荐流方案，直接进入 DuckGrabFeedGameScene。 */
export const FEED_DUCK_GRAB_CONTENT_ID = "CONTENT16964270338";

/** 外卖精准投送推荐流方案，直接进入 FoodDeliveryFeedGameScene。 */
export const FEED_FOOD_DELIVERY_CONTENT_ID = "CONTENT17597184258";
/** 新增获客方案；保留原 ID 兼容已有推荐流入口。 */
export const FEED_FOOD_DELIVERY_EXTRA_CONTENT_ID = "CONTENT15773045506";

/** 套大鹅推荐流方案，直接进入 WhiteGooseFeedGameScene。 */
export const FEED_WHITE_GOOSE_CONTENT_ID = "CONTENT16249092354";

/** 口算大挑战推荐流方案，直接进入 MathExamFeedGameScene。 */
export const FEED_MATH_EXAM_CONTENT_ID: string = "CONTENT16249092098";

/** 复访方案已在抖音后台下线：暂停订阅、排期上报与奖励；获客直玩不受影响。 */
export const FEED_REVISIT_ENABLED = false;

/**
 * 抖音推荐流直玩复访版配置。
 *
 * 恢复前须核对后台实际复访 Content_ID，不能直接复用获客 ID。
 * 原方案随玩法删除而清空。后台路径：运营 -> 能力中心 ->
 * 推荐流直玩游戏能力 -> 复访能力。该方案必须处于已上线状态才能承接正式流量。
 */
export const FEED_REVISIT_CONTENT_ID: string = "";

/** 抖音固定场景：3 = 重要事件掉落。 */
export const FEED_REVISIT_SCENE = 3;

/** 为后续重新配置的复访保留通用事件标识；当前复访停用。 */
export const FEED_REVISIT_EVENT = "game_challenge";

/** 以下随机关卡配置仅用于兼容改版前已经投放的复访 extra。 */
export const FEED_REVISIT_CHALLENGE_MIN_SECONDS = 120;
export const FEED_REVISIT_CHALLENGE_MAX_SECONDS = 180;

/**
 * 旧版复访仍可进入的拼豆关卡。
 */
export const FEED_REVISIT_CHALLENGE_LEVELS = [
  7, 8, 10, 11, 13, 15,
] as const;

/** 识别已投放的旧关卡标识，进入时映射到现有关卡。 */
export const FEED_REVISIT_LEGACY_CHALLENGE_LEVELS = [
  17, 19, 20, 25, 26, 27, 31, 33, 34, 36, 40, 42, 45, 46, 47, 222, 300,
] as const;

/** 测试/预览版便于真机验收；正式版保持每日一次。 */
export const FEED_REVISIT_TEST_DELAY_MS = 60 * 1000;
export const FEED_REVISIT_PRODUCTION_DELAY_MS = 24 * 60 * 60 * 1000;

export function isFeedRevisitChallengeLevel(level: number): boolean {
  return (FEED_REVISIT_CHALLENGE_LEVELS as readonly number[]).indexOf(level) >= 0;
}

export function pickFeedRevisitChallengeLevel(randomValue = Math.random()): number {
  const normalizedRandom = Number.isFinite(randomValue)
    ? Math.min(0.999999999, Math.max(0, randomValue))
    : 0;
  const index = Math.floor(normalizedRandom * FEED_REVISIT_CHALLENGE_LEVELS.length);
  return FEED_REVISIT_CHALLENGE_LEVELS[index];
}

/** 仅供旧版 GameScene 入口兼容；新的推荐流入口不会调用。 */
export function resolveFeedRevisitChallengeLevel(extra: string): number {
  try {
    const level = Number(JSON.parse(extra || "{}")?.level);
    if (isFeedRevisitChallengeLevel(level)) return level;
  } catch {
    // 交给随机候选兜底。
  }
  return pickFeedRevisitChallengeLevel();
}

/** extra 必须少于 100 字符；新版挑战不再写入随机关卡编号。 */
export function createFeedRevisitExtra(readyAt: number): string {
  return JSON.stringify({
    event: FEED_REVISIT_EVENT,
    readyAt,
  });
}

/** 狂暴摩托推荐流方案。 */
export const FEED_MOTO_RACE_CONTENT_ID = "CONTENT16277329410";
/** 新增获客方案；保留原 ID 兼容已有推荐流入口。 */
export const FEED_MOTO_RACE_EXTRA_CONTENT_ID = "CONTENT15687335682";

/** 飞碟射击推荐流方案，直接进入 ClayPigeonGameScene。 */
export const FEED_CLAY_PIGEON_CONTENT_ID: string = "CONTENT15927357954";

/** 漂移推荐流获客方案。 */
export const FEED_DRIFT_CONTENT_ID: string = "CONTENT16146470658";
/** 新增获客方案；保留原 ID 兼容已有推荐流入口。 */
export const FEED_DRIFT_EXTRA_CONTENT_ID = "CONTENT15644009218";

/** 劈砖挑战推荐流方案，直接进入 BrickChopFeedGameScene。 */
export const FEED_BRICK_CHOP_CONTENT_ID = "CONTENT17584441090";

/** 双鸭跳跃推荐流方案，使用 kdzzz 专属 ID。 */
export const FEED_ROPE_DUCK_CONTENT_ID = "CONTENT17584441346";

/** 货车叠叠高推荐流方案，直接进入 TruckStackFeedGameScene。 */
export const FEED_TRUCK_STACK_CONTENT_ID = "CONTENT17505945858";

/** 果冻压压乐推荐流方案，直接进入 JellyCrushFeedGameScene。 */
export const FEED_JELLY_CRUSH_CONTENT_ID = "CONTENT17489819906";

/** 空投救援推荐流方案，直接进入 AirdropRescueFeedGameScene。 */
export const FEED_AIRDROP_RESCUE_CONTENT_ID: string = "CONTENT17525452802";

/** 弹珠入瓶推荐流方案，直接进入 MarbleBottleFeedGameScene。 */
export const FEED_MARBLE_BOTTLE_CONTENT_ID: string = "CONTENT17539465474";

/** 绝不落地推荐流方案，直接进入 KnifeClimbFeedGameScene。 */
export const FEED_KNIFE_CLIMB_CONTENT_ID: string = "CONTENT17318860802";

/** 果皮转转削推荐流方案，直接进入 OrbitPeelFeedGameScene。 */
export const FEED_ORBIT_PEEL_CONTENT_ID: string = "CONTENT17554025474";

/** 薄片小厨推荐流方案，直接进入 VeggieSliceFeedGameScene。 */
export const FEED_VEGGIE_SLICE_CONTENT_ID: string = "CONTENT17553720066";

/** 点心捏捏铺推荐流方案，直接进入 SnackPinchFeedGameScene。 */
export const FEED_SNACK_PINCH_CONTENT_ID: string = "CONTENT17553409794";

/** 辣条对决推荐流方案，待配置 kdzzz 专属 ID。 */
export const FEED_SPICE_DUEL_CONTENT_ID: string = "xx";

/** 果蔬打靶摊推荐流方案，待配置 kdzzz 专属 ID。 */
export const FEED_PRODUCE_RANGE_CONTENT_ID: string = "xx";

/** 冰湖捕鱼推荐流方案，待配置 kdzzz 专属 ID。 */
export const FEED_ICE_FISHING_CONTENT_ID: string = "xx";

/** 正在使用的获客入口；供缺少渠道字段的推荐流预览识别，排除占位及已停用 ID。 */
export function isConfiguredFeedAcquisitionContentId(contentId: string): boolean {
  if (!contentId || contentId === "xx") return false;
  const configuredIds: readonly string[] = [
    FEED_PUZZLE_LEVEL1_CONTENT_ID,
    FEED_JUGGLE_CONTENT_ID,
    FEED_JUGGLE_LEVEL2_CONTENT_ID,
    FEED_DUCK_GRAB_CONTENT_ID,
    FEED_FOOD_DELIVERY_CONTENT_ID,
    FEED_BRICK_CHOP_CONTENT_ID,
    FEED_ROPE_DUCK_CONTENT_ID,
    FEED_TRUCK_STACK_CONTENT_ID,
    FEED_JELLY_CRUSH_CONTENT_ID,
    FEED_AIRDROP_RESCUE_CONTENT_ID,
    FEED_MARBLE_BOTTLE_CONTENT_ID,
    FEED_KNIFE_CLIMB_CONTENT_ID,
    FEED_ORBIT_PEEL_CONTENT_ID,
    FEED_VEGGIE_SLICE_CONTENT_ID,
    FEED_SNACK_PINCH_CONTENT_ID,
    FEED_SPICE_DUEL_CONTENT_ID,
    FEED_PRODUCE_RANGE_CONTENT_ID,
    FEED_ICE_FISHING_CONTENT_ID,
  ];
  return configuredIds.indexOf(contentId) >= 0;
}
