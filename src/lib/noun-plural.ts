import { isWrittenCorrect } from "@/lib/vocab";

export type NounPlural = { singular: string; suffix: string; plural: string | null };

/** Only explicit textbook plural information is used; never guess a missing plural. */
export function nounPluralForms(german: string): NounPlural | null {
  // Split once, rather than backtracking across overlapping space quantifiers.
  // Stored/imported words are untrusted, including extremely long malformed text.
  const text = german.trim();
  const separator = text.search(/[,()]/);
  if (separator <= 0) return null;
  const singular = text.slice(0, separator).trimEnd();
  if (!/^(?:der|die|das)\s+\S/i.test(singular)) return null;
  let suffix = text.slice(separator + 1).trim();
  if (suffix.endsWith(")")) suffix = suffix.slice(0, -1).trimEnd();
  if (/[,)]/.test(suffix)) return null;
  if (!singular || !suffix || /^(?:sg|sing|pl|plural)\.?$/i.test(suffix)) return null;
  const noun = singular.replace(/^(der|die|das)\s+/i, "").normalize("NFD").replace(/\u0323/g, "").normalize("NFC");
  if (/^die\s+/i.test(suffix)) return { singular, suffix, plural: suffix };
  if (/^[\p{L}]+$/u.test(suffix)) return { singular, suffix, plural: `die ${suffix}` };
  const ending = suffix.match(/^[¨"“”„‟′’'()\s]*-([a-zäöüß]*)$/i)?.[1];
  if (ending === undefined) return null;
  let stem = noun;
  if (/[¨"“”„]/.test(suffix)) {
    // The final eligible vowel/diphthong gets the textbook Umlaut.
    const vowels = [...stem.matchAll(/au|[aou]/gi)];
    const last = vowels.at(-1);
    if (!last || last.index === undefined) return { singular, suffix, plural: null };
    const vowel = last[0];
    const umlaut = ({ a: "ä", o: "ö", u: "ü", au: "äu" } as Record<string, string>)[vowel.toLowerCase()];
    if (!umlaut) return { singular, suffix, plural: null };
    const replacement = vowel[0] === vowel[0]?.toUpperCase() ? umlaut[0]?.toUpperCase() + umlaut.slice(1) : umlaut;
    stem = stem.slice(0, last.index) + replacement + stem.slice(last.index + vowel.length);
  }
  return { singular, suffix, plural: `die ${stem}${ending}` };
}

const suffixKey = (s: string) => s.trim().replace(/^[,\s]+/, "").replace(/[¨"“”„‟′’'()\s-]/g, "").toLowerCase();

export function checkNounForms(values: string[], noun: NounPlural): [boolean, boolean] {
  const singularOk = isWrittenCorrect(values[0] ?? "", noun.singular);
  const typed = values[1]?.trim() ?? "";
  const suffixOk = typed.length > 0 && suffixKey(typed) === suffixKey(noun.suffix);
  const pluralOk = noun.plural !== null && (isWrittenCorrect(typed, noun.plural) || isWrittenCorrect(typed, noun.plural.replace(/^die\s+/i, "")));
  return [singularOk, suffixOk || pluralOk];
}

export function requiresPlural(req: unknown): boolean {
  return !!req && typeof req === "object" && "require_plural" in req && req.require_plural === true;
}