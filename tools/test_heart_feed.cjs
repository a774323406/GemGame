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
let state = {active:true, mode:'acquisition', contentId:'CONTENT17554025730', entered:false};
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
async function entry() {
 const scene = new Scene();
 scene.prepareScene = scene.loadAssets = async()=>{};
 scene.refreshToolBadges=()=>{};
 scene.loadLevel=async level=>{scene.levelIndex=level;scene.ensureUnlocksForCurrentLevel();return false;};
 await scene.start();return scene;
}
(async()=>{
 const config = load('framework/Platform/FeedRevisitConfig.ts');
 assert(config.isConfiguredFeedAcquisitionContentId(state.contentId));
 assert.equal(config.isConfiguredFeedAcquisitionContentId('CONTENT16082560258'), false);
 assert.equal(new Loader().resolveFeedEntry().sceneName,'GameScene','level 1 feed routes to the puzzle');
 const scene = await entry();
 assert.equal(scene.levelIndex,1);
 assert.equal(scene.hasPendingTutorialForCurrentLevel(),true);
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

 assert.equal(storage.has('gem_sort_level'),false);
 assert.equal(tutorial.isCoreGuideDone(),false);
 assert.equal(tutorial.isTrayExpandUnlocked(),false);
 for(const tool of ['magic','brush','magnet']) {
  assert.equal(inventory.isUnlocked(tool),false);
  assert.equal(inventory.getCount(tool),0);
  assert.equal(inventory.isUnlockRewardGranted(tool),false);
 }
 const win = await entry();
 win.levelData={};win.blocks=[{location:'board',collapsed:true}];
 win.clearTutorialPresentation=win.resetCountdownWarning=win.openPassPanel=()=>{};
 win.checkWin();assert.equal(storage.get('gem_sort_level'),'2','first win persists level 2 before navigating');
 inventory.add('magic',2);storage.set('gem_sort_level','20');
 tutorial.completeCoreGuide();
 const veteran=await entry();
 assert.equal(veteran.levelIndex,1);
 assert.equal(veteran.hasPendingTutorialForCurrentLevel(),false);
 assert.equal(storage.get('gem_sort_level'),'20','entering the feed preserves existing progress');
 assert.equal(inventory.getCount('magic'),2);
 veteran.levelData={};veteran.blocks=[{location:'board',collapsed:true}];
 veteran.clearTutorialPresentation=veteran.resetCountdownWarning=veteran.openPassPanel=()=>{};
 veteran.checkWin();assert.equal(storage.get('gem_sort_level'),'15');
 storage.clear();state={active:false,mode:'none',contentId:''};
 const normal=await entry();assert.equal(normal.levelIndex,1);assert(!tutorial.isCoreGuideDone());assert(!inventory.isUnlocked('magic'));
 state={active:true,mode:'acquisition',contentId:'unknown'};assert.equal(new Loader().resolveFeedEntry().sceneName,'NewMainScene');
 console.log('Puzzle feed checks passed for level 1, tutorial state, saved progress and the retired heart entry.');
})().catch(e=>{console.error(e);process.exitCode=1;});
