"""Regenerate web paths with python3 -m pip install fonttools and python3 scripts/web-icons.py.

Only needed when new icon names are added or Expo's Ionicons change.
The pre-generated JSON is included so builds require no Python dependency.
"""
import json
from pathlib import Path
from subprocess import check_output

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[1]
names = json.loads(check_output(["node", "scripts/web-icon-names.cjs"], cwd=root))
font_path = root / "node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf"
paths = {}
with TTFont(font_path) as font:
    assert font["head"].unitsPerEm == 512, "Check icon metrics before updating"
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    for name, code in names.items():
        svg = SVGPathPen(glyphs)
        # Font coordinates increase upwards. The symbols share a center at (256, 192).
        glyphs[cmap[code]].draw(TransformPen(svg, (1, 0, 0, -1, 0, 448)))
        paths[name] = svg.getCommands()
(root / "assets/web-icons.json").write_text(json.dumps(paths, indent=2) + "\n")
