"""Regenerate Traça's GD&T outlines from the CC0 Y14.5-2018 TrueType font."""
import argparse
import hashlib
import json
from pathlib import Path
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont

# Characters used for symbol labels, cell formatting, and archival GD&T text.
CHARS = "!-.0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ\\^_`~²³´µ¶·¸¹º»¼½¾¿ÅÊËÌÎÐÒØÛæçèð÷øùúûüýþÿ"
SOURCE_SHA256 = "48c483555a958911e85ae7ccf529447668b6d2ad65335ba4c824f76a1da8f1c3"


class VectorPath(BasePen):
    def __init__(self, glyphs, units):
        super().__init__(glyphs)
        self.units = units
        self.commands = []

    def emit(self, op, *points):
        p = [str(round(1000 * z / self.units)) for x, y in points for z in (x, -y)]
        self.commands.append(op + " ".join(p))

    def _moveTo(self, p):
        self.emit("M", p)

    def _lineTo(self, p):
        self.emit("L", p)

    def _qCurveToOne(self, p1, p2):
        self.emit("Q", p1, p2)

    def _curveToOne(self, p1, p2, p3):
        self.emit("C", p1, p2, p3)

    def _closePath(self):
        self.emit("Z")

    def _endPath(self):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("font", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if hashlib.sha256(args.font.read_bytes()).hexdigest() != SOURCE_SHA256:
        parser.error("L’empremta del fitxer TTF no correspon a la descàrrega auditada.")
    with TTFont(args.font) as font:
        units = font["head"].unitsPerEm
        glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
        out = {}
        for char in CHARS:
            glyph = glyphs[cmap[ord(char)]]
            p = VectorPath(glyphs, units)
            glyph.draw(p)
            out[char] = [round(1000 * glyph.width / units), "".join(p.commands)]
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(out, file, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
        file.write("\n")


if __name__ == "__main__":
    main()
