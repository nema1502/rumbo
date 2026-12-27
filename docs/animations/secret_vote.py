"""How a vote can be secret and its result can be checked: whoever came in leaves a seal, a vote proves that it is from one
of the seals without saying which, and a second vote of the same person shows the same number.

README.md says what each thing is in the code.
"""
import numpy as np
from manim import DOWN, RIGHT, UP, Circle, Ellipse, FadeIn, LaggedStart, Line, ManimColor, RoundedRectangle, VGroup, interpolate_color
from manim.utils.rate_functions import ease_in_out_sine, ease_out_cubic

from brand import ACCENT, ANYONE, ANYONE_HEAD, BLUE, DOOR_AMBER, INK, NEEDLE, PAPER, SEAL, SKY, body, place, title
from cast import Counter, Person, Phone
from motion import Answer, Count, Fly, Motion, Ripple, Rise, Walk, Wave, after
from stage import Story, depth, pen

PEOPLE = 16
FIRST_VOTE, THE_OTHERS = "B", "BABBABABBAABBAB"
NUMBER = "4827"  # it stands for the nullifier hash, which is much longer
INKS = {"A": BLUE, "B": NEEDLE}


class Tree(VGroup):
    """The tree of the seals, lying on the floor: from the sixteen at the edge, two by two, to the one at the center."""

    REACH = (0.76, 0.55, 0.35, 0.17, 0.0)

    def __init__(self, stage, bearings, color, width):
        super().__init__()
        for level, (near, far) in enumerate(zip(self.REACH, self.REACH[1:])):
            parents = [(a + b) / 2 for a, b in zip(bearings[::2], bearings[1::2])]
            for i, bearing in enumerate(bearings):
                branch = self.branch(stage, (bearing, near), (parents[i // 2] if far else bearing, far), color, width)
                branch.level = level
                self.add(branch)
            bearings = parents
        self.whole = [branch.copy() for branch in self]

    @staticmethod
    def branch(stage, child, parent, color, width):
        """It leaves the child and reaches the parent in the direction of the center, and turns on the way."""
        t, half = np.linspace(0, 1, 9), (child[1] + parent[1]) / 2
        weights = np.array([(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t**2, t**3])
        bearings = np.array([child[0], child[0], parent[0], parent[0]]) @ weights
        reaches = np.array([child[1], half, half, parent[1]]) @ weights
        return pen([stage.at(bearing, reach) for bearing, reach in zip(bearings, reaches)], color, width, smooth=True)

    def show(self, start, end):
        """Only the part between two moments of the way to the center. Each level takes one."""
        for branch, whole in zip(self, self.whole):
            a, b = np.clip([start - branch.level, end - branch.level], 0, 1)
            branch.pointwise_become_partial(whole, a, b)
            branch.set_stroke(opacity=float(b - a > 1e-3))


class Grow(Motion):
    """The tree grows from the seals to the center."""

    def frame(self, t):
        self.mobject.show(0, 4 * ease_in_out_sine(t))


class Pulse(Motion):
    """A light goes from every seal to the center at the same time: nobody can tell from which one it comes."""

    def frame(self, t):
        self.mobject.show(5.6 * t - 1.6, 5.6 * t)


class LeaveSeal(Motion):
    """A light goes from a person to the floor in front of them."""

    def __init__(self, seal, person, **options):
        self.hand, self.floor = person.feet + UP * 0.5, seal.get_center()
        super().__init__(seal, introducer=True, **options)

    def frame(self, t):
        self.mobject.move_to(self.hand + (self.floor - self.hand) * t + UP * 0.9 * t * (1 - t))
        self.mobject.set_opacity(float(t > 0))


class BecomeAnyone(Motion):
    """Everyone loses their colors, from the front to the back, until nobody can be told apart."""

    def frame(self, t):
        front = self.mobject[0].feet[1]
        for person, before in zip(self.mobject, self.starting_mobject):
            done = float(np.clip((t - 0.14 * (person.feet[1] - front)) / 0.4, 0, 1))
            for part, was, color in zip(person[1:3], before[1:3], (ANYONE, ANYONE_HEAD)):
                part.set_fill(interpolate_color(was.get_fill_color(), ManimColor(color), done))
            for hat in person[3:]:  # it would still give someone away
                hat.set_fill(opacity=1 - done)


class Ballot(VGroup):
    """A vote seen up close: the answer and, below it, the number that comes out of the person's secret."""

    def __init__(self, answer, at):
        sheet = RoundedRectangle(corner_radius=0.16, width=1.8, height=1.42, stroke_width=0).set_fill(PAPER, 1)
        cut = [Line([x, -0.09, 0], [x + 0.07, -0.09, 0], stroke_color="#B9B09F", stroke_width=2.5) for x in np.arange(-0.8, 0.75, 0.139)]
        self.answer = VGroup(sheet, *cut, place(title(answer, 64, INKS[answer], heavy=True), 0, 0.02, "center"))
        self.stub = RoundedRectangle(corner_radius=0.16, width=1.8, height=0.62, stroke_width=0).set_fill(PAPER, 1).shift(DOWN * 0.4)
        self.number = place(body(NUMBER, 40, INK, bold=True), 0, -0.6, "center")
        super().__init__(self.answer, self.stub, self.number)
        self.shift(at).set_z_index(700)

    def tear(self):
        """The answer leaves, to be counted. The number stays where everyone can see it."""
        self.answer.set_opacity(0)
        return VGroup(self.stub, self.number)


class Vote(VGroup):
    """A vote on its way to be counted. It has an answer, and no name."""

    def __init__(self, answer, at, size=0.0):
        self.light, self.size = SKY if answer == "A" else ACCENT, size
        card = RoundedRectangle(corner_radius=0.3, width=2.0, height=2.0, stroke_width=0).set_fill(PAPER, 1)
        letter = title(answer, 145, INKS[answer], heavy=True)[0].move_to(card)
        super().__init__(card, letter)
        self.parts, self.shapes = [card, letter], [card.points.copy(), letter.points.copy()]
        self.put(np.array(at, float), size)

    def put(self, at, size):
        for part, shape in zip(self.parts, self.shapes):
            part.points = shape * size + at
        return self


class SecretVote(Story):
    name, place_of_stage = "secret-vote", (3.2, -0.5)

    def construct(self):
        self.only_who_came_in()
        self.a_seal_from_each_one()
        self.a_vote_arrives()
        self.the_same_person_again()
        self.count_them_all()

    # ---------- What is on the stage

    def set_the_people(self):
        bearings = self.stage.evenly(PEOPLE, 180, 540, halves=True)
        self.people = VGroup(*[Person(i, self.stage.at(bearing), hat=i == 0) for i, bearing in enumerate(bearings)])
        self.tree = Tree(self.stage, bearings, SEAL, 5).set_z_index(1)
        self.sparks = Tree(self.stage, bearings, "#E4FFF8", 9).set_z_index(2)
        places = [self.stage.at(bearing, Tree.REACH[0]) for bearing in bearings]
        self.seals = VGroup(*[Ellipse(width=0.21, height=0.14, stroke_width=0).set_fill(SEAL, 1).move_to(place) for place in places])
        self.root = Ellipse(width=0.42, height=0.27, stroke_width=0).set_fill(SEAL, 1).move_to(self.stage.center)

    def paper(self):
        """The ballot that everyone gets: two answers, and none is marked."""
        sheet = RoundedRectangle(corner_radius=0.18, width=1.7, height=2.0, stroke_width=0).set_fill(PAPER, 1)
        rows = VGroup()
        for answer, y in (("A", 0.17), ("B", -0.72)):
            rows.add(place(title(answer, 62, INKS[answer], heavy=True), -0.55, y))
            rows.add(Circle(radius=0.2).set_fill(opacity=0).set_stroke("#8A93A0", 5).move_to([0.42, y + 0.27, 0]))
        return VGroup(sheet, rows).move_to(self.stage.center + UP * 0.75).set_z_index(depth(self.stage.center[1]))

    def team(self, answer, x, color):
        return Counter(f'{self.words["team"]} {answer}', x, lambda votes, size: place(title(str(votes), size, color, heavy=True), 0, 0), half=0.5)

    # ---------- What happens

    def only_who_came_in(self):
        self.set_the_people()
        paper, self.caption = self.paper(), self.lines("question")
        self.add(*self.people[1:], paper, *self.caption)
        self.wait(0.4)
        self.play(Wave(self.people[1:], run_time=1.6))

        first, home, gate = self.people[0], self.people[0].feet, self.stage.center + [-0.25, -2.95, 0]
        door = Phone(self.stage.center + [0.95, -2.85, 0], shows="reader")
        self.play(
            self.say("door"),
            Rise(paper, paper.get_bottom(), down=True, run_time=0.35),
            Rise(door, door.base, run_time=0.7),
            Walk(first, gate + [-2.4, 0, 0], gate, from_dark=True, run_time=1.1),
        )
        self.play(Answer(door, "welcome", run_time=0.55))
        self.play(Walk(first, home, steps=2, run_time=0.6), after(0.25, Rise(door, door.base, down=True, run_time=0.35)))
        self.wait(0.3)

    def a_seal_from_each_one(self):
        """First the person who has just come in, and from there to both sides."""
        order = sorted(range(PEOPLE), key=lambda i: min(i, PEOPLE - i))
        leave = [LeaveSeal(self.seals[i], self.people[i], run_time=0.45) for i in order]
        self.play(self.say("seal"), after(0.3, LaggedStart(*leave, lag_ratio=0.15)))
        self.play(Grow(self.tree, run_time=1.1), after(0.85, Rise(self.root, self.stage.center, run_time=0.5)))
        self.wait(0.35)

    def a_vote_arrives(self):
        self.sky = self.stage.center + UP * 3.4
        ballot = Ballot(FIRST_VOTE, self.sky)
        self.play(self.say("proof"), BecomeAnyone(self.people, run_time=1.0))
        self.prove(ballot)
        self.wait(0.6)
        self.teams = {"A": self.team("A", -6.6, SKY), "B": self.team("B", -3.0, ACCENT)}
        self.play(self.say("whose"), FadeIn(*self.teams.values(), run_time=0.4))
        self.wait(0.9)
        self.used, counted = ballot.tear(), self.teams[FIRST_VOTE]
        self.play(
            Fly(Vote(FIRST_VOTE, self.sky + UP * 0.31, size=0.42), counted.middle, height=0.2, big=0.36, run_time=0.9),
            Count(counted, [0.87]),
            after(0.3, self.used.animate(run_time=0.5, rate_func=ease_out_cubic).shift(RIGHT * 2.1)),
        )

    def prove(self, ballot, *others):
        """The light of all the seals reaches the center, and the vote comes out of there."""
        rise = Rise(ballot, self.stage.center, run_time=0.75)
        self.play(*others, Pulse(self.sparks, run_time=0.9), after(0.75, Ripple(self.stage.center, SEAL, run_time=0.8)), after(0.85, rise))

    def the_same_person_again(self):
        ballot = Ballot("A", self.sky)
        self.prove(ballot, self.say("again"))
        self.wait(0.2)
        for stub in (ballot.stub, self.used[0]):
            stub.set_fill(DOOR_AMBER)
        self.wait(1.4)
        self.used[0].set_fill(PAPER)
        self.play(Rise(ballot, self.stage.center, down=True, run_time=0.4))

    def count_them_all(self):
        start, every, flight = 0.6, 0.11, 0.95
        # In front of the numbers: behind them, a vote for A would seem to go into the number of B.
        flights = [Fly(Vote(answer, self.stage.center), self.teams[answer].middle, height=1.2, big=0.26, layer=650, run_time=flight) for answer in THE_OTHERS]
        arrivals = {name: [start + flight + every * i for i, answer in enumerate(THE_OTHERS) if answer == name] for name in self.teams}
        self.play(
            self.say("count"),
            Rise(self.used, self.used.get_center(), down=True, run_time=0.4),
            LaggedStart(*[Pulse(self.sparks, run_time=0.9) for _ in range(3)], lag_ratio=1),
            after(start, LaggedStart(*flights, lag_ratio=every / flight)),
            *[Count(team, arrivals[name]) for name, team in self.teams.items()],
        )
        self.play(FadeIn(self.note(), run_time=0.4))
        self.wait(3.5)


class SecretVoteEn(SecretVote):
    language = "en"


class SecretVoteEs(SecretVote):
    language = "es"
