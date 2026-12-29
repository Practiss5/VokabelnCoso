"""Check a rendered 13-card numbered PDF: two A4 duplex sheets, long-edge flip.

Run after exporting/converting the example: python src/test/cutout-cards-alignment.py example.pdf
Requires pdfplumber. Checks actual PDF geometry, not just the Word source.
"""
import sys

import pdfplumber


def grid(page):
    vertical = sorted(
        line["x0"] for line in page.lines
        if abs(line["x1"] - line["x0"]) < 0.01 and line["height"] > 100
    )
    horizontal = sorted(
        line["top"] for line in page.lines
        if line["width"] > 500 and line["height"] < 0.01
    )
    assert len(vertical) == 3, vertical
    assert len(horizontal) == 7, horizontal
    return vertical, horizontal


with pdfplumber.open(sys.argv[1]) as document:
    assert len(document.pages) == 4, "13 cartes doivent donner 4 pages, sans page vide supplémentaire"
    for front, back in zip(document.pages[::2], document.pages[1::2]):
        assert abs(front.width - 210 * 72 / 25.4) < 0.1
        assert abs(front.height - 297 * 72 / 25.4) < 0.1
        fx, fy = grid(front)
        bx, by = grid(back)
        # 0.1 mm maximum digital misalignment, before printer tolerances.
        tolerance = 0.1 * 72 / 25.4
        for x, reflected in zip(fx, reversed(bx)):
            assert abs(x - (back.width - reflected)) < tolerance
        for y, other in zip(fy, by):
            assert abs(y - other) < tolerance
        front_numbers = {w["text"]: w for w in front.extract_words() if w["text"].isdigit() and fy[0] < w["top"] < fy[-1]}
        back_numbers = {w["text"]: w for w in back.extract_words() if w["text"].isdigit() and by[0] < w["top"] < by[-1]}
        assert front_numbers.keys() == back_numbers.keys()
        for number, word in front_numbers.items():
            other = back_numbers[number]
            assert (word["x0"] < fx[1]) != (other["x0"] < bx[1]), number
            assert abs(word["top"] - other["top"]) < tolerance, number
    assert len(front_numbers) == 1 and "13" in front_numbers
print("OK : 4 pages A4, traits superposés à moins de 0,1 mm, 13 traductions et cases vides alignées.")