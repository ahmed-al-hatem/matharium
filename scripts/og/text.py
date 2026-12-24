#!/usr/bin/env python3
"""Turn the share card's words into SVG outlines (scripts/og/text.json).

The card is drawn by librsvg (through ffmpeg), which cannot load web fonts, so the words are
stored as paths. Run it again only when a text below changes:

    pip install fonttools brotli uharfbuzz
    python3 -I scripts/og/text.py node_modules/@fontsource/space-grotesk/files

Shaping (kerning, ligatures) comes from HarfBuzz, so the outlines match the browser's text.
"""
import json
import sys
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

# key: (text, weight)
TEXTS = {
    'wordmark': ('Matharium', 600),
    'tagline': ('Graph, solve, construct and plot.', 500),
    'apps': ('Graphing \u00b7 Geometry \u00b7 3D \u00b7 CAS \u00b7 Probability \u00b7 Scientific', 500),
    'offline': ('Free \u00b7 Works offline \u00b7 English and Arabic', 400),
}


def outline(font_dir: Path, text: str, weight: int) -> dict:
    path = font_dir / f'space-grotesk-latin-{weight}-normal.woff2'
    tt = TTFont(path)
    tt.flavor = None  # decompressed in memory, so HarfBuzz can read the same bytes
    from io import BytesIO
    buf = BytesIO()
    tt.save(buf)
    face = hb.Face(buf.getvalue())
    font = hb.Font(face)
    upm = face.upem
    b = hb.Buffer()
    b.add_str(text)
    b.guess_segment_properties()
    hb.shape(font, b, {'kern': True, 'liga': True})
    glyphs = tt.getGlyphSet()
    order = tt.getGlyphOrder()
    pen = SVGPathPen(glyphs, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.'))
    x = 0
    for info, pos in zip(b.glyph_infos, b.glyph_positions):
        name = order[info.codepoint]
        # flip y: font units grow upward, SVG units grow downward
        glyphs[name].draw(TransformPen(pen, (1, 0, 0, -1, x + pos.x_offset, -pos.y_offset)))
        x += pos.x_advance
    os2 = tt['OS/2']
    return {'d': pen.getCommands(), 'width': x, 'upm': upm, 'capHeight': os2.sCapHeight}


def main() -> None:
    font_dir = Path(sys.argv[1] if len(sys.argv) > 1 else 'node_modules/@fontsource/space-grotesk/files')
    out = {key: outline(font_dir, text, weight) | {'text': text} for key, (text, weight) in TEXTS.items()}
    dest = Path(__file__).with_name('text.json')
    dest.write_text(json.dumps(out, indent=1) + '\n')
    print(f'wrote {dest}')


if __name__ == '__main__':
    main()
