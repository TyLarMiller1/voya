"""What each sound is made of (tools/sfx/build.py reads this). C(clip, start s, gain dB, ...), Y(synth id, ...)."""


def C(c, t=0, g=0, **k):
    return dict(c=c, t=t, g=g, **k)


def Y(s, t=0, g=-10, **k):
    return dict(s=s, t=t, g=g, **k)


R = RECIPES = {}


def one(aid, *mix, **k):
    R[aid] = dict(mix=list(mix), **k)


def steps(surface, clip, evs, d, sub=None, **k):
    """Eight takes of a surface: sfx.footstep.<surface>, .2 ... .8 (AudioSystem never plays the same one twice running)."""
    base = f'sfx.footstep.{surface}'
    for i, e in enumerate(evs):
        mix = [C(clip, ev=e, d=d, b=d * 0.5, **k)]
        if sub:
            mix.append(Y(base, g=sub, hp=45, lp=260))
        R[base if i == 0 else f'{base}.{i + 1}'] = dict(mix=mix, d=d, like=base)


# ---- her feet
steps('concrete', 219673, [1, 2, 3, 5, 6, 8, 10, 12], 0.3, sub=-9)
steps('wood', 273421, [0, 2, 3, 4, 5, 6, 8, 10], 0.34, sub=-8)
steps('tile', 170505, [0, 1, 2, 3, 5, 7, 8, 10], 0.3, sub=-12)
steps('water', 249911, [0, 1, 2, 3, 4, 5, 2, 4], 0.55, hp=70)

# ---- doors, locks, wood
one('sfx.door.shut', C(394909, d=1.3), C(36828, 0, -9, lp=900), d=1.4)
one('sfx.1_3.far_door', C(217796, d=1.4), d=1.4)
one('sfx.2_6.door.shut', C(406197, d=1.9), C(426586, g=-9), d=2.0)
one('sfx.1_4.front_door', C(394909, d=1.2), d=1.2)
one('sfx.1_7.door.shut', C(421478, d=1.1), C(36828, g=-6, lp=500), d=1.2, lift=6)
one('sfx.p1.slam', C(217796, d=1.4), C(421478, 0, -2), C(36828, 0, -4), Y('sfx.p1.slam', g=-10, lp=180), d=1.6)
one('sfx.apt.door.open', C(400391, d=1.7), C(128178, g=-8, ev=0, d=0.3), d=1.7)
one('sfx.1_3.door_open', C(386445, d=0.7), C(376477, 0.15, -2, d=1.5), d=1.7)
one('sfx.1_7.door.creak', C(273466, d=2.6), d=2.6)
one('sfx.1_4.door', C(261465, d=1.3), d=1.3)
one('sfx.2_6.door.open', C(213724, d=1.6), C(406197, g=-12, t=0.1), d=1.7)
one('sfx.shop.door', C(237405, d=1.0), d=1.0)
one('sfx.p1.leaf', C(379748, d=1.3), d=1.3)
one('sfx.p2.door', C(367052, d=1.3), d=1.3)
one('sfx.2_6.locker', C(54269, ev=2, d=1.3), C(209656, 0.9, -8, d=0.4), d=1.4)
one('sfx.p1.door', C(261465, d=0.8), d=0.8)
one('sfx.door.locked', C(370732, d=0.8), d=0.8)
one('sfx.apt.lock.knob', C(364682, d=0.9), d=0.9)
one('sfx.apt.lock.bolt', C(128178, ev=1, d=0.5), d=0.5)
one('sfx.apt.lock.unlock', C(386445, ev=1, d=0.6), C(128178, 0.05, -4, ev=0, d=0.5), d=0.6)
one('sfx.apt.lock.chain', C(431156, d=0.65), d=0.65)
one('sfx.1_3.keys', C(235661, d=0.9), d=0.9)
one('sfx.1_7.undo.bolt', C(125343, d=0.6), d=0.6)
one('sfx.1_7.undo.latch', C(386445, ev=0, d=0.6), C(235661, 0.1, -3, ev=1, d=0.5), d=0.7)
one('sfx.1_7.undo.chain', C(431156, ev=1, d=0.8), d=0.8)
one('sfx.1_3.car_lights', C(86229, d=0.8), d=0.8)
one('sfx.shop.latch', C(125343, ev=1, d=0.2), d=0.2)

