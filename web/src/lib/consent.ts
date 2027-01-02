// Consent manager (Phase 3 slice D): EEA/UK/CH visitors get NO ad or
// analytics network script before an explicit choice. Funding Choices
// (Google's certified CMP, loaded in Base.astro) is the primary surface;
// this manager is the enforcement layer underneath it plus a fallback
// banner when Funding Choices is absent/blocked, so consent can never
// again be "promised but impossible" (audit 09 L-1).
//
// Contract for every network loader on the site:
//   window.__rpOnConsent("ads" | "analytics", fn)
// fn runs immediately if that purpose is already granted, else it is
// queued and runs only if/when the visitor grants it. Nothing in the
// queue touches the network while queued.
//
// Region: same-origin /cdn-cgi/trace (Cloudflare) loc=XX, cached per
// session. Unknown region is treated as consent-required (fail-safe).
// Outside EEA/UK/CH the previous granted-by-default behaviour is kept,
// except Global Privacy Control and a stored opt-out always win.

export const EEA_UK_CH = [
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE",
  "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT",
  "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO", "GB", "CH",
] as const;

export const CONSENT_STORAGE_KEY = "rp_consent_v1";

/** Wrap a `<script>...</script>` fragment so its body only executes
 *  after ads consent. Empty input stays empty. */
export const gateAdsHtml = (html: string): string => {
  if (!html) return "";
  const inner = html.replace(/^<script[^>]*>/, "").replace(/<\/script>\s*$/, "");
  return `<script>window.__rpOnConsent&&window.__rpOnConsent("ads",function(){${inner}});</script>`;
};

