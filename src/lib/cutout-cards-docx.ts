// Loaded only on demand from the teacher's export control.
import { AlignmentType, BorderStyle, Document, Header, HeightRule, Packer, Paragraph, Table, TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType } from "docx";
import { cardSheets, type CardWord } from "./cutout-cards";
import { germanParts, type GenderKind } from "./german-gender";

const colours: Record<GenderKind, string> = { der: "2563EB", die: "DC2626", das: "15803D", plural: "C77800" };
const border = { style: BorderStyle.DASHED, size: 4, color: "777777" };
const borders = { top: border, bottom: border, left: border, right: border };
const COLUMN = 5386; // 19 cm usable width, two equal cards.
const ROW = 2250; // Leave room for cell margins in Word and LibreOffice and the final paragraph.

function grid(words: (CardWord | null)[], language: "french" | "german") {
  return new Table({
    alignment: AlignmentType.CENTER,
    width: { size: COLUMN * 2, type: WidthType.DXA },
    columnWidths: [COLUMN, COLUMN], layout: TableLayoutType.FIXED,
    rows: Array.from({ length: 6 }, (_, row) => new TableRow({
      cantSplit: true, height: { value: ROW, rule: HeightRule.EXACT },
      children: [0, 1].map((col) => {
        const word = words[row * 2 + col];
        const text = word?.[language] ?? "";
        return new TableCell({
          width: { size: COLUMN, type: WidthType.DXA }, borders,
          verticalAlign: VerticalAlign.CENTER,
          margins: { top: 120, bottom: 120, left: 180, right: 180 },
          children: [new Paragraph({
            alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0 },
            children: language === "german"
              ? germanParts(text).map((part) => new TextRun({ text: part.text, ...(part.kind ? { color: colours[part.kind] } : {}) }))
              : [new TextRun(text)],
          })],
        });
      }),
    })),
  });
}

export async function cutoutCardsDocx(title: string, words: readonly CardWord[]): Promise<Blob> {
  if (!words.length) throw new Error("Sélectionnez au moins un mot.");
  const sheets = cardSheets(words);
  const doc = new Document({
    title: `Cartes à découper — ${title}`, creator: "Vocabulaire Allemand",
    styles: { default: { document: { run: { font: "Arial", size: 28 } } } },
    sections: sheets.flatMap((sheet, index) => (["french", "german"] as const).map((language) => ({
      properties: { page: {
        size: { width: 11906, height: 16838 },
        margin: { top: 900, bottom: 567, left: 567, right: 567, header: 280, footer: 280 },
      } },
      headers: { default: new Header({ children: [new Paragraph({
        spacing: { after: 0 }, children: [new TextRun({
          text: `${title.slice(0, 80)} — ${index + 1}/${sheets.length} — ${language === "french" ? "Recto français" : "Verso allemand"}`,
          size: 16, color: "555555",
        })],
      })] }) },
      children: [grid(language === "french" ? sheet.front : sheet.back, language), new Paragraph({ spacing: { before: 0, after: 0 }, children: [new TextRun({ text: "", size: 2 })] })],
    }))),
  });
  return Packer.toBlob(doc);
}