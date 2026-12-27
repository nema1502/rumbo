"""Where each sponsor dollar goes: 49 go in, one leaves for each person that two phones signed for, and the rest goes back.

The numbers are the ones of docs/replay.md, a run on the Stellar testnet. README.md says what each thing is in the code.
"""
import numpy as np
from manim import DOWN, UP, Ellipse, FadeIn, LaggedStart, Succession, VGroup

from brand import GOLD, WELL, money
from cast import Coin, Counter, Person, Phone
from motion import Answer, Count, Fly, Motion, Rise, Walk, after
from stage import Story, depth, pen

SEATS, CAME = 49, 35


class Shimmer(Motion):
    """A light runs along the coins once, so that the eye counts them."""

    def frame(self, t):
        for i, coin in enumerate(self.mobject):
            near = np.exp(-(((1.3 * t - 0.15) - i / SEATS) / 0.045) ** 2)
            coin.put(coin.home, coin.size * (1 + 0.4 * near))


class SponsorDollar(Story):
    name = "sponsor-dollar"

    def construct(self):
        self.the_deposit()
        self.someone_arrives()
        self.one_dollar()
        self.the_same_person_again()
        self.everyone_else()
        self.the_rest_goes_back()

    # ---------- What is on the stage

    def set_the_coins(self):
        """One coin for each seat, along the ring. The front stays open: that is the gate."""
        places = [self.stage.at(bearing) for bearing in self.stage.evenly(SEATS, 216, 504)]
        holes = [Ellipse(width=0.17, height=0.09, stroke_width=0).set_fill(WELL, 1).move_to(place) for place in places]
        self.coins = VGroup()
        for spot in places:
            coin = Coin(spot + UP * 0.12).set_z_index(depth(spot[1]))
            coin.home, coin.waiting = coin.get_center(), True
            self.coins.add(coin)
        glow = [pen([(0, 0), (1, 0)], GOLD, width).set_stroke(opacity=opacity) for width, opacity in ((74, 0.05), (56, 0.06), (40, 0.08))]
        self.glow = VGroup(*glow).add_updater(self.light)
        self.light(self.glow)
        self.add(VGroup(*holes), self.glow, *self.coins)

    def light(self, glow):
        """The light of the coins that are still there."""
        homes = [coin.home for coin in self.coins if coin.waiting]
        for line in glow:
            line.set_points_smoothly(homes) if len(homes) > 1 else line.set_stroke(opacity=0)

    def crowd(self):
        """Where people stand: like the seeds of a sunflower, and the places at the back first."""
        turn, reach = np.pi * (3 - np.sqrt(5)), np.sqrt((np.arange(CAME) + 0.5) / CAME)
        spots = [self.stage.center + [2.3 * r * np.sin(i * turn), 0.24 + 1.05 * r * np.cos(i * turn), 0] for i, r in enumerate(reach)]
        return sorted(spots, key=lambda spot: -spot[1])

    # ---------- What happens

    def the_deposit(self):
        self.set_the_coins()
        self.price = money(SEATS, 190).move_to(self.stage.center + UP * 0.12).set_z_index(depth(self.stage.center[1]))
        self.caption = self.lines("question")
        self.add(self.price, *self.caption)
        self.wait(0.4)
        self.play(Shimmer(self.coins, run_time=1.6))
        self.play(self.say("deposit"))
        self.wait(1.7)

    def someone_arrives(self):
        self.gate, self.inside = self.stage.center + DOWN * 3.2, self.stage.center + DOWN * 1.8
        self.theirs = Phone(self.gate + [-1.05, 0.2, 0], shows="pass", signature=0)
        self.door = Phone(self.gate + [1.05, 0.2, 0], shows="reader", signature=1)
        self.organizer = Counter(self.words["organizer"], -6.6, money)
        self.first = Person(0, hat=True)
        self.play(
            self.say("sign"),
            Rise(self.price, self.price.get_bottom(), down=True, run_time=0.35),
            FadeIn(self.organizer, run_time=0.5),
            Rise(self.door, self.door.base, run_time=0.7),
            Walk(self.first, self.gate + [-2.6, -0.42, 0], self.gate, from_dark=True, run_time=1.1),
        )
        self.play(Rise(self.theirs, self.gate + [-0.3, 0.5, 0], run_time=0.6))
        self.play(Answer(self.theirs, "signed", run_time=0.55))
        self.play(Answer(self.door, "signed", run_time=0.55))
        self.wait(0.35)

    def one_dollar(self):
        spots = self.crowd()
        self.home = min(spots, key=lambda spot: np.linalg.norm(spot - self.stage.center - [-1.1, -0.7, 0]))
        self.spots = [spot for spot in spots if spot is not self.home]
        self.play(
            self.say("pay"),
            Fly(self.coins[-1], self.organizer.middle, run_time=1.2),
            Count(self.organizer, [1.16]),
            after(0.35, Walk(self.first, self.inside, self.home, run_time=1.1)),
        )
        self.wait(1.0)

    def the_same_person_again(self):
        self.play(
            self.say("again"),
            Walk(self.first, self.inside, self.gate, run_time=1.0),
            after(0.45, Answer(self.theirs, "pass", run_time=0.4)),
            after(0.45, Answer(self.door, "reader", run_time=0.4)),
        )
        self.play(Answer(self.theirs, "signed", run_time=0.45))
        self.play(Answer(self.door, "again", run_time=0.45))
        self.wait(1.1)

    def signing(self, phone, seconds):
        """Each person needs both signatures, so they are drawn again and again while people pass."""
        return Succession(*[Answer(phone, "signed", run_time=0.42) for _ in range(round(seconds / 0.42))])

    def everyone_else(self):
        """One coin for each person. It takes off when they pass between the two phones."""
        self.play(
            Walk(self.first, self.inside, self.home, run_time=0.9),
            Answer(self.theirs, "pass", run_time=0.4),
            Answer(self.door, "reader", run_time=0.4),
        )
        dice, start, every, walk, flight = np.random.default_rng(7), 0.5, 0.09, 1.05, 0.9
        queue = [self.gate + [dice.uniform(-0.7, 0.7), -0.55, 0] for _ in self.spots]
        walks = [Walk(Person(i + 1), queue[i], self.gate + UP * 0.5, spot, from_dark=True, run_time=walk) for i, spot in enumerate(self.spots)]
        flights = [Fly(coin, self.organizer.middle, run_time=flight) for coin in self.coins[SEATS - CAME : SEATS - 1][::-1]]
        self.play(
            self.say("people"),
            *[after(start, self.signing(phone, every * len(walks) + 0.3)) for phone in (self.theirs, self.door)],
            after(start, LaggedStart(*walks, lag_ratio=every / walk)),
            after(start + 0.3, LaggedStart(*flights, lag_ratio=every / flight)),
            Count(self.organizer, [start + 0.3 + flight + every * i for i in range(len(flights))]),
        )
        self.wait(0.5)

    def the_rest_goes_back(self):
        sponsor, left, every, flight = Counter(self.words["sponsor"], -3.0, money), self.coins[: SEATS - CAME], 0.08, 0.95
        self.play(
            self.say("back"),
            FadeIn(sponsor, run_time=0.4),
            *[Rise(phone, phone.base, down=True, run_time=0.4) for phone in (self.theirs, self.door)],
        )
        self.play(
            LaggedStart(*[Fly(coin, sponsor.middle, height=1.2, run_time=flight) for coin in left], lag_ratio=every / flight),
            Count(sponsor, [flight + every * i for i in range(len(left))]),
        )
        self.play(FadeIn(self.note(), run_time=0.4))
        self.wait(5.5)


class SponsorDollarEn(SponsorDollar):
    language = "en"


class SponsorDollarEs(SponsorDollar):
    language = "es"