one('sfx.p1.creak', C(248258, d=1.0), d=1.0)
one('sfx.apt.floor.creak', C(248258, ev=1, d=0.9), d=0.9)
one('sfx.apt.floor.creak.step', C(159645, ev=0, d=0.6), d=0.6)
one('sfx.1_7.landing', C(248258, ev=0, d=0.9), d=0.9)
one('sfx.1_7.corner', C(159645, ev=0, d=0.9), d=0.9)
one('sfx.p1.barricade', C(248258, ev=1, d=1.0), C(159645, 0.1, -4, ev=2, d=0.9), d=1.1)
one('sfx.p1.scrape', C(188204, d=1.9, r=0.85), C(104008, 0.1, -5, d=1.7, r=0.8), Y('sfx.p1.scrape', g=-14, lp=300), d=2.0)
one('sfx.1_7.chair', C(188204, d=0.95), d=0.95)

# ---- knocks and blows
one('sfx.apt.knock', *[C(412855, t, ev=e, d=0.6) for t, e in ((0, 0), (0.97, 1), (1.97, 3))], *[Y('sfx.1_7.knock.own', t, g=-9, lp=240) for t in (0, 0.97, 1.97)], d=2.7, ceil=-10)
one('sfx.1_7.knock.own', C(399663, ev=0, d=0.6), Y('sfx.1_7.knock.own', g=-9, lp=240), d=0.7)
one('sfx.1_7.knock.back', C(399663, ev=1, d=0.6), Y('sfx.1_7.knock.own', g=-9, lp=240), d=0.7)
one('sfx.1_7.knock.inside', C(413270, ev=0, d=0.6), d=0.7)
one('sfx.1_7.tap', C(412855, ev=2, d=0.5), d=0.6)
one('sfx.p1.blow', C(422639, d=1.0), C(346694, 0, -8, d=0.8), C(189223, 0.05, -17, ev=1, d=1.0), Y('sfx.p1.blow', g=-7, lp=200), d=1.5)
one('sfx.p1.room_blow', C(406632, d=0.9), C(346693, g=-2, d=1.0), C(183450, 0.02, -13), Y('sfx.p1.room_blow', g=-5, lp=200), d=1.4)
one('sfx.p1.door_try', C(370732, 0, -9, d=0.9), C(364682, 0.62, -10, d=0.5), C(422639, 1.15, 0, d=0.9), C(431156, 1.17, -7, d=1.0), C(422639, 2.29, -2, ev=1, d=0.9), C(431156, 2.31, -8, ev=1, d=1.0), Y('sfx.p1.door_try', g=-8, lp=220), d=3.5)
one('sfx.1_7.door.held', C(364682, 0, -9, d=0.9), C(346694, 1.15, 0, d=1.0), C(406632, 1.15, -6), C(346692, 2.29, -2, d=1.0), Y('sfx.p1.door_try', g=-9, lp=220), d=3.5)
one('sfx.p1.chain', C(431156, d=1.0), C(431156, 0.45, -3, ev=1, d=1.1), C(370732, 0.02, -8), d=1.7)
one('sfx.p1.burst', C(422639, g=0, d=0.7), C(183450, 0.0, -1), C(378292, 0.09, -4, d=1.6), C(36828, 0.02, -3), C(104003, 0.3, -11, d=1.6), C(430977, 0, -5, lp=400, d=2.0), d=2.4, lift=1.5)
one('sfx.p1.fall', C(346693, d=1.4), C(346692, 0.62, -9), Y('sfx.p1.fall', g=-8, lp=160), d=1.6)
one('sfx.p1.struggle', C(346694, 0.03, -2), C(104008, 0.35, -9, d=1.0), C(346692, 0.75, -4), C(172624, 1.05, -15, d=0.9), C(346695, 1.45, -3), C(422639, 2.1, -5, d=0.8), C(346693, 2.6, -5), d=3.7)
one('sfx.p1.nails', C(104008, d=1.1, hp=300), C(391752, 0.1, -12, d=0.9, hp=800), d=1.15)
one('sfx.p1.handover', C(422651, d=0.5), d=0.5)

