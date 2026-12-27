"""Rumbo's colors and type, from docs/marca.md, and how text is placed. The drawings take all of it from here."""
import os
import tempfile
from pathlib import Path

import manimpango
import numpy as np
from manim import BOLD, NORMAL, SEMIBOLD, ULTRABOLD, Text, VGroup

# The stage is always at night.
NIGHT, DARK = "#0B1626", "#07101D"
CREAM, CREAM_2, MUTED = "#F4EFE6", "#C9C2B5", "#ACB8C9"
ACCENT, SKY, SEAL = "#FF7A45", "#7DB9E8", "#48D4B9"
GOLD, GOLD_EDGE, GOLD_INK = "#F5C451", "#C8942A", "#7A5210"
# What a screen or a ballot shows: the day theme, and the two answers of the door.
PAPER, INK, NEEDLE, BLUE = "#F7F2E8", "#0F1C2E", "#E8541E", "#2F69C4"
DOOR_GREEN, DOOR_AMBER = "#065549", "#F5C451"
# The compass on the floor and the people, as in the world that the app draws for each event.
RING, RING_SIDE, WELL, GROUND = "#2B4468", "#16273F", "#0D1B30", "#12243E"
TICK, SHADOW, STRAW = "#C9D3DF", "#030812", "#EBD7A6"
CLOTHES = ["#FF7A45", "#2FBFA6", "#5FA3D6", "#F4EFE6", "#F4A4AC", "#FF9567", "#3E7CA6"]
SKINS = ["#C98E5C", "#F0C39C", "#8F5B3A", "#6B3F2A"]
# Someone, without anything that tells who.
ANYONE, ANYONE_HEAD = "#5A6B86", "#8496AF"

BODY, TITLE = "Inter", "Bricolage Grotesque 96pt"
FONTS = Path(__file__).resolve().parents[2] / "app" / "informes" / "fuentes"


def _load_fonts():
    """Loads the fonts without installing them. On Windows, Pango reads again every font on its list each time it draws a
    text, so the list is emptied after a first one: Pango keeps the fonts, and a text takes no time."""
    for font in sorted(FONTS.glob("*.ttf")):
        manimpango.register_font(str(font))
    first = os.path.join(tempfile.gettempdir(), f"rumbo-fonts-{os.getpid()}.svg")
    manimpango.MarkupUtils.text2svg("Rumbo", BODY, "NORMAL", "NORMAL", 12, 0, False, first, 0, 0, 200, 50)
    manimpango.registered_fonts.clear()
    if os.path.exists(first):
        os.remove(first)


_load_fonts()


def body(string, size, color=CREAM, bold=False):
    return Text(string, font=BODY, font_size=size, color=color, weight=SEMIBOLD if bold else NORMAL, warn_missing_font=False)


def title(string, size, color=CREAM, heavy=False):
    return Text(string, font=TITLE, font_size=size, color=color, weight=ULTRABOLD if heavy else BOLD, warn_missing_font=False)


def place(line, x, y, align="left"):
    """Puts a line of text by its baseline, so that one with a "g" sits like one without it. The baseline is the middle
    value of the feet of its letters."""
    edge = {"left": line.get_left(), "right": line.get_right(), "center": line.get_center()}[align]
    return line.shift([x - edge[0], y - np.median([letter.get_bottom()[1] for letter in line]), 0])


def money(amount, size, color=GOLD):
    """A price as on a label: a big number, and a small dollar sign that hangs from its top."""
    number = place(title(str(amount), size, color, heavy=True), 0, 0)
    sign = title("$", size / 2, color, heavy=True)
    top = 0.98 * title("0", size, heavy=True).height
    return VGroup(sign.shift([-0.0006 * size - sign.get_right()[0], top - sign.get_top()[1], 0]), number)
