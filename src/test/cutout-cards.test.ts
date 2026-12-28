import { describe, expect, it } from "vitest";
import { cardSheets } from "@/lib/cutout-cards";

const words = Array.from({ length: 25 }, (_, i) => ({ german: `DE ${i + 1}`, french: `FR ${i + 1}` }));
describe("cartes Word recto-verso", () => {
  it("répartit uniquement les mots sélectionnés par feuilles de douze", () => {
    const chosen = [words[2]!, words[15]!];
    const sheets = cardSheets(chosen);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]!.front).toHaveLength(12);
    expect(sheets[0]!.front.filter(Boolean)).toEqual(chosen);
  });
  it("inverse les deux colonnes de chaque ligne au verso pour le bord long", () => {
    const sheet = cardSheets(words.slice(0, 12))[0]!;
    expect(sheet.back).toEqual([words[1], words[0], words[3], words[2], words[5], words[4], words[7], words[6], words[9], words[8], words[11], words[10]]);
  });
  it("conserve les cases vides alignées sur la dernière feuille incomplète", () => {
    const sheets = cardSheets(words);
    expect(sheets).toHaveLength(3);
    expect(sheets[2]!.front).toEqual([words[24], ...Array(11).fill(null)]);
    expect(sheets[2]!.back).toEqual([null, words[24], ...Array(10).fill(null)]);
  });
  it("ne génère aucune feuille sans sélection", () => {
    expect(cardSheets([])).toEqual([]);
  });
});