# ---- bodies and voices
one('sfx.p1.scream', C(219856, d=1.2), d=1.5)
one('sfx.p1.mother.scream', C(82418, ev=1, d=2.0), d=2.2)
one('sfx.p1.father.cry', C(178313, d=1.3), d=1.5)
one('sfx.p1.breath', C(425782, cf=0.8), C(235586, g=-3, r=1.12, cf=0.8))
one('sfx.p1.eater_breath', C(275388, r=0.62), C(377337, g=-9, r=0.7, lp=2500))
one('sfx.2_7.breath', C(275388, r=0.72), C(377337, g=-7, r=0.75))
one('sfx.1_7.breath', C(275388, r=0.6, lp=2600, hp=250))
one('amb.2_3.rec.breath', C(234335, r=0.95, hp=250, lp=3200))
one('sfx.2_7.shriek', C(433735, ev=3, d=1.6), C(326743, g=-6, r=1.2, d=1.4), C(392055, g=-13, hp=1500, d=1.2), d=1.8)
one('sfx.chase.caught', C(433735, ev=7, d=1.4), C(326743, g=-5, d=1.5), Y('sfx.suit.burst', g=-5), d=1.8)
one('sfx.stealth.spotted', Y('sfx.suit.burst', g=0), C(392055, g=-9, d=1.2, hp=900), d=1.6)
one('sfx.2_7.click', C(71221, ev=0, d=0.5, r=0.75), C(389178, 0.22, -3, r=0.8), C(71221, 0.42, -2, ev=2, d=0.4, r=0.7), C(389178, 0.63, -5, r=0.65), C(71221, 0.78, -4, ev=4, d=0.3, r=0.7), d=1.15)
one('sfx.2_7.tear', C(148972, 0.02, -2), C(172624, 0.3, -5, d=1.4, r=0.72), C(234235, 0.9, -4, d=1.4), C(328816, 1.2, -3, d=2.2), C(160828, 2.2, -5, d=1.3), d=3.7)
one('sfx.2_6.unfold', C(160828, d=1.4), C(234235, 0.2, -3, d=1.3), C(269117, 0.55, -6, d=1.0), C(148972, 0.95, -5), d=1.9)
one('sfx.2_7.yank', C(346692, 0.2, -1), C(425824, 0.24, -5, d=0.8), C(180005, 0, -5, d=0.7), d=1.2)
one('sfx.2_7.scream', C(400182, d=2.2), C(82418, 0.05, -7, d=2.6), d=2.7)
one('sfx.2_7.hit', C(430977, d=1.9), C(355052, g=-3, d=1.2), C(422639, g=-5, d=0.4), Y('sfx.2_7.hit', g=-6, lp=150), d=2.0)
one('sfx.1_4.giggle', C(367493, d=1.1), d=1.1)
one('sfx.1_4.clap', C(351993, d=0.22), d=0.22)
one('sfx.1_4.patter', C(369638, ev=2, d=0.16, raw=1), d=0.16)

