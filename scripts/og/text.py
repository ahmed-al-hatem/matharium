#!/usr/bin/env python3
"""Turn the share card's words into SVG outlines (scripts/og/text.json).

The card is drawn by librsvg (through ffmpeg), which cannot load web fonts, so the words are
stored as paths. Run it again only when a text below changes:

    pip install fonttools brotli uharfbuzz
    python3 -I scripts/og/text.py node_modules/@fontsource

Shaping (kerning, ligatures) comes from HarfBuzz, so the outlines match the browser's text.
"""
import json
import sys
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

# key: (text, weight), in Space Grotesk, the interface font
TEXTS = {
    'tagline': ('Graph, solve, construct and plot.', 500),
    # the apps are set apart by space alone, no separator dots (the landing page dropped them too)
    'apps': ('Graphing   Geometry   3D   CAS   Probability   Scientific', 500),
}


# The wordmark as the app's top bar draws it (.logo in src/styles/app.css): Caveat, "a" in coral at weight 500,
# letter-spacing 0.5px at 34px. Each run: (text, weight, colour key in render.mjs)
WORDMARK = [('math', 400, 'white'), ('a', 500, 'coral'), ('rium', 400, 'white')]
WORDMARK_TRACKING = 0.5 / 34  # em


def outline(font_dir: Path, text: str, weight: int, family: str = 'space-grotesk', tracking: float = 0) -> dict:
    path = font_dir / family / 'files' / f'{family}-latin-{weight}-normal.woff2'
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
        x += pos.x_advance + round(tracking * upm)
    os2 = tt['OS/2']
    return {'d': pen.getCommands(), 'width': x, 'upm': upm, 'capHeight': os2.sCapHeight}


def main() -> None:
    font_dir = Path(sys.argv[1] if len(sys.argv) > 1 else 'node_modules/@fontsource')
    out = {key: outline(font_dir, text, weight) | {'text': text} for key, (text, weight) in TEXTS.items()}
    runs, x = [], 0
    for text, weight, colour in WORDMARK:
        run = outline(font_dir, text, weight, 'caveat', WORDMARK_TRACKING)
        runs.append({'d': run['d'], 'x': x, 'colour': colour, 'text': text})
        x += run['width']
    out['wordmark'] = {'runs': runs, 'width': x, 'upm': run['upm'], 'text': ''.join(r[0] for r in WORDMARK)}
    dest = Path(__file__).with_name('text.json')
    dest.write_text(json.dumps(out, indent=1) + '\n')
    print(f'wrote {dest}')


if __name__ == '__main__':
    main()
