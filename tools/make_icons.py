#!/usr/bin/env python3
"""Regenerate Replicant's toolbar/extension icons (Pillow).

Motif: a dark rounded square holding a concentric "bullseye" — blue outer,
green middle, red center — echoing the confidence bands and the act of
observing a page.

Rendered with 8x supersampling + LANCZOS downscaling so edges stay smooth
(Pillow draws hard-edged shapes; downscaling anti-aliases them). The 16px
variant drops the middle band — three full bands is one too many at favicon
scale, where it reads as a muddy flower instead of a target.

Run:  python3 tools/make_icons.py
"""
import os

from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), os.pardir, "icons")
OUT = os.path.abspath(OUT)
os.makedirs(OUT, exist_ok=True)

BG = (14, 17, 22, 255)       # #0e1116
BORDER = (48, 54, 61, 255)   # #30363d
BLUE = (88, 166, 255, 255)   # #58a6ff
GREEN = (63, 185, 80, 255)   # #3fb950
RED = (248, 81, 73, 255)     # #f85149

# Works on old (Image.LANCZOS) and new (Image.Resampling.LANCZOS) Pillow.
RESAMPLE = getattr(Image, "Resampling", Image).LANCZOS

SS = 8  # supersample factor: render large, downscale for smooth edges

DESIGN_LARGE = ((0.34, BLUE), (0.21, GREEN), (0.09, RED))
DESIGN_SMALL = ((0.36, BLUE), (0.13, RED))  # 16px: drop the middle band


def render(design, px):
    size = px * SS
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pad = max(1, round(size * 0.04))
    rad = max(2, round(size * 0.18))
    d.rounded_rectangle(
        [pad, pad, size - 1 - pad, size - 1 - pad],
        radius=rad, fill=BG, outline=BORDER, width=max(1, round(size * 0.02)),
    )
    cx = cy = size / 2.0
    for radius, color in design:
        r = size * radius
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color)
    return img.resize((px, px), RESAMPLE)


if __name__ == "__main__":
    for px, design in ((16, DESIGN_SMALL), (48, DESIGN_LARGE), (128, DESIGN_LARGE)):
        path = os.path.join(OUT, f"icon{px}.png")
        render(design, px).save(path)
        print("wrote", path)