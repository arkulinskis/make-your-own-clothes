from anvil import *
import anvil.js

from ._anvil_designer import BuyRowTemplate


class BuyRow(BuyRowTemplate):
    """One thing to buy. item = {key, name, qty, why, have}. Ticking it raises "x-have" (key, have)."""

    def __init__(self, **properties):
        super().__init__(**properties)
        it = self.item
        self.name_label.text, self.qty.text, self.why.text = it["name"], it["qty"], it["why"]
        self.why.visible = bool(it["why"])
        setattr(anvil.js.get_dom_node(self.tick), "checked", bool(it.get("have")))

    def tick_change(self, event):
        if self.parent is not None:
            self.parent.raise_event("x-have", key=self.item["key"], have=bool(getattr(anvil.js.get_dom_node(self.tick), "checked")))
