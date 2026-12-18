// Controller/storage checks; no Cocos renderer or Douyin host required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('/Applications/Cocos/Creator/3.8.5/CocosCreator.app/Contents/Resources/app.asar.unpacked/node_modules/typescript');
const storage = new Map();
const localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
class Stub { clone() { return new Stub(); } }
Stub.EventType={TOUCH_START:'touch-start'};
Stub.WHITE = new Stub(); Stub.ONE = new Stub();
const cc = new Proxy({ _decorator: { ccclass: () => c => c, property: (...args) => args.length >= 2 ? undefined : () => {} }, Component: Stub, sys: {localStorage} }, {get: (o,k) => o[k] ?? Stub});
const config = JSON.parse(fs.readFileSync('assets/res/config.json','utf8'));
let state = {active:true, mode:'acquisition', contentId:config.heart.new, entered:false};
const feed = {init(){}, isActive:()=>state.active, isAcquisition:()=>state.mode==='acquisition', isRevisit:()=>state.mode==='revisit', getState:()=>state, getContentId:()=>state.contentId, addListener(){}, activateFromFirstTouch(){state={...state,entered:true};}};
let scheduled = 0, cancelled = 0, validity;
const audioCalls=[];let adBusy=false;
const audio={pauseAll(){audioCalls.push("pause");},resumeAll(){audioCalls.push("resume");},playDefaultBgm(){audioCalls.push("bgm");},restartMusic(name){audioCalls.push("restart:"+name);}};
const ads = {scheduleFeedEntryInterstitial(fn){scheduled++;validity=fn;},cancelFeedEntryInterstitial(){cancelled++;}};
const cache = {};
function load(file) {
 if(cache[file]) return cache[file];
 const exports = {}; cache[file] = exports;
 const code = ts.transpileModule(fs.readFileSync('assets/scripts/'+file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,experimentalDecorators:true}}).outputText;
 vm.runInNewContext(code,{exports,console,require(name){
  if(name==='cc') return cc;
  if(name.endsWith('/ADController')) return {adc:ads};
  if(name.endsWith('/PlayData')) return {default:{Instance:{ispause:false}}};
  if(name.endsWith('/AudioManager')) return {default:audio};
  if(name.endsWith("/gamePrefabMgr")) return {soundName:{bgm:"bgm"}};
  if(name.endsWith("/SdkUtils")) return {SdkUtils:{isFullscreenAdBusy:()=>adBusy}};
  if(name.endsWith('/FeedAcquisitionService')) return {FeedAcquisitionService:feed};
  for(const path of ['ToolInventory.ts','data/TutorialProgress.ts','framework/Platform/FeedRevisitConfig.ts','framework/GameSceneBundle.ts']) if(name.endsWith('/'+path.split('/').pop().replace('.ts',''))) return load(path);
  return {};
 }});
 return exports;
}
const {ToolInventory: inventory} = load('ToolInventory.ts');
const {TutorialProgress: tutorial} = load('data/TutorialProgress.ts');
const {gameScene: Scene} = load('gameScene.ts');
const {loadScene: Loader} = load('loadScene.ts');
const entries = load('framework/Platform/FeedConfigMgr.ts').FeedConfigMgr.readEntries(config);
state.configEntry = entries.get(state.contentId);
async function entry() {
 const scene = new Scene();
 scene.prepareScene = scene.loadAssets = async()=>{};
 scene.refreshToolBadges=()=>{};
 scene.loadLevel=async level=>{scene.levelIndex=level;scene.ensureUnlocksForCurrentLevel();return false;};
 await scene.start();return scene;
}
(async()=>{
 assert.equal(new Loader().resolveFeedEntry().sceneName,'GameScene','heart content ID routes to gem game');
 const scene = await entry();
 assert.equal(scene.levelIndex,8);
 scene.node={isValid:true,on(){},off(){}};scene.feedSceneReady=true;
 scene.syncCountdownWarningState=()=>{};
 scene.applyFeedState(state);assert.equal(scheduled,0,'preview must not schedule an ad');assert.equal(audioCalls.length,0,'preview remains silent');
 state={...state,entered:true};scene.applyFeedState(state);
 assert(audioCalls.includes('bgm'),'real feed entry starts BGM');
 scene.onFeedFallbackTouch();assert(audioCalls.includes('restart:bgm'),'first real touch recovers host-blocked music');
 assert.equal(scheduled,1,'feed entry must join the shared interstitial scheduler');assert(validity());
 scene.applyFeedState(state);assert.equal(scheduled,1,'duplicate feed entry must not reschedule');
 state={...state,exited:true};scene.applyFeedState(state);assert(cancelled>0);assert(!validity());assert.equal(audioCalls.at(-1),'pause');assert.equal(scene.feedAudioTouched,false);
 state={...state,exited:false};scene.applyFeedState(state);assert.equal(scheduled,2,'reentry schedules again');assert.equal(audioCalls.at(-1),'bgm');
 const before=audioCalls.length;adBusy=true;scene.onFeedFallbackTouch();assert.equal(audioCalls.length,before,'touch cannot restart BGM over an ad');adBusy=false;
 scene.destroying=true;assert(!validity(),'destroyed scene invalidates pending ad');scene.destroying=false;
 scene.feedMode=false;assert(!validity(),'leaving feed invalidates pending ad');scene.feedMode=true;

 assert.equal(storage.get('gem_sort_level'),'8');
 assert(tutorial.isCoreGuideDone() && tutorial.isTrayExpandGuideDone() && tutorial.isTrayExpandUnlocked());
 for(const tool of ['magic','brush','magnet']) {
  assert(inventory.isUnlocked(tool) && inventory.isGuideDone(tool));
  assert.equal(inventory.getCount(tool),0);
  assert.equal(inventory.grantUnlockReward(tool),false,'no deferred free rewards');
 }
 assert.equal(scene.hasPendingTutorialForCurrentLevel(),false);
 scene.feedMode=false;scene.feedAcquisition=false;scene.heartFeedMode=false;scene.levelIndex=9;scene.ensureUnlocksForCurrentLevel();
 assert.equal(scene.hasPendingTutorialForCurrentLevel(),false);
 assert.deepEqual(JSON.parse(JSON.stringify(inventory.getAll())),{magic:0,brush:0,magnet:0});
 state={...state,contentId:config.heart.old,configEntry:entries.get(config.heart.old)};
 const win = await entry();
 assert.equal(win.levelIndex,8);
 win.levelData={};win.blocks=[{location:'board',collapsed:true}];
 win.clearTutorialPresentation=win.resetCountdownWarning=win.openPassPanel=()=>{};
 win.checkWin();assert.equal(storage.get('gem_sort_level'),'9','win persists level 9 before navigating');
 inventory.add('magic',2);storage.set('gem_sort_level','20');
 const veteran=await entry();assert.equal(storage.get('gem_sort_level'),'15');assert.equal(inventory.getCount('magic'),2);
 veteran.levelData={};veteran.blocks=[{location:'board',collapsed:true}];
 veteran.clearTutorialPresentation=veteran.resetCountdownWarning=veteran.openPassPanel=()=>{};
 veteran.checkWin();assert.equal(storage.get('gem_sort_level'),'15');
 storage.clear();state={active:false,mode:'none',contentId:''};
 const normal=await entry();assert.equal(normal.levelIndex,1);assert(!tutorial.isCoreGuideDone());assert(!inventory.isUnlocked('magic'));
 state={active:true,mode:'acquisition',contentId:'unknown'};assert.equal(new Loader().resolveFeedEntry().sceneName,'NewMainScene');
 console.log('heart feed: routing, level 8, skipped tutorials, zero gifts, later levels, repeat entry, existing inventory/progress and normal entry passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
