"""
castkit (deprecated): the P.1/P.2 cast's kit was folded into peoplekit, the one people
kit (art/README.md "People kit"). Nothing in the repository imports this module; it stays
so a script written against the old names still runs: everything below is peoplekit's.

    import peoplekit as pk      # new code

Old name -> peoplekit: HeadSpec(...) -> Head.scaled(...) (feature keys lip_up / lip_lo ->
upperlip / lowerlip); build_head(b, spec, hair) -> build_head(b, H) + hair_style(b, H,
hair) (built in the world, no canonical-space mapping); torso / arm / hand / leg / shoe
(b, B, ...) -> body_torso / body_arm / body_hand / body_leg / body_shoe (b, B, J, ...)
with J = B.joints(H); crt_box -> crt (returns a CRT: .front); paint_head_hi(Q, spec,
look) -> paint_face(Q, H, pal) (pal = soft_shading(...) + palette keys); build_mesh /
rig_and_export -> finish(..., takes=[Take(...)]) + previews + save_blend; R_SHOE ->
R_BOOT, R_HAIRSHELL_CAP -> R_HAIRCAP, R_STRAP (the cast's belts) -> R_BELT. The take
helpers (key_take, blink_fn, lids, standing_idle, export_fbx_takes, fbx_take_names,
assert_takes) keep their names and signatures.
"""

from peoplekit import *  # noqa: F401,F403
from peoplekit import (Head, R_BELT, R_BOOT, R_BOOT_CAP, R_HAIRCAP, key_take, blink_fn, lids, standing_idle,  # noqa: F401
                       export_fbx_takes, fbx_take_names, assert_takes)

R_SHOE = R_BOOT
R_SHOE_CAP = R_BOOT_CAP
R_HAIRSHELL_CAP = R_HAIRCAP
R_STRAP = R_BELT


def HeadSpec(**kw):
    """The old head spec: a Head.scaled with the old feature names."""
    feat = dict(kw.pop('feat', None) or {})
    for old, new in (('lip_up', 'upperlip'), ('lip_lo', 'lowerlip')):
        if old in feat:
            feat[new] = feat.pop(old)
    return Head.scaled(feat=feat, **kw)
