// Server/build only: registers every language dictionary (JSON files in ./lang
// for the main set, ./lang-world for the world set). Registration alone emits
// nothing: routes, sitemaps and data endpoints are gated by LANG_CODES, so
// each build ships only its own set's languages.
import { registerDict, type Dict } from "./ui";
const files = import.meta.glob("./lang/*.json", { eager: true, import: "default" }) as Record<string, Dict>;
for (const [p, d] of Object.entries(files)) registerDict(p.match(/lang\/(.+)\.json$/)![1], d);
const worldFiles = import.meta.glob("./lang-world/*.json", { eager: true, import: "default" }) as Record<string, Dict>;
for (const [p, d] of Object.entries(worldFiles)) registerDict(p.match(/lang-world\/(.+)\.json$/)![1], d);