# ---- wet feet
one('sfx.p1.step', C(249911, ev=1, d=0.6, r=0.82, lp=5000), C(148972, 0.05, -8, r=0.8), Y('sfx.p1.step', g=-7, lp=220), d=1.3)
one('sfx.p1.step_room', C(249911, ev=3, d=0.6, r=0.8, lp=6000), C(148972, 0.04, -6, r=0.7), Y('sfx.p1.step', g=-6, lp=220), d=1.3)
one('sfx.1_7.prints', C(249911, ev=4, d=0.6, r=0.9, lp=5000), d=1.0)
one('sfx.p1.stairwell', *[C(249911, t, -abs(i - 2), ev=i, d=0.6, r=0.82, lp=2600) for i, t in enumerate((0.34, 2.19, 4.29, 5.19))], *[Y('sfx.p1.step', t, g=-6, lp=200) for t in (0.34, 2.19, 4.29, 5.19)], C(248258, 3.1, -13, d=1.0), d=6.0)
one('sfx.2_7.step', C(272380, ev=1, d=0.4), C(249911, 0.01, -6, ev=2, d=0.4), C(389178, 0, -9), Y('sfx.2_7.step', g=-6, lp=180), d=0.45)
one('sfx.p2.steps', C(273421, ev=0, d=0.48, r=0.92), d=0.5)
one('sfx.stealth.guard.step', C(235470, ev=2, d=0.4), Y('sfx.scare.step', g=-9, lp=220), d=0.5)
one('sfx.scare.step', C(272380, ev=2, d=0.4), d=0.5)
one('sfx.2_2.slosh', C(425140, d=0.7), d=0.75)

# ---- the chase
one('sfx.2_7.slam', C(177959, d=1.4, g=-2), C(346694, g=-1), C(189223, 0.02, -7, ev=1, d=1.0), Y('sfx.2_7.slam', g=-5, lp=180), d=1.6)
one('sfx.2_7.fence', C(189223, ev=1, d=1.6), C(392055, 0.03, -9, d=1.1), C(177959, 0.1, -9, d=1.2), d=1.8)
one('sfx.2_7.barrier', C(189223, 0.08, 0, ev=2, d=1.4), C(177959, 0.1, -5, d=1.4), C(104003, 0.08, -4, d=1.4), d=1.7)
one('sfx.2_7.scrape.metal', C(319532, d=1.0), C(328525, g=-6, d=0.9), d=1.0)
one('sfx.2_7.scrape.brick', C(104008, d=0.9), C(340608, 0, -5, d=0.8), d=0.9)
one('sfx.2_7.skid', C(267903, d=1.1), C(340608, 0.05, -6, ev=1, d=0.9), C(425824, 0.02, -12, d=1.0), d=1.3)
one('sfx.2_7.rip', C(133440, ev=2, d=0.7), C(172627, 0.05, -3, d=0.6), d=0.75)
one('sfx.2_7.swipe', C(60011, d=0.6, r=0.85), C(326743, 0, -14, d=0.4), d=0.6)
one('sfx.2_7.lamp', C(378289, d=1.4), C(273647, 0, -4, d=1.0), C(341612, 0, -12, d=0.5), d=1.5)
one('sfx.traverse.vault', C(138071, 0, -8, ev=1, d=0.35), C(346692, 0.4, 0), d=1.2)
one('sfx.traverse.scrape', C(189224, ev=2, d=0.45), d=0.5)
one('sfx.scare.slam', C(422639, ev=2, d=0.7), C(349306, 0, -4, ev=0, d=1.0), C(346694, 0, -6), C(378568, 0, -20, d=0.8), Y('sfx.scare.slam', g=-8, lp=200), d=1.5)

