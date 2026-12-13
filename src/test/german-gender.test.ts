import { describe, expect, it } from "vitest";
import { germanParts } from "@/lib/german-gender";

const kinds = (german: string) => germanParts(german).filter((p) => p.kind).map((p) => [p.text.trim(), p.kind]);

describe("couleurs des articles", () => {
  it("der = bleu, die = rouge, das = vert", () => {
    expect(kinds("der Hund")).toEqual([["der", "der"]]);
    expect(kinds("die Katze")).toEqual([["die", "die"]]);
    expect(kinds("das Haus")).toEqual([["das", "das"]]);
  });
  it("le suffixe du pluriel est jaune/orange, l'article garde son genre", () => {
    expect(kinds("der Sportplatz, ”-e")).toEqual([["der", "der"], [", ”-e", "plural"]]);
    expect(kinds("die Strasse, -n")).toEqual([["die", "die"], [", -n", "plural"]]);
    expect(kinds("das Haus (”-er)")).toEqual([["das", "das"], ["(”-er)", "plural"]]);
  });
  it("un nom toujours pluriel a son article et sa mention en jaune/orange", () => {
    expect(kinds("die Grosseltern (Pl.)")).toEqual([["die", "plural"], ["(Pl.)", "plural"]]);
  });
  it("les verbes et autres mots ne sont pas colorés, et le texte est conservé", () => {
    expect(kinds("fahren, er fährt, ist gefahren")).toEqual([]);
    expect(kinds("dieser")).toEqual([]);
    expect(germanParts("der Sportplatz, ”-e").map((p) => p.text).join("")).toBe("der Sportplatz, ”-e");
  });
});
