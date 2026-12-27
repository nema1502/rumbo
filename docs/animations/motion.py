"""How things move: with weight. They take off slowly, arrive, and come to rest."""
import numpy as np
from manim import Animation, Ellipse, Polygon, Succession, Wait, linear
from manim.utils.rate_functions import ease_in_out_sine, ease_out_cubic


def settle(t):
    """Goes a little too far and comes back, like something heavy that lands."""
    return 1 - np.exp(-6.5 * t) * np.cos(2.2 * np.pi * t) if t < 1 else 1.0


def after(seconds, animation):
    """The same animation, that many seconds later."""
    return Succession(Wait(seconds), animation)


class Motion(Animation):
    """An animation written as a function of time: `frame(t)` draws the instant t, from 0 to 1. With `introducer`, the
    thing is not on the stage until its turn comes."""

    def __init__(self, mobject, run_time=1.0, **options):
        super().__init__(mobject, run_time=run_time, rate_func=linear, **options)

    def interpolate_mobject(self, alpha):
        self.frame(min(1.0, max(0.0, alpha)))


class Walk(Motion):
    """A person goes from stop to stop in small hops. With `from_dark`, they come out of the night at the first stop."""

    def __init__(self, person, *stops, steps=5, from_dark=False, **options):
        self.stops, self.steps, self.from_dark = [np.array(stop, float) for stop in stops], steps, from_dark
        super().__init__(person, introducer=from_dark, **options)

    def begin(self):
        self.path = np.array(self.stops if self.from_dark else [self.mobject.feet, *self.stops])
        lengths = np.linalg.norm(np.diff(self.path, axis=0), axis=1)
        self.reached = np.concatenate([[0], np.cumsum(lengths)]) / lengths.sum()
        super().begin()

    def frame(self, t):
        done = ease_in_out_sine(t)
        feet = [np.interp(done, self.reached, self.path[:, axis]) for axis in range(3)]
        hop = 0.09 * abs(np.sin(np.pi * self.steps * done))
        self.mobject.stand(feet, hop, min(1.0, 4 * t) if self.from_dark else 1.0)


class Wave(Motion):
    """A small hop that goes from one person to the next, all the way around."""

    def frame(self, t):
        for i, person in enumerate(self.mobject):
            turn = np.clip((1.25 * t - i / len(self.mobject)) / 0.25, 0, 1)
            person.stand(person.feet, 0.16 * np.sin(np.pi * turn))


class Rise(Motion):
    """Something grows out of a point and settles. With `down`, it goes back into it and leaves the stage."""

    def __init__(self, thing, point, down=False, **options):
        self.point, self.down = np.array(point, float), down
        super().__init__(thing, introducer=not down, remover=down, **options)

    def frame(self, t):
        size = 1 - ease_out_cubic(t) if self.down else settle(t)
        self.mobject.become(self.starting_mobject)
        self.mobject.scale(max(size, 0.01), about_point=self.point)
        if size < 0.1:  # any smaller, only its lines would be seen, as dots
            self.mobject.set_opacity(0)


class Ripple(Motion):
    """A ring that opens on the floor and fades: something has just been checked there."""

    def __init__(self, center, color, **options):
        ring = Ellipse(width=3.4, height=2.1).move_to(center).set_fill(opacity=0).set_stroke(color, 6, opacity=0)
        super().__init__(ring.set_z_index(2), introducer=True, remover=True, **options)

    def frame(self, t):
        self.mobject.become(self.starting_mobject)
        self.mobject.scale(0.1 + 0.9 * ease_out_cubic(t)).set_stroke(opacity=0.9 * (1 - t) if t > 0 else 0)


class Fly(Motion):
    """Something leaves its place, opens on the way so that it can be read, and goes into a number. It needs a method
    `put(place, size)`, its size at rest in `size`, and the color of its `light`. The numbers are on layer 600."""

    def __init__(self, thing, target, height=1.6, big=0.34, layer=500, **options):
        self.target, self.height, self.big, self.small, self.layer = np.array(target, float), height, big, thing.size, layer
        super().__init__(thing, introducer=True, remover=True, **options)

    def begin(self):
        start = self.mobject.get_center()
        top = max(start[1], self.target[1]) + self.height
        self.curve = start, np.array([start[0] - 0.4, top, 0]), self.target + [3.4, 0.9, 0], self.target
        self.wake = [Polygon(*np.zeros((4, 3)), stroke_width=0).set_fill(self.mobject.light, opacity) for opacity in (0.16, 0.26)]
        self.mobject.add_to_back(*self.wake)
        super().begin()

    def at(self, t):
        a, b, c, d = self.curve
        return (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t**2 * c + t**3 * d

    def frame(self, t):
        self.mobject.waiting = t == 0
        if t == 1:  # it is already inside the number
            self.mobject.set_opacity(0)
            return
        way = t**1.7
        size = self.small + (self.big - self.small) * np.sin(np.pi * min(1.0, 1.05 * way)) ** 0.6
        self.mobject.put(self.at(way), size * min(1.0, 0.05 + (1 - t) / 0.06))
        if t > 0:
            self.mobject.set_z_index(self.layer)
        stretch = min(1.0, 2.5 * t, 6 * (1 - t))
        for wake, length in zip(self.wake, (0.17, 0.09)):
            self.draw_wake(wake.set_z_index(self.layer - 1), way, length * stretch, 0.8 * size)

    def draw_wake(self, wake, way, length, width):
        """The light that it leaves behind: as wide as the thing, and it ends in a point."""
        steps = np.linspace(0, 1, 9)
        middle = np.array([self.at(max(0.0, way - length * step)) for step in steps])
        if np.linalg.norm(middle[0] - middle[-1]) < 1e-3:
            wake.set_points_as_corners([middle[0]] * 4)
            return
        ahead = np.gradient(middle, axis=0)
        side = np.stack([-ahead[:, 1], ahead[:, 0], ahead[:, 2]], axis=1)
        side *= (width * (1 - steps) / np.maximum(np.linalg.norm(side, axis=1), 1e-6))[:, None]
        edge = [*(middle + side), *(middle - side)[::-1]]
        wake.set_points_as_corners([*edge, edge[0]])


class Count(Motion):
    """A number goes up with each arrival, and each one gives it a small push."""

    def __init__(self, counter, arrivals, **options):
        self.first, self.arrivals = counter.amount, np.array(sorted(arrivals))
        super().__init__(counter, run_time=float(self.arrivals[-1]) + 0.6, **options)

    def frame(self, t):
        ago = t * self.run_time - self.arrivals
        landed = ago[ago >= 0]
        push = 0.13 * np.exp(-8 * landed[-1]) * np.cos(9 * landed[-1]) if len(landed) else 0.0
        self.mobject.show(self.first + len(landed), 1 + push)


class Answer(Motion):
    """A phone answers. The screen changes at once, the phone gives a small jump, and if it signs, the pen is seen."""

    def __init__(self, phone, shows, run_time=0.5, **options):
        self.shows = shows
        super().__init__(phone, run_time=run_time, **options)

    def frame(self, t):
        self.mobject.become(self.starting_mobject)
        if t == 0:
            return
        self.mobject.show(self.shows)
        if self.shows == "signed" and t < 1:
            signature = self.mobject.pictures["signed"][-1]
            signature.pointwise_become_partial(signature.copy(), 0, ease_out_cubic(t))
        jump = 0.05 * np.exp(-9 * t) * np.cos(12 * t) if t < 1 else 0
        self.mobject.scale(1 + jump, about_point=self.mobject.base)
