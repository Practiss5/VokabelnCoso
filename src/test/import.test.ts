import { describe, expect, it } from "vitest";
import { duplicateIndexes, duplicateWordIds, importSummary, isDuplicateGerman, parseImport } from "@/lib/import";

describe("importSummary", () => {
  it("counts only complete unique words for creation", () => {
    const summary = importSummary(parseImport("der Hund = le chien\nDer  Hund = chien\ndie Katze = le chat"));
    expect(summary.validRows.map((r) => r.german)).toEqual(["der Hund", "die Katze"]);
    expect([...summary.duplicates]).toEqual([1]);
  });
  it("requires correction of incomplete lines without losing the valid words", () => {
    const summary = importSummary(parseImport("der Hund = le chien\nHund"));
    expect(summary.incomplete).toBe(true);
    expect(summary.validRows).toHaveLength(1);
  });
  it("supports an empty list without an import", () => {
    expect(importSummary(null)).toMatchObject({ validRows: [], incomplete: false });
  });
});

describe("duplicateIndexes", () => {
  it("flags words already in the list (case/space-insensitive) and repeats in the paste", () => {
    const rows = [{ german: "Der  Hund" }, { german: "die Katze" }, { german: "die Katze" }];
    expect([...duplicateIndexes(rows, ["der Hund"])]).toEqual([0, 2]);
  });
});

describe("parseImport", () => {
  it("reads Quizlet tab export", () => {
    expect(parseImport("der Hund\tle chien\ndie Katze\tle chat")).toEqual([
      { german: "der Hund", french: "le chien", ok: true },
      { german: "die Katze", french: "le chat", ok: true },
    ]);
  });
  it("keeps the plural comma with = separator", () => {
    expect(parseImport("das Haus, ¨-er = la maison")[0]).toMatchObject({ german: "das Haus, ¨-er", french: "la maison" });
  });
  it("swaps when French is on the left", () => {
    expect(parseImport("le chien ; der Hund\nla maison ; das Haus")[1]).toMatchObject({ german: "das Haus", french: "la maison" });
  });
  it("flags lines without separator", () => {
    expect(parseImport("Hund")[0]).toEqual({ german: "Hund", french: "", ok: false });
  });
  it("ignores French/German column headings and keeps plural endings", () => {
    expect(parseImport("Français\tAllemand\nla maison\tdas Haus, ¨-er\nle chien\tder Hund")).toEqual([
      { german: "das Haus, ¨-er", french: "la maison", ok: true },
      { german: "der Hund", french: "le chien", ok: true },
    ]);
  });
  it("keeps incomplete text when the columns are reversed", () => {
    expect(parseImport("le chien ; der Hund\nla maison ; das Haus\nligne à corriger")[2]).toEqual({ german: "", french: "ligne à corriger", ok: false });
  });
  it("does not treat an ordinary word as a column heading", () => {
    expect(parseImport("Deutsch\tl’allemand")).toEqual([{ german: "Deutsch", french: "l’allemand", ok: true }]);
  });
});

describe("duplicateWordIds", () => {
  it("marks every occurrence after the first as duplicate, ignoring case and spacing", () => {
    const words = [
      { id: "a", german: "der Hund" },
      { id: "b", german: "Die Katze" },
      { id: "c", german: "DER   hund" },
      { id: "d", german: "die Katze" },
      { id: "e", german: "das Haus" },
    ];
    expect([...duplicateWordIds(words)]).toEqual(["c", "d"]);
  });
  it("returns nothing when all words are unique", () => {
    expect(duplicateWordIds([{ id: "a", german: "der Hund" }, { id: "b", german: "die Katze" }]).size).toBe(0);
  });
});

describe("isDuplicateGerman", () => {
  it("detects the same German form under another id", () => {
    const words = [{ id: "a", german: "der Hund" }, { id: "b", german: "die Katze" }];
    expect(isDuplicateGerman("Der  hund", "b", words)).toBe(true);
    expect(isDuplicateGerman("das Haus", "b", words)).toBe(false);
    expect(isDuplicateGerman("die Katze", "b", words)).toBe(false);
  });
});
