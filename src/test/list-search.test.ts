import { describe, expect, it } from "vitest";
import { matchesListSearch } from "@/lib/list-search";

describe("Recherche dans Mes listes", () => {
  it("trouve un mot-clé dans le titre sans tenir compte des majuscules", () => {
    expect(matchesListSearch({ title: "La maison — Kapitel 2" }, " MAISON ")).toBe(true);
    expect(matchesListSearch({ title: "Les transports" }, "maison")).toBe(false);
  });
  it("trouve le thème dans la description", () => {
    expect(matchesListSearch({ title: "Kapitel 3", description: "Nature et environnement" }, "environnement")).toBe(true);
    expect(matchesListSearch({ title: "Kapitel 3", description: "Sports" }, "environnement")).toBe(false);
  });
  it("ne recherche pas le nom du collègue", () => {
    const list = { title: "Kapitel 3", description: "Nature", author: "Maxime" };
    expect(matchesListSearch(list, "Maxime")).toBe(false);
  });
  it("restaure toutes les listes après effacement", () => {
    expect(matchesListSearch({ title: "Transports", description: null }, " ")).toBe(true);
    expect(matchesListSearch({ title: "Transports", description: null }, "nature")).toBe(false);
  });
});