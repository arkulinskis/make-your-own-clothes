import json

from anvil import *
import anvil.js
from anvil.js import window

from ._anvil_designer import TightHereTemplate
from ... import my, state

KINDS = [("top", "A shirt"), ("trousers", "Trousers"), ("dress", "A dress")]
FIRST = {"top": "waist", "trousers": "waist", "dress": "hip"}


class TightHere(TightHereTemplate):
    """"Too tight here?" on the landing: one place, one amount, and the real chalk marks for it."""

    def __init__(self, **properties):
        self.kind, self.area = "top", "waist"
        super().__init__(**properties)
        self.names = my.to_py(window.MY.ALTER_AREAS)
        self.rules = my.to_py(window.MY.ALTER)
        state.live(self.say)
        self.kind_panel.add_event_handler("x-chip", self._chip)
        self.area_panel.add_event_handler("x-chip", self._chip)
        self._draw()

    def _chip(self, key, group=None, **event_args):
        if group == "kind":
            self.kind, self.area = key, FIRST[key]
        else:
            self.area = key
        self._draw()

    def amount_input(self, event):
        self._answer()

    def _draw(self):
        self.kind_panel.items = [{"key": k, "label": label, "on": k == self.kind, "group": "kind"} for k, label in KINDS]
        self.area_panel.items = [{"key": k, "label": self.names[k][0], "on": k == self.area, "group": "area"} for k in self.rules[self.kind]["areas"]]
        state.set_attr(self.go_link, "href", "#alter/" + self.kind)
        self._answer()

    def _answer(self):
        cm = float(getattr(anvil.js.get_dom_node(self.amount), "value"))
        self.amount_text.text = "Too tight by %s, all the way round" % my.length(cm)
        sa = {"side": 1.5, "back": 1.5, "sleeve": 1.5, "inseam": 1.5, "hem": 3}
        v = json.loads(window.MY.alterView(my.to_js({"kind": self.kind, "change": {self.area: cm}, "sa": sa, "cb": False, "sleeves": True, "lined": False,
                                                     "pockets": False, "len": {}, "feel": [], "hemSa": 3, "flat": {}})))
        self.art.html = v["art"]
        first = ("%s: %s " % (v["seams"][0]["name"], v["seams"][0]["facts"].split(". ")[0].lower() + ".")) if v["enough"] and v["seams"] else ""
        self.say.text = first + v["say"]
