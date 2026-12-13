export type GenderKind = "der" | "die" | "das" | "plural";
export type GermanPart = { text: string; kind?: GenderKind };

const PLURAL_ONLY = /[,(]\s*(?:pl|plur|plural)\.?\s*\)?\s*$/i;
/** Where the plural information starts: a comma, or a bracket holding "Pl." or an ending such as (-n). */
const SUFFIX_START = /\s*(?:,|\(\s*(?:pl\b|plur|[-¨"“”„]))/i;

/** Splits a noun entry into article, noun and plural information so each can carry its gender colour. */
export function germanParts(german: string): GermanPart[] {
  const match = german.match(/^(\s*)(der|die|das)(\s+)(\S[\s\S]*)$/i);
  const article = match?.[2];
  const rest = match?.[4];
  if (!match || !article || !rest) return [{ text: german }];
  const pluralOnly = PLURAL_ONLY.test(rest);
  const lower = article.toLowerCase();
  const kind: GenderKind = lower === "die" && pluralOnly ? "plural" : lower === "der" ? "der" : lower === "das" ? "das" : "die";
  const cut = rest.search(SUFFIX_START);
  const parts: GermanPart[] = [];
  if (match[1]) parts.push({ text: match[1] });
  parts.push({ text: article, kind });
  if (cut <= 0) parts.push({ text: `${match[3] ?? " "}${rest}` });
  else parts.push({ text: `${match[3] ?? " "}${rest.slice(0, cut)}` }, { text: rest.slice(cut), kind: "plural" });
  return parts;
}
