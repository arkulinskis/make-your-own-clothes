from anvil import *
import anvil.js
from anvil.js import window

from ._anvil_designer import LikeRowTemplate
from ... import my, state


class LikeRow(LikeRowTemplate):
    """One flat measurement. item = {key, letter, label, how, value, want (cm or None), mine}. Raises x-like(key, cm) and
    x-focus(key) on the RepeatingPanel; x-result(rows) fills in the comparison without touching the box."""

    def __init__(self, **properties):
        super().__init__(**properties)
        self.add_event_handler("x-result", self.show_result)
        i = self.item
        anvil.js.get_dom_node(self.letter).textContent = i["letter"]
        self.label.text, self.how.text = i["label"], i["how"]
        unit = my.units()
        if i.get("want"):
            self.box.text = "%g" % round(i["want"] / (2.54 if unit == "in" else 1), 2)
        self.box.placeholder = unit
        self.box.enabled = i.get("mine", True)
        state.set_control_attr(self.box, "inputmode", "decimal")
        state.set_control_attr(self.box, "aria-label", "%s of your favourite, in %s" % (i["label"], "inches" if unit == "in" else "centimetres"))

    @handle("box", "change")
    def box_change(self, **event_args):
        text = (self.box.text or "").strip()
        got = window.MY.fitAmount(text if any(c.isalpha() or c in "\"”″" for c in text) else text + " " + my.units()) if text else None
        cm = float(got.cm) if got else 0
        self.parent.raise_event("x-like", key=self.item["key"], cm=cm if 2 <= cm <= 250 else None)

    @handle("box", "focus")
    def box_focus(self, **event_args):
        self.parent.raise_event("x-focus", key=self.item["key"])

    def show_result(self, rows, **event_args):
        r = rows.get(self.item["key"]) or {}
        self.now.text = my.length(r["value"]) if r.get("value") is not None else "none"
        self.result.visible = bool(r.get("want"))
        if not r.get("want") or r.get("diff") is None:
            return
        d, left = r["diff"], r.get("left")
        if abs(d) < 0.5:
            self.result.text = "The same, near enough."
            return
        long = r["key"] in ("length", "sleeve", "inside", "rise")
        text = "The pattern is %s %s." % (my.length(abs(d)), ("longer" if d > 0 else "shorter") if long else ("wider" if d > 0 else "narrower"))
        if r.get("fixed"):
            text += " On this pattern this line follows the chest and hip, so it can't be changed by itself."
        elif left is None:
            text += " With the shorter length the hem ends above this line."
        elif abs(left) >= 0.5:
            text += " The closest this pattern gets is %s." % my.length(r["after"])
        elif abs(d - left) >= 0.2:
            text += " It can be redrafted to %s." % my.length(r["after"])
        self.result.text = text
