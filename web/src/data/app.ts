// "Get the app" hub + social links — the ONE place these URLs live
// (Base.astro footer strip, install prompt and Organization sameAs read them).
//
// Store URLs stay EMPTY until the listing is actually live: an empty URL
// makes the hub fall back to the PWA install flow (beforeinstallprompt on
// Android/Chromium, Add-to-Home-Screen instructions on iOS/Huawei) instead
// of linking to a store page that does not exist yet. The moment a listing
// goes live, paste its URL here and the matching button lights up as a
// direct store link on the next build — nothing else needs to change.
export const APP_LINKS = {
  // https://play.google.com/store/apps/details?id=com.radarprice.app
  play: "https://play.google.com/store/apps/details?id=com.radarprice.app",
  // https://apps.apple.com/app/id<APP_STORE_ID> — no listing planned yet;
  // iPhone keeps the PWA route while this is empty.
  appStore: "",
  // https://appgallery.huawei.com/app/<APP_ID> — later; while empty the
  // Huawei button explains the PWA route instead.
  gallery: "",
} as const;

// The owner's live channels (created 2026-12-03). sameAs in the
// Organization JSON-LD and the footer icon links both read these.
export const SOCIAL_LINKS = {
  telegram: "https://t.me/RadarPrice",
  telegramBot: "https://t.me/RadarPriceGoldBot",
  whatsapp: "https://whatsapp.com/channel/0029VbEldZWGE56fMVIpWL1S",
} as const;

// The ONE Organization sameAs set (visibility fix 2026-12-23): root shell,
// country-home Organization and asset Dataset creator all read this, so the
// entity signal is identical wherever a crawler/AI fetcher lands. Real
// profiles only — Telegram/WhatsApp channels, the Play listing and the
// Wikidata item; nothing invented.
export const ORG_SAME_AS = [
  SOCIAL_LINKS.telegram,
  SOCIAL_LINKS.telegramBot,
  SOCIAL_LINKS.whatsapp,
  APP_LINKS.play,
  "https://www.wikidata.org/wiki/Q142381375",
] as const;
