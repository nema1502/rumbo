"""Who and what comes on the stage: the people, the coins, the numbers and the phones."""
import numpy as np
from manim import ORIGIN, UP, Circle, Ellipse, ManimColor, RoundedRectangle, Square, VGroup, interpolate_color

from brand import (
    ACCENT, CLOTHES, CREAM, CREAM_2, DOOR_AMBER, DOOR_GREEN, GOLD, GOLD_EDGE, GOLD_INK, INK, NIGHT, PAPER, SHADOW, SKINS, STRAW,
    body, place, title,
)
from stage import depth, pen


class Person(VGroup):
    """Someone who came. `look` picks their clothes and their skin. They look smaller the farther they stand."""

    def __init__(self, look, feet=ORIGIN, hat=False):
        shadow = Ellipse(width=0.46, height=0.13, stroke_width=0).set_fill(SHADOW, 0.45)
        clothes = RoundedRectangle(corner_radius=0.17, width=0.34, height=0.545, stroke_width=0).shift(UP * 0.27)
        head = Circle(radius=0.17, stroke_width=0).shift(UP * 0.62)
        super().__init__(shadow, clothes.set_fill(CLOTHES[look * 3 % len(CLOTHES)], 1), head.set_fill(SKINS[look * 5 % len(SKINS)], 1))
        if hat:
            brim = Ellipse(width=0.56, height=0.13, stroke_width=0).shift(UP * 0.71)
            crown = RoundedRectangle(corner_radius=0.08, width=0.24, height=0.2, stroke_width=0).shift(UP * 0.79)
            self.add(brim.set_fill(STRAW, 1), crown.set_fill(STRAW, 1))
        self.shapes = [part.points.copy() for part in self]
        self.colors = [part.get_fill_color() for part in self]
        self.stand(feet)

    def stand(self, feet, hop=0.0, seen=1.0):
        """`seen` goes from 0, still in the dark, to 1."""
        self.feet = np.array(feet, float)
        size = 1.02 - 0.15 * self.feet[1]
        for i, (part, shape, color) in enumerate(zip(self, self.shapes, self.colors)):
            if i == 0:  # the shadow stays on the floor when the person hops
                part.points = shape * size + self.feet
                part.set_fill(opacity=0.45 * seen)
            else:
                part.points = shape * size + self.feet + UP * hop
                part.set_fill(interpolate_color(ManimColor(NIGHT), color, seen), float(seen > 0))
        return self.set_z_index(depth(self.feet[1]))


class Coin(VGroup):
    """One dollar. Its sign shows when it is big enough to be read."""

    size, light = 0.19, GOLD

    def __init__(self, at):
        disc = Circle(radius=1).set_fill(GOLD, 1).set_stroke(GOLD_EDGE, 2.6)
        rim = Circle(radius=0.68).set_fill(opacity=0).set_stroke(GOLD_EDGE, 1.5)
        sign = title("$", 40, GOLD_INK, heavy=True).move_to(ORIGIN)[0]
        sign.scale(1.15 / sign.height)
        super().__init__(disc, rim, sign)
        self.parts, self.shapes = [disc, rim, sign], [disc.points.copy(), rim.points.copy(), sign.points.copy()]
        self.put(np.array(at, float), self.size)

    def put(self, at, radius):
        for part, shape in zip(self.parts, self.shapes):
            part.points = shape * radius + at
        self.parts[-1].set_fill(opacity=float(np.clip((radius - 0.2) / 0.08, 0, 1)))
        return self


class Counter(VGroup):
    """A name and its number. `draw(amount, size)` draws the number, with its baseline at zero. What is counted goes into
    its `middle`, which is `half` a number away from its left edge."""

    def __init__(self, name, x, draw, half=0.95, y=0.98, size=144):
        self.draw, self.size, self.corner, self.drawn = draw, size, np.array([x, y, 0]), {}
        self.middle = self.corner + [half, 0.7, 0]
        self.number = VGroup()
        super().__init__(place(body(name, 34, CREAM_2, bold=True), x, y + 2.07), self.number)
        self.show(0)

    def show(self, amount, scale=1.0):
        if amount not in self.drawn:
            number = self.draw(amount, self.size)
            self.drawn[amount] = number.shift([self.corner[0] - number.get_left()[0], self.corner[1], 0])
        self.amount = amount
        self.number.become(self.drawn[amount].copy().scale(scale, about_point=self.middle))
        self.set_z_index(600)


