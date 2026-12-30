// Pluralization (Phase 2 slice C, audit 14 finding 3): count strings were
// single-form in all 97 languages — grammatically wrong for n=1/2/few in
// Arabic (6 categories), Russian/Ukrainian/Polish (few/many) and kin.
// tp() selects a CLDR plural form via Intl.PluralRules for the languages
// with authored forms below and falls back to the dictionary string
// everywhere else, so adding a language is one table entry, never a
// dictionary-key explosion (check-i18n key parity stays 1,071/1,071).
// Forms carry the same {placeholders} as the dictionary string.
import { bcpOf, type Lang } from "../data/languages";
import { t } from "../i18n/ui";

type Forms = Partial<Record<Intl.LDMLPluralRule, string>>;
// Authored forms: ar (zero/one/two/few/many/other), ru/uk/pl/cs/sk/hr/sr/bg
// (one/few/many/other), en (one/other). {n}/{m}/{d} match the dict strings.
const PLURALS: Record<string, Record<string, Forms>> = {
  retail_basis: {
    ar: {
      zero: "لا مصادر محلية بعد، تم التحقق في {d}.",
      one: "استناداً إلى مصدر محلي واحد، تم التحقق منه في {d}.",
      two: "استناداً إلى مصدرين محليين، تم التحقق منهما في {d}.",
      few: "استناداً إلى {n} مصادر محلية، تم التحقق منها في {d}.",
      many: "استناداً إلى {n} مصدراً محلياً، تم التحقق منها في {d}.",
      other: "استناداً إلى {n} مصدر محلي، تم التحقق منها في {d}.",
    },
    ru: {
      one: "По данным {n} местного источника, проверено {d}.",
      few: "По данным {n} местных источников, проверено {d}.",
      many: "По данным {n} местных источников, проверено {d}.",
      other: "По данным {n} местных источников, проверено {d}.",
    },
    uk: {
      one: "За даними {n} місцевого джерела, перевірено {d}.",
      few: "За даними {n} місцевих джерел, перевірено {d}.",
      many: "За даними {n} місцевих джерел, перевірено {d}.",
      other: "За даними {n} місцевих джерел, перевірено {d}.",
    },
    pl: {
      one: "Na podstawie {n} lokalnego źródła, sprawdzono {d}.",
      few: "Na podstawie {n} lokalnych źródeł, sprawdzono {d}.",
      many: "Na podstawie {n} lokalnych źródeł, sprawdzono {d}.",
      other: "Na podstawie {n} lokalnych źródeł, sprawdzono {d}.",
    },
    cs: {
      one: "Podle {n} místního zdroje, ověřeno {d}.",
      few: "Podle {n} místních zdrojů, ověřeno {d}.",
      many: "Podle {n} místních zdrojů, ověřeno {d}.",
      other: "Podle {n} místních zdrojů, ověřeno {d}.",
    },
    sk: {
      one: "Podľa {n} miestneho zdroja, overené {d}.",
      few: "Podľa {n} miestnych zdrojov, overené {d}.",
      many: "Podľa {n} miestnych zdrojov, overené {d}.",
      other: "Podľa {n} miestnych zdrojov, overené {d}.",
    },
    hr: {
      one: "Prema {n} lokalnom izvoru, provjereno {d}.",
      few: "Prema {n} lokalna izvora, provjereno {d}.",
      many: "Prema {n} lokalnih izvora, provjereno {d}.",
      other: "Prema {n} lokalnih izvora, provjereno {d}.",
    },
    sr: {
      one: "Prema {n} lokalnom izvoru, provereno {d}.",
      few: "Prema {n} lokalna izvora, provereno {d}.",
      many: "Prema {n} lokalnih izvora, provereno {d}.",
      other: "Prema {n} lokalnih izvora, provereno {d}.",
    },
    bg: {
      one: "По данни от {n} местен източник, проверено на {d}.",
      other: "По данни от {n} местни източника, проверено на {d}.",
    },
    en: {
      one: "Based on {n} local source, checked {d}.",
      other: "Based on {n} local sources, checked {d}.",
    },
  },
  mg_partial: {
    ar: {
      zero: "بعض الأسعار غير متاحة، لذا لا يغطي الإجمالي أي مقتنيات.",
      one: "بعض الأسعار غير متاحة، لذا يغطي الإجمالي مقتنى واحداً من {m}.",
      two: "بعض الأسعار غير متاحة، لذا يغطي الإجمالي مقتنيين من {m}.",
      few: "بعض الأسعار غير متاحة، لذا يغطي الإجمالي {n} مقتنيات من {m}.",
      many: "بعض الأسعار غير متاحة، لذا يغطي الإجمالي {n} مقتنى من {m}.",
      other: "بعض الأسعار غير متاحة، لذا يغطي الإجمالي {n} من {m} مقتنيات.",
    },
    ru: {
      one: "Некоторые цены недоступны, поэтому итог охватывает {n} из {m} позиции.",
      few: "Некоторые цены недоступны, поэтому итог охватывает {n} из {m} позиций.",
      many: "Некоторые цены недоступны, поэтому итог охватывает {n} из {m} позиций.",
      other: "Некоторые цены недоступны, поэтому итог охватывает {n} из {m} позиций.",
    },
    uk: {
      one: "Деякі ціни недоступні, тому підсумок охоплює {n} з {m} позиції.",
      few: "Деякі ціни недоступні, тому підсумок охоплює {n} з {m} позицій.",
      many: "Деякі ціни недоступні, тому підсумок охоплює {n} з {m} позицій.",
      other: "Деякі ціни недоступні, тому підсумок охоплює {n} з {m} позицій.",
    },
    pl: {
      one: "Niektóre ceny są niedostępne, więc suma obejmuje {n} z {m} pozycji.",
      few: "Niektóre ceny są niedostępne, więc suma obejmuje {n} z {m} pozycji.",
      many: "Niektóre ceny są niedostępne, więc suma obejmuje {n} z {m} pozycji.",
      other: "Niektóre ceny są niedostępne, więc suma obejmuje {n} z {m} pozycji.",
    },
    en: {
      one: "Some prices are unavailable, so the total covers {n} of {m} holding.",
      other: "Some prices are unavailable, so the total covers {n} of {m} holdings.",
    },
  },
};
const prCache = new Map<string, Intl.PluralRules>();
export const pluralCategory = (lang: Lang, n: number): Intl.LDMLPluralRule => {
  try {
    let pr = prCache.get(lang);
    if (!pr) { pr = new Intl.PluralRules(bcpOf(lang)); prCache.set(lang, pr); }
    return pr.select(n);
  } catch { return "other"; }
};
/** Count-aware t(): authored plural form for (key, lang, n) or dictionary. */
export const tp = (lang: Lang, key: string, n: number, v: Record<string, string | number> = {}): string => {
  const forms = Object.hasOwn(PLURALS, key) && Object.hasOwn(PLURALS[key], lang) ? PLURALS[key][lang] : undefined;
  const form = forms?.[pluralCategory(lang, n)] ?? forms?.other;
  if (!form) return t(lang, key, { n, ...v });
  return form.replace(/\{(\w+)\}/g, (_, name) => {
    const x = name === "n" ? n : v[name];
    return x == null ? "" : String(x);
  });
};
/** Client-side variant: dictionary template supplied by the boot payload. */
export const tpForm = (lang: Lang, key: string, n: number, v: Record<string, string | number>, fallback: string): string => {
  const forms = Object.hasOwn(PLURALS, key) && Object.hasOwn(PLURALS[key], lang) ? PLURALS[key][lang] : undefined;
  const form = forms?.[pluralCategory(lang, n)] ?? forms?.other ?? fallback;
  return form.replace(/\{(\w+)\}/g, (_, name) => {
    const x = name === "n" ? n : v[name];
    return x == null ? "" : String(x);
  });
};
export const pluralLangs = (key: string): string[] =>
  Object.hasOwn(PLURALS, key) ? Object.keys(PLURALS[key]) : [];
