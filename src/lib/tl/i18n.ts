import { currentLanguage, romanNumeral } from "@/lib/tl/language";

const loaded = new Map<string, Record<string, string>>();
const pending = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
let stamp = 0;

export function languageStamp() {
  return stamp;
}

export function subscribeLanguage(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function remember(lang: string, pack: Record<string, string>) {
  loaded.set(lang, pack);
  stamp += 1;
  for (const listener of listeners) listener();
}

async function importPack(lang: string): Promise<Record<string, string> | null> {
  switch (lang) {
    case "la":
      return (await import("./packs/la.ts")).default;
    case "es":
      return (await import("./packs/es.ts")).default;
    case "fr":
      return (await import("./packs/fr.ts")).default;
    case "de":
      return (await import("./packs/de.ts")).default;
    case "it":
      return (await import("./packs/it.ts")).default;
    case "pt":
      return (await import("./packs/pt.ts")).default;
    case "nl":
      return (await import("./packs/nl.ts")).default;
    case "ru":
      return (await import("./packs/ru.ts")).default;
    case "zh":
      return (await import("./packs/zh.ts")).default;
    case "ja":
      return (await import("./packs/ja.ts")).default;
    case "ar":
      return (await import("./packs/ar.ts")).default;
    case "el":
      return (await import("./packs/el.ts")).default;
    case "pl":
      return (await import("./packs/pl.ts")).default;
    case "uk":
      return (await import("./packs/uk.ts")).default;
    case "sv":
      return (await import("./packs/sv.ts")).default;
    case "cs":
      return (await import("./packs/cs.ts")).default;
    case "da":
      return (await import("./packs/da.ts")).default;
    case "fi":
      return (await import("./packs/fi.ts")).default;
    case "hu":
      return (await import("./packs/hu.ts")).default;
    case "ro":
      return (await import("./packs/ro.ts")).default;
    case "tr":
      return (await import("./packs/tr.ts")).default;
    case "vi":
      return (await import("./packs/vi.ts")).default;
    case "ko":
      return (await import("./packs/ko.ts")).default;
    case "hi":
      return (await import("./packs/hi.ts")).default;
    case "bn":
      return (await import("./packs/bn.ts")).default;
    case "ta":
      return (await import("./packs/ta.ts")).default;
    case "id":
      return (await import("./packs/id.ts")).default;
    case "ca":
      return (await import("./packs/ca.ts")).default;
    case "eo":
      return (await import("./packs/eo.ts")).default;
    case "sa":
      return (await import("./packs/sa.ts")).default;
    case "he":
      return (await import("./packs/he.ts")).default;
    case "fa":
      return (await import("./packs/fa.ts")).default;
    case "pi":
      return (await import("./packs/pi.ts")).default;
    case "arc":
      return (await import("./packs/arc.ts")).default;
    case "grc":
      return (await import("./packs/grc.ts")).default;
    case "agl":
      return (await import("./packs/agl.ts")).default;
    case "wyc":
      return (await import("./packs/wyc.ts")).default;
    case "kjv":
      return (await import("./packs/kjv.ts")).default;
    case "ang":
      return (await import("./packs/ang.ts")).default;
    case "ga":
      return (await import("./packs/ga.ts")).default;
    case "gd":
      return (await import("./packs/gd.ts")).default;
    default:
      return null;
  }
}

/** Fetch one language. English stays in the sentences themselves. */
export function loadLanguage(code: string | undefined): Promise<void> {
  const lang = (code ?? "").toLowerCase().split("-")[0] ?? "";
  if (!lang || lang === "en" || lang === "system") return Promise.resolve();
  if (loaded.has(lang)) return Promise.resolve();
  let job = pending.get(lang);
  if (!job) {
    job = importPack(lang)
      .then((pack) => {
        if (pack) remember(lang, pack);
      })
      .catch(() => undefined);
    pending.set(lang, job);
  }
  return job;
}

export function t(text: string, vars?: Record<string, string | number>): string {
  const lang = currentLanguage();
  const pack = !lang || lang === "en" ? undefined : (loaded.get(lang) ?? loaded.get(lang.split("-")[0] ?? ""));
  let out = pack?.[text] ?? text;
  if (!vars) return out;
  for (const [key, value] of Object.entries(vars)) out = out.replaceAll(`{${key}}`, latinFill(lang, value));
  return out;
}

function latinFill(lang: string, value: string | number): string {
  if (lang === "la") {
    if (typeof value === "number" && Number.isInteger(value)) return romanNumeral(value);
    if (typeof value === "string" && /^-?\d+$/.test(value)) return romanNumeral(Number(value));
  }
  return String(value);
}

/** Known sentences that carry a name or a number in the middle. */
export function tLine(text: string): string {
  const patterns: [RegExp, string, string][] = [
    [/^(.*) is read and written with your notes\.$/, "{name} is read and written with your notes.", "name"],
    [/^Could not read (.*)\.$/, "Could not read {name}.", "name"],
    [/^Could not write (.*)\.$/, "Could not write {name}.", "name"],
    [/^(.*) is not a TLNotes sync file, so it was left alone\.$/, "{name} is not a TLNotes sync file, so it was left alone.", "name"],
    [/^(.*) needs permission again\. Choose it once more\.$/, "{name} needs permission again. Choose it once more.", "name"],
    [/^Downloading (\d+)%$/, "Downloading {n}%", "n"],
  ];
  for (const [pattern, key, slot] of patterns) {
    const match = text.match(pattern);
    if (match?.[1] != null) return t(key, { [slot]: match[1] });
  }
  return t(text);
}
