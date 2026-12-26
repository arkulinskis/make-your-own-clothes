from anvil import *
import anvil.js

from ._anvil_designer import RouteStopTemplate
from ... import my, router, state


class RouteStop(RouteStopTemplate):
    """One garment on the beginner's route. item = {n, key, short, time, skill, state: done|open|next|later, pid}."""

    def __init__(self, **properties):
        super().__init__(**properties)
        i = self.item
        anvil.js.get_dom_node(self.num).textContent = "✓" if i["state"] == "done" else str(i["n"])
        self.stop.classes["done"] = i["state"] == "done"
        self.stop.classes["next"] = i["state"] in ("next", "open")
        self.art.html = my.pattern_art(i["key"])
        self.name.text = i["short"]
        self.skill.text = i["skill"]
        self.state_label.text = {"done": "Finished", "open": "On your table"}.get(i["state"], i["time"])
        self.go.text = "Carry on" if i["state"] == "open" else "Sew another" if i["state"] == "done" else "Begin"
        self.go.role = ["btn", "btn-sm", "btn-primary"] if i["state"] in ("next", "open") else ["btn", "btn-sm"]
        state.set_control_attr(self.go, "aria-label", "%s: %s" % (self.go.text, i["short"]))

    @handle("go", "click")
    def go_click(self, **event_args):
        if self.item["state"] == "open":
            router.go("studio", self.item["pid"])
        else:
            my.begin(self.item["key"])