const CONSENT_JS_RAW = `(function(){
if(window.__rpConsentInit)return;window.__rpConsentInit=1;
var EEA=${JSON.stringify(EEA_UK_CH)};
var KEY=${JSON.stringify(CONSENT_STORAGE_KEY)};
var queue={ads:[],analytics:[]};
var state={ads:false,analytics:false,decided:false,region:null,required:true};
var ran={ads:false,analytics:false};
function stored(){try{var s=JSON.parse(localStorage.getItem(KEY)||"null");return s&&s.v===1?s:null}catch(e){return null}}
function save(src){try{localStorage.setItem(KEY,JSON.stringify({v:1,ads:!!state.ads,analytics:!!state.analytics,ts:Date.now(),region:state.region,src:src||"user"}))}catch(e){}}
function gtagUpdate(){
  if(typeof window.gtag!=="function")return;
  window.gtag("consent","update",{
    ad_storage:state.ads?"granted":"denied",
    ad_user_data:state.ads?"granted":"denied",
    ad_personalization:state.ads?"granted":"denied",
    analytics_storage:state.analytics?"granted":"denied"});
}
function flush(kind){
  if(!state[kind])return;
  var fns=queue[kind];queue[kind]=[];
  fns.forEach(function(fn){ran[kind]=true;try{fn()}catch(e){}});
}
function apply(reloadIfWithdrawn){
  var wasAds=ran.ads,wasAn=ran.analytics;
  // Attrs BEFORE flush: pending CSS hides every slot (display:none), so
  // a loader flushed first measured clientWidth 0 and assigned nothing.
  document.documentElement.setAttribute("data-rp-consent",state.decided?(state.ads||state.analytics?"some":"denied"):"pending");document.documentElement.setAttribute("data-rp-ads-consent",state.decided?(state.ads?"granted":"denied"):"pending");
  gtagUpdate();flush("ads");flush("analytics");
  try{document.dispatchEvent(new CustomEvent("rp-consent",{detail:{ads:state.ads,analytics:state.analytics,region:state.region}}))}catch(e){}
  // Already-loaded network scripts cannot be unloaded; a withdrawal
  // after they ran only truly takes effect on a clean page.
  if(reloadIfWithdrawn&&((wasAds&&!state.ads)||(wasAn&&!state.analytics)))location.reload();
}
window.__rpOnConsent=function(kind,fn){
  if(kind!=="ads"&&kind!=="analytics")return;
  if(state.decided&&state[kind]){ran[kind]=true;try{fn()}catch(e){}return}
  queue[kind].push(fn);
};
// Real source per decision (2027-01-02 no-creative audit): every path
// used to save src:"user", so a TCF/tcloaded-derived denial (purposes
// 2-4 false before any choice) persisted as a permanent user rejection
// and ads never re-asked. Sources: "banner" = fallback-banner click
// (a real user choice, honoured), "tcf" = Funding Choices
// useractioncomplete (real choice, honoured), "tcloaded" = CMP load
// state (NOT a choice: a denial from it is never persisted), "user" =
// rpConsent grant/withdraw. A stored denial whose src is none of
// user/banner/tcf (tcloaded-era or legacy no-src) is re-askable.
function decide(ads,analytics,reload,src){
  state.ads=!!ads;state.analytics=!!analytics;state.decided=true;state.src=src||"user";
  if(!(src==="tcloaded"&&!state.ads))save(state.src);
  hideBanner();apply(reload);
}
function realChoice(cur){return !!cur&&(cur.src==="banner"||cur.src==="tcf"||cur.src==="withdraw")}
// ---- fallback banner (Funding Choices absent/blocked) ----
var banner=null;
function strings(){return window.__rpConsentStrings||{}}
function hideBanner(){if(banner){banner.remove();banner=null}}
function showBanner(){
  // No Capacitor exclusion: in the app shell the footer Privacy
  // choices link called showBanner() and nothing appeared, and an
  // EEA app visitor with no Funding Choices surface could never
  // decide at all (queue sealed, analytics/ads pending forever).
  if(banner)return;
  var s=strings();
  banner=document.createElement("div");
  banner.id="rp-consent";banner.setAttribute("role","dialog");
  banner.setAttribute("aria-label",s.title||"Privacy choices");
  banner.style.cssText="position:fixed;inset-inline:0;bottom:0;z-index:2147483000;background:var(--card,#fff);color:var(--ink,#141d33);border-top:2px solid var(--gold,#c9a227);padding:14px 16px calc(14px + env(safe-area-inset-bottom));box-shadow:0 -8px 30px rgba(0,0,0,.18);font:inherit";
  var cur=stored();
  banner.innerHTML=
    '<div style="max-width:880px;margin:0 auto;display:flex;flex-wrap:wrap;gap:10px;align-items:center">'+
    '<div style="flex:1 1 320px;min-width:260px"><strong></strong><div data-rp-cbody style="margin-top:4px;font-size:.92em;line-height:1.45"></div>'+
    '<div data-rp-csettings hidden style="margin-top:10px;display:flex;gap:18px;flex-wrap:wrap">'+
    '<label style="display:flex;gap:6px;align-items:center;min-height:48px"><input type="checkbox" data-rp-cads style="width:24px;height:24px;flex:none"> <span data-rp-cads-l></span></label>'+
    '<label style="display:flex;gap:6px;align-items:center;min-height:48px"><input type="checkbox" data-rp-can style="width:24px;height:24px;flex:none"> <span data-rp-can-l></span></label></div></div>'+
    '<div style="display:flex;gap:8px;flex-wrap:wrap">'+
    '<button type="button" data-rp-creject style="min-height:48px;padding:10px 16px;border-radius:10px;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer"></button>'+
    '<button type="button" data-rp-csettings-btn style="min-height:48px;padding:10px 16px;border-radius:10px;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer"></button>'+
    '<button type="button" data-rp-csave hidden style="min-height:48px;padding:10px 16px;border-radius:10px;border:0;background:#141d33;color:#fff;cursor:pointer"></button>'+
    '<button type="button" data-rp-caccept style="min-height:48px;padding:10px 18px;border-radius:10px;border:0;background:#c9a227;color:#141d33;font-weight:700;cursor:pointer"></button>'+
    "</div></div>";
  banner.querySelector("strong").textContent=s.title||"Your privacy choices";
  banner.querySelector("[data-rp-cbody]").textContent=s.body||"We use cookies for ads and analytics only with your consent. You can accept, reject, or choose per purpose, and change your mind any time from Privacy choices in the footer.";
  banner.querySelector("[data-rp-cads-l]").textContent=s.ads||"Ads";
  banner.querySelector("[data-rp-can-l]").textContent=s.analytics||"Analytics";
  var bA=banner.querySelector("[data-rp-caccept]"),bR=banner.querySelector("[data-rp-creject]"),
      bS=banner.querySelector("[data-rp-csettings-btn]"),bSave=banner.querySelector("[data-rp-csave]"),
      panel=banner.querySelector("[data-rp-csettings]"),
      cAds=banner.querySelector("[data-rp-cads]"),cAn=banner.querySelector("[data-rp-can]");
  bA.textContent=s.accept||"Accept all";bR.textContent=s.reject||"Reject all";
  bS.textContent=s.settings||"Settings";bSave.textContent=s.save||"Save choices";
  cAds.checked=cur?!!cur.ads:false;cAn.checked=cur?!!cur.analytics:false;
  bA.onclick=function(){decide(true,true,true,"banner")};
  bR.onclick=function(){decide(false,false,true,"banner")};
  bS.onclick=function(){panel.hidden=false;bSave.hidden=false;bS.hidden=true;cAds.focus()};
  bSave.onclick=function(){decide(cAds.checked,cAn.checked,true,"banner")};
  document.body.appendChild(banner);
}
// ---- Funding Choices / TCF integration ----
var fcSettled=false,fcShown=false,tcfWatched=false,tcfTimer=null;
function watchTcf(){
  if(tcfWatched)return true;
  if(typeof window.__tcfapi!=="function")return false;
  try{
    tcfWatched=true;
    window.__tcfapi("addEventListener",2,function(tc,ok){
      if(!ok||!tc)return;
      if(tc.eventStatus==="cmpuishown"){fcShown=true;hideBanner();return}
      if(tc.gdprApplies===false&&!navigator.globalPrivacyControl){fcSettled=true;decide(true,true,false,"tcf");return}
      var p=(tc.purpose&&tc.purpose.consents)||{};
      var ads=!!(p[1]&&(p[2]||p[3]||p[4]));
      // tcloaded grant syncs over a stored local denial (returning FC
      // consent); tcloaded denial before choice never decides.
      if(tc.eventStatus!=="useractioncomplete"&&!(tc.eventStatus==="tcloaded"&&ads))return;
      if(state.decided&&state.ads&&tc.eventStatus!=="useractioncomplete")return;
      fcSettled=true;decide(ads,!!p[1],tc.eventStatus==="useractioncomplete",tc.eventStatus==="tcloaded"?"tcloaded":"tcf");
    });
    return true;
  }catch(e){tcfWatched=false;return false}
}
function watchTcfRetry(){
  if(watchTcf())return;
  var n=0;clearInterval(tcfTimer);
  tcfTimer=setInterval(function(){if(watchTcf()||++n>40)clearInterval(tcfTimer)},250);
}
function maybeBanner(){
  if(state.decided||!state.required)return;
  watchTcfRetry();
  setTimeout(function(){if(!state.decided&&!fcSettled&&!fcShown)showBanner()},4000);
}
// ---- boot ----
function boot(region){
  state.region=region||null;
  state.required=!region||EEA.indexOf(region)>=0;
  var gpc=!!(navigator.globalPrivacyControl);
  var cur=stored();
  // 2027-01-01: a stored denial may be poisoned by the old tcloaded
  // bug (written with no user choice). Outside EEA/UK/CH consent is
  // not required, so a known non-EEA region re-grants instead of
  // honouring that stale denial forever; EEA/unknown still honours
  // the stored choice, and GPC below still wins everywhere.
  if(cur&&!realChoice(cur)&&!cur.ads&&!state.required&&!gpc){state.ads=true;state.analytics=true;state.decided=true;hideBanner();apply(false);return}
  if(cur&&!realChoice(cur)&&!cur.ads&&state.required&&!gpc){
    // Derived/legacy denial in a consent-required region: not a user
    // rejection, so re-ask (FC first, fallback banner) instead of
    // sealing the queue forever. GPC below still wins outright.
    state.ads=false;state.analytics=!!cur.analytics;state.decided=false;
    apply(false);maybeBanner();return}
  if(cur){state.ads=!!cur.ads;state.analytics=!!cur.analytics;state.decided=true;state.src=cur.src||null;
    if(gpc){state.ads=false;state.analytics=false}
    apply(false);
    // Stored denial + FC may still present (legacy poison): watch for
    // a real useractioncomplete override; no banner nag for real choices.
    if(state.required&&!gpc)watchTcfRetry();
    return}
  if(gpc){state.ads=false;state.analytics=false;state.decided=true;apply(false);return}
  if(!state.required){state.ads=true;state.analytics=true;state.decided=true;hideBanner();apply(false);return}
  apply(false);maybeBanner();
}
window.rpConsent={
  open:function(){showBanner()},
  withdraw:function(){decide(false,false,true,"withdraw")},
  grant:function(){decide(true,true,false)},
  state:function(){return{ads:state.ads,analytics:state.analytics,decided:state.decided,region:state.region,required:state.required,gpc:!!navigator.globalPrivacyControl,src:state.src||null}}
};
document.addEventListener("click",function(e){
  var t=e.target&&e.target.closest?e.target.closest("[data-rp-consent-open]"):null;
  if(t){e.preventDefault();showBanner()}
});
var BADREG={XX:1,T1:1,A1:1,A2:1,EU:1};function validRegion(r){return !!r&&/^[A-Z]{2}$/.test(r)&&!BADREG[r]}
var cached=null;
try{cached=sessionStorage.getItem("rp_region")}catch(e){}
// Unknown region is never cached: a "?" cached session-long kept a
// non-EEA visitor consent-required (no ads) for the whole session
// after one slow/failed trace. Legacy "?" entries are ignored+retried.
if(validRegion(cached)){boot(cached)}
else{
  var done=false;
  var finish=function(region){
    if(done){
      // Late trace after the 2.5s unknown-region boot: upgrade while
      // still undecided instead of discarding the real region.
      if(validRegion(region)&&!state.decided&&!state.region)boot(region);
      return}
    done=true;
    if(!validRegion(region))region=null;if(region)try{sessionStorage.setItem("rp_region",region)}catch(e){}
    boot(region);
  };
  try{
    // Abort at the same 2.5s budget as the unknown-region boot: a hung
    // trace left the shared promise pending forever (connection held,
    // region never session-cached, every page re-waiting the full 2.5s
    // with ads held). Clearing the shared slot lets a later consumer
    // retry instead of racing a dead promise.
    var ctl=("AbortController" in window)?new AbortController():null;
    var tm=ctl?setTimeout(function(){ctl.abort()},2500):0;
    (window.__rpGeoTrace=window.__rpGeoTrace||fetch("/cdn-cgi/trace",{credentials:"same-origin",signal:ctl?ctl.signal:undefined}).then(function(r){clearTimeout(tm);return r.text()}).catch(function(e){clearTimeout(tm);window.__rpGeoTrace=null;throw e})).then(function(txt){
      var m=/^loc=([A-Z]{2})$/m.exec(txt||"");finish(m?m[1]:null);
    }).catch(function(){finish(null)});
  }catch(e){finish(null)}
  setTimeout(function(){finish(null)},2500);
}
})();`;

// Speed audit post-#964: this script is inlined on every page; the
// maintainer comments above (~2.7 KB, ~1.2 KB gzip) shipped verbatim
// in every HTML document. Strip full-line // comments at emission
// (same pattern as the ad loader in lib/ads.ts); the raw template
// keeps them for maintainers. Line-anchored, so string/regex
// literals containing // mid-line are untouched.
export const CONSENT_JS = CONSENT_JS_RAW.replace(/^\s*\/\/.*$/gm, "");