# ---- the house, the shop
one('sfx.apt.suit.take', C(379037, d=0.8), C(418199, 0.1, -4, d=0.6), d=0.9)
one('sfx.apt.photo.touch', C(272022, d=0.3), d=0.3)
one('sfx.apt.kettle.on', C(249931, d=0.2), d=0.2)
one('sfx.apt.tea.pour', C(413280, d=3.4), d=3.4)
one('sfx.apt.kettle.boil', C(94210, at=9.5, d=16.5, raw=1, a=0.6), d=16.5)
one('sfx.apt.plug.yank', C(422649, d=0.6), C(341612, 0.03, -14, d=0.25), d=0.6)
one('sfx.fuse.switch', C(249931, ev=1, d=0.25), C(125343, g=-8, d=0.2), d=0.25)
one('sfx.shop.radio_off', C(249931, ev=0, d=0.2), d=0.2)
one('sfx.apt.tv.power', C(433600, d=0.2), d=0.2)
one('sfx.shop.clock', C(370337, ev=0, d=0.28), d=0.28)
one('sfx.shop.clock.tock', C(370337, ev=1, d=0.28), d=0.28)
one('sfx.shop.bell', C(345275, d=1.2), d=1.4)
one('sfx.shop.counter_bell', C(149268, d=2.0), d=2.0)
one('sfx.shop.slide', C(104008, ev=2, d=0.9, lp=6000), d=0.9)
one('sfx.shop.set_down', C(272022, d=0.4), d=0.4)
one('sfx.2_6.pickup', C(422651, d=0.4), d=0.4)
one('sfx.phone.pickup', C(406244, d=0.4), d=0.4)
one('sfx.phone.buzz', C(369839, ev=0, d=1.0), d=1.0)
one('sfx.2_3.pencil', C(387927, d=1.6, raw=1), d=1.6)
one('sfx.2_5.tin', C(394911, d=0.7, hp=500), C(33923, 0.02, -7, d=0.6), d=0.75)
one('sfx.2_6.shutter', C(337225, d=0.4), d=0.4)
one('sfx.2_2.module', C(433600, d=0.45), C(422649, 0.05, -5, d=0.4), d=0.5)
one('sfx.1_4.pot', C(33923, d=0.8), d=0.8)
one('sfx.1_4.plates', C(386748, ev=1, d=0.6), d=0.6)
one('sfx.1_4.squash', C(32912, ev=1, d=0.6), Y('sfx.1_4.squash', g=-10, lp=400), d=0.7)
one('sfx.1_4.fridge', C(344364, d=0.8), d=0.8)
one('sfx.p1.gutter', C(423811, 0, 0, d=0.9, rev=1), d=0.9)
one('sfx.bird.chirp', C(182507, d=1.0), d=1.0)
one('sfx.drip', C(52295, ev=0, d=0.3), d=0.3)
one('sfx.droplet', C(52295, ev=1, d=0.25), d=0.25)
one('sfx.droplet.soft', C(42978, ev=1, d=0.25), d=0.25)

# ---- beds (seamless loops; the same lengths as before)
one('amb.rain.distant', C(134957, lp=1100), C(388492, g=-14, lp=1100))
one('amb.gutter.trickle', C(395245, at=2, d=2.6, raw=1, a=0.3), d=2.6)
one('amb.street.wind', C(182910), C(407012, g=-7))
one('amb.2_6.yard', C(182912, lp=2200), C(362431, g=-8, lp=900))
one('amb.1_4.wind', C(407012), C(182920, g=-9))
one('amb.street.traffic', C(134956, g=-14, lp=500), C(93110, lp=900), C(241701, g=-9, lp=250))
one('amb.apt.city', C(93110, lp=1100), C(241701, g=-10, lp=250))
one('amb.1_4.street', C(93110, at=8, lp=700), C(154835, g=-12, lp=4000))
one('amb.shop.street', C(93110, at=4, lp=1500), C(182910, g=-8))
one('amb.apt.night.sirens', C(93110, lp=1600), Y('sfx.siren.distant', g=-3, lp=1200))
one('amb.p2.birds', C(154835), C(388072, g=-8))
one('amb.apt.dawn.birds', C(388072, r=0.97), C(154835, at=2, g=-5))
one('amb.1_4.kitchen', C(351277))
one('amb.1_4.simmer', C(353111))
one('amb.1_4.clatter', C(316643, cf=0.6))
one('amb.1_4.kids', C(84359, hp=200))
one('amb.1_4.fridge_hum', C(433998))
one('sfx.apt.fridge', C(434344))
one('amb.apt.room', C(433860, lp=700), C(202636, g=-16, lp=900))
one('amb.shop.hum', C(341609, g=-4), C(433998, g=-2, lp=600))
one('sfx.buzz.tube', C(341609))
one('sfx.apt.landing.buzz', C(341609, r=1.03))
one('amb.2_6.charge', C(241701, lp=1200), C(341609, g=-10))
one('sfx.p1.drag', C(188204, r=0.6, lp=1500, cf=0.4), Y('sfx.p1.drag', g=-1))