QR = ("1110111", "1010101", "1110111", "0101010", "1110110", "1010011", "1110101")
SIGNATURES = (
    [(-36, -5), (-30, 16), (-22, 22), (-22, -12), (-14, 2), (-8, 6), (-6, -4), (2, 5), (8, -4), (14, 5), (20, -3), (38, 8)],
    [(-34, 2), (-26, 20), (-16, 10), (-24, -8), (-12, -10), (-2, 18), (4, -12), (10, 4), (18, 6), (16, -6), (28, 2), (38, -6)],
)


def pictures(signature):
    """What a phone can show: the QR code of a pass, what the camera of the door sees, a signature, and the two answers of
    the scanner of the app: welcome, or already in."""
    unit = 0.8 / len(QR)
    cells = [((column - 3) * unit, (3 - row) * unit) for row, line in enumerate(QR) for column, cell in enumerate(line) if cell == "1"]
    corners = [(-1, 1), (1, 1), (-1, -1), (1, -1)]
    clock = [Circle(radius=0.3).set_fill(opacity=0).set_stroke(INK, 9), pen([(0, 0.16), (0, 0), (0.12, -0.07)], INK, 9)]
    return {
        "pass": (PAPER, [Square(1.03 * unit, stroke_width=0).set_fill(INK, 1).move_to([x, y, 0]) for x, y in cells]),
        "reader": ("#101B2C", [pen([(0.18 * x, 0.36 * y), (0.36 * x, 0.36 * y), (0.36 * x, 0.18 * y)], ACCENT, 7) for x, y in corners]),
        "signed": (DOOR_GREEN, [
            pen([(-0.36, -0.32), (0.36, -0.32)], "#6C9A92", 2.5),
            pen([(x / 100, y / 100) for x, y in SIGNATURES[signature]], CREAM, 8, smooth=True),
        ]),
        "welcome": (DOOR_GREEN, [pen([(-0.3, 0.0), (-0.09, -0.21), (0.32, 0.24)], CREAM, 15)]),
        "again": (DOOR_AMBER, clock),
    }


class Phone(VGroup):
    """A phone as tall as a tower of the gate. It lights the floor with the color of its screen."""

    WIDTH, HEIGHT = 1.15, 2.3

    def __init__(self, base, shows, signature=0):
        self.base = np.array(base, float)
        middle = self.base + UP * self.HEIGHT / 2
        self.light = Ellipse(width=2.3, height=0.55, stroke_width=0).move_to(self.base)
        case = RoundedRectangle(corner_radius=0.2, width=self.WIDTH, height=self.HEIGHT).set_fill("#05090F", 1).set_stroke("#4A5B77", 2.5)
        self.screen = RoundedRectangle(corner_radius=0.13, width=self.WIDTH - 0.14, height=self.HEIGHT - 0.14, stroke_width=0)
        super().__init__(self.light, case.move_to(middle), self.screen.move_to(middle))
        self.colors, self.pictures = {}, {}
        for name, (color, parts) in pictures(signature).items():
            picture = VGroup(*parts).shift(middle)
            picture.solid = [(part.get_fill_opacity(), part.get_stroke_opacity()) for part in picture]
            self.colors[name], self.pictures[name] = color, picture
            self.add(picture)
        self.show(shows).set_z_index(depth(self.base[1]))

    def show(self, name):
        """A screen changes at once: it never fades."""
        self.light.set_fill(self.colors[name], 0.16)
        self.screen.set_fill(self.colors[name], 1)
        for other, picture in self.pictures.items():
            for part, (fill, stroke) in zip(picture, picture.solid):
                part.set_fill(opacity=fill * (other == name)).set_stroke(opacity=stroke * (other == name))
        return self
