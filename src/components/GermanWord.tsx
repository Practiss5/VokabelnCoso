import { germanParts, type GenderKind } from "@/lib/german-gender";

const GENDER_CLASS: Record<GenderKind, string> = {
  der: "text-gender-der",
  die: "text-gender-die",
  das: "text-gender-das",
  plural: "text-gender-plural",
};

/** A German entry with its article and plural information in the gender colours (der blue, die red, das green, plural orange). */
export function GermanWord({ text }: { text: string }) {
  return <>{germanParts(text).map((part, i) => part.kind
    ? <span key={i} className={GENDER_CLASS[part.kind]}>{part.text}</span>
    : <span key={i}>{part.text}</span>)}</>;
}
