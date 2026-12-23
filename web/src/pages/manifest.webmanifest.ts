// Per-host PWA manifest (2026-12-23): the static public/manifest.webmanifest
// shipped identical shortcuts on both hosts, but since the en-on-world 301
// handover (#757) every /en/us/* shortcut 301s from world to apex, leaving
// the installed app's scope. Shortcuts must name pages this build actually
// publishes: en/us on apex, ka/ge on world (ka is a world language and
// Georgia its home country). Same dist path as the deleted static file,
// so the file count is unchanged.
import { CURRENT_HOST } from "../data/languages";

const icon = { src: "/favicon-192.png", sizes: "192x192", type: "image/png" };
const shortcut = (name: string, short_name: string, url: string) => ({
  name,
  short_name,
  url,
  icons: [icon],
});

export function GET() {
  const base = CURRENT_HOST === "world" ? "/ka/ge" : "/en/us";
  const manifest = {
    name: "Radar Price",
    short_name: "Radar Price",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    dir: "ltr",
    // Native app already published on Play (the /:lang/app/ redirect in
    // _redirects names the same package). Declaring it lets browsers
    // surface the native app beside the PWA install; prefer=false keeps
    // the PWA install prompt itself available. Same on both hosts.
    related_applications: [
      {
        platform: "play",
        url: "https://play.google.com/store/apps/details?id=com.radarprice.app",
        id: "com.radarprice.app",
      },
    ],
    prefer_related_applications: false,
    // Richer install UI: the existing 1200x630 og card doubles as the
    // wide screenshot, so no new dist file is added.
    screenshots: [
      {
        src: "/og.png",
        sizes: "1200x630",
        type: "image/png",
        form_factor: "wide",
        label: "Radar Price — live gold, silver and currency prices",
      },
    ],
    background_color: "#141d33",
    theme_color: "#141d33",
    icons: [
      icon,
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    description:
      "Live gold, silver and metal prices per gram and ounce in your local currency, plus energy, crypto, currencies, local retail and cost-of-living data.",
    lang: CURRENT_HOST === "world" ? "ka" : "en",
    categories: ["finance", "utilities"],
    shortcuts: [
      shortcut("Gold price", "Gold", `${base}/gold/`),
      shortcut("Silver price", "Silver", `${base}/silver/`),
      // Bitcoin has no ka/ge page (404 live 2026-12-23); world gets the
      // Georgia home page instead of a dead or cross-host shortcut.
      CURRENT_HOST === "world"
        ? shortcut("Georgia prices", "Georgia", `${base}/`)
        : shortcut("Bitcoin price", "Bitcoin", `${base}/bitcoin/`),
      shortcut("Currency rates", "Currencies", `${base}/rates/`),
    ],
  };
  return new Response(JSON.stringify(manifest, null, 1), {
    headers: { "Content-Type": "application/manifest+json" },
  });
}
