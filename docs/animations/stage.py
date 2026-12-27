"""The stage that both animations share: the words at the left and, at the right, a compass that lies on the floor."""
import json
from pathlib import Path

import numpy as np
from manim import DOWN, UP, AnimationGroup, Ellipse, FadeIn, FadeOut, Intersection, Line, Mobject, Scene, VGroup, VMobject, linear
from manim.constants import CapStyleType, LineJointType
from manim.utils.rate_functions import ease_out_cubic

from brand import ACCENT, CREAM, DARK, GROUND, MUTED, RING, RING_SIDE, TICK, WELL, body, place, title
from motion import after

CAPTIONS = json.loads((Path(__file__).parent / "captions.json").read_text(encoding="utf-8"))


def depth(y):
    """What is lower on the screen is closer, and covers what is behind."""
    return 100 - 10 * y


def pen(points, color, width, smooth=False):
    """An open line with round ends."""
    line = VMobject(stroke_color=color, stroke_width=width, fill_opacity=0)
    points = [np.array([*point[:2], 0.0]) for point in points]
    line.set_points_smoothly(points) if smooth else line.set_points_as_corners(points)
    line.cap_style, line.joint_type = CapStyleType.ROUND, LineJointType.ROUND
    return line


class Stage:
    """A compass seen from the front and from above. A place on it is a bearing, in degrees clockwise from the back, and a
    reach, from 0 at the center to 1 at the edge."""

    WIDTH, DEPTH, INSIDE = 3.35, 2.08, 0.86
    BAND = 0.93  # the middle of the ring, where the coins and the people stand

    def __init__(self, x, y):
        self.center = np.array([x, y, 0.0])

    def at(self, bearing, reach=BAND):
        angle = np.radians(bearing)
        return self.center + reach * np.array([np.sin(angle) * self.WIDTH, np.cos(angle) * self.DEPTH, 0])

    def evenly(self, count, start, end, halves=False):
        """Bearings along the ring that look equally far from each other. With `halves`, it starts half a step in."""
        fine = np.linspace(start, end, 4000)
        steps = np.linalg.norm(np.diff([self.at(bearing) for bearing in fine], axis=0), axis=1)
        along = np.concatenate([[0], np.cumsum(steps)]) / steps.sum()
        return np.interp((np.arange(count) + 0.5) / count if halves else np.linspace(0, 1, count), along, fine)

    def disc(self, reach, color, down=0.0):
        disc = Ellipse(width=2 * self.WIDTH * reach, height=2 * self.DEPTH * reach, stroke_width=0)
        return disc.move_to(self.center + DOWN * down).set_fill(color, 1)

    def drawing(self):
        well = self.disc(self.INSIDE, WELL)
        ground = Intersection(self.disc(self.INSIDE, GROUND, down=0.07), well).set_fill(GROUND, 1).set_stroke(width=0)
        marks = VGroup()
        for bearing in range(0, 360, 5):
            if bearing % 90:
                marks.add(Line(self.at(bearing, 0.985), self.at(bearing, 0.955), stroke_color=TICK, stroke_width=2, stroke_opacity=0.6))
            else:
                marks.add(Line(self.at(bearing, 0.985), self.at(bearing, 0.875), stroke_color=ACCENT, stroke_width=9))
        return VGroup(self.disc(1.03, DARK, down=0.42), self.disc(1, RING_SIDE, down=0.2), self.disc(1, RING), well, ground, marks)


class Story(Scene):
    """A scene with a caption that changes, always in the same place."""

    name, language, place_of_stage = "", "en", (3.2, 0.0)
    SIZE, LEAD, LEFT_EDGE, LAST_LINE, WIDEST = 58, 0.91, -6.6, -2.4, 6.1

    def setup(self):
        self.words = CAPTIONS[self.name][self.language]
        self.stage = Stage(*self.place_of_stage)
        self.add(self.stage.drawing())
        # Manim paints only once whatever comes before the first thing that moves. This one always does, so all that comes
        # after it is painted in each frame, from the back to the front.
        self.add(Mobject().add_updater(lambda mobject: mobject))
        self.caption = VGroup()

    def add_mobjects_from_animations(self, animations):
        """Manim puts the nameless group of each AnimationGroup on the stage, and that takes apart the groups that were
        already there. Here it gets the animations one by one."""
        def one_by_one(some):
            for animation in some:
                yield from one_by_one(animation.animations) if isinstance(animation, AnimationGroup) else [animation]
        super().add_mobjects_from_animations(list(one_by_one(animations)))

    def lines(self, key):
        """A caption. A line that starts with an asterisk goes in the color of the brand."""
        texts, block = self.words["captions"][key], VGroup()
        for i, line in enumerate(texts):
            drawn = title(line.lstrip("*"), self.SIZE, ACCENT if line.startswith("*") else CREAM)
            if drawn.width > self.WIDEST:
                raise ValueError(f'"{line}" does not fit ({drawn.width:.2f} of {self.WIDEST}): write it shorter')
            block.add(place(drawn, self.LEFT_EDGE, self.LAST_LINE + (len(texts) - 1 - i) * self.LEAD))
        return block.set_z_index(900)

    def say(self, key):
        """The caption changes: the old one leaves at once, and the new one comes in line by line."""
        old, self.caption = self.caption, self.lines(key)
        # It fades evenly: if its last trace were very faint, WebP would take it for the background and leave it there.
        leave = [FadeOut(line, run_time=0.14, rate_func=linear) for line in old]
        enter = [FadeIn(line, shift=UP * 0.16, run_time=0.34, rate_func=ease_out_cubic) for line in self.caption]
        return AnimationGroup(*leave, *[after(0.14 + 0.07 * i, line) for i, line in enumerate(enter)])

    def note(self):
        """The small print, under the last caption."""
        lines = [place(body(line, 29, MUTED), self.LEFT_EDGE, -3.54 + 0.42 * i) for i, line in enumerate(reversed(self.words["note"]))]
        return VGroup(*lines).set_z_index(900)
