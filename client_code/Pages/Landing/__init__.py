from anvil import *
import anvil.js
from anvil.js import window

from ._anvil_designer import LandingTemplate
from ... import my, state


class Landing(LandingTemplate):
    """#landing: the pattern envelope (also "About the shop" for members). The hero shows an example shirt going from
    flat pieces to finished garment (Components/Assembly); then how it works, Match a favourite with a real drawing,
    the patterns drafted live at this browser's measurements, the FAQ and the Watch section."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        me = state.me()
        self.cta_guest.visible = not me
        self.cta_member.visible = bool(me)
        state.set_attr(self.door, "href", "#wardrobe" if me else "#patterns")
        state.set_attr(self.door, "aria-label", "Your wardrobe" if me else "Step inside")
        self.door_label.text = ("Your wardrobe" if me else "Step inside") + " →"
        example = my.fresh("shirt")
        example.update(figure="straight", size="M", m=None)
        shirt = my.to_js(example)
        self.assembly.load_project(shirt, loop=True)
        size = {r["key"]: r["value"] for r in my.to_py(window.MY.finished(shirt))}
        self.like_art.html = window.MY.likeSvg(shirt, my.to_js({k: v + {"chest": 5, "waist": 6, "hip": 5, "length": 5, "sleeve": -3}.get(k, 0) for k, v in size.items()}))
        d = my.measure()
        self.drafted_label.text = "These are the real pieces, drafted live for %s." % (
            "your measurements" if d.get("size") == "custom" else "size " + str(d.get("size")))
        self.pattern_panel.items = my.patterns()
