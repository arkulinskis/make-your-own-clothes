import json

from anvil import *
import anvil.js
from anvil.js import window

from ._anvil_designer import BuyingTemplate
from ... import my, state

WIDTHS = ["90", "112", "140", "150"]


class Buying(BuyingTemplate):
    """What to buy for one garment: cloth from the real layout, lining, interfacing, thread and the small things."""

    def __init__(self, **properties):
        self.pr, self.plan_json = None, "{}"
        self.have: list = []
        super().__init__(**properties)
        self.width_chips.add_event_handler("x-chip", self._chip)
        self.mode_chips.add_event_handler("x-chip", self._chip)
        self.list_panel.add_event_handler("x-have", self._have)

    def _opts(self):
        o = state.store_get("layOpts", {}) or {}
        return dict({"width": 150, "mode": "auto", "oneway": None, "repeat": 0, "shrink": None}, **o)

    def load(self, pr_js):
        self.pr = pr_js
        self.have = (state.store_get("bought", {}) or {}).get(str(my.jget(pr_js, "pid", "") or my.jget(pr_js, "pattern", "")), [])
        # the wash and the direction belong to a cloth: another cloth starts from its own figures
        o = self._opts()
        if o.get("cloth") != str(pr_js.fabric):
            o.update(cloth=str(pr_js.fabric), oneway=None, shrink=None)
            state.store_set("layOpts", o)
        self._work()

    def _work(self):
        o = self._opts()
        self.plan_json = str(window.MY.buyPlan(self.pr, my.to_js(o)))
        p = json.loads(self.plan_json)
        self.visible = p["ok"]
        if not p["ok"]:
            return
        self.big.text, self.other.text = p["big"], p["both"]
        self.how.text, self.over.text = p["how"], p["over"]
        self.over.visible = bool(p["over"])
        self.how.visible = bool(p["how"])
        w = str(int(p["width"]))
        self.width_chips.items = [{"key": x, "label": x, "on": x == w, "group": "width"} for x in (WIDTHS if w in WIDTHS else WIDTHS + [w])]
        self.mode_chips.items = [{"key": k, "label": label, "on": o["mode"] == k, "group": "mode"} for k, label in (("auto", "Best"), ("folded", "Folded"), ("open", "Single layer"))]
        self.oneway.checked = p["oneway"]
        for box, value in ((self.own_width, "" if w in WIDTHS else w), (self.repeat, p["repeat"] or ""), (self.shrink, p["shrink"])):
            setattr(anvil.js.get_dom_node(box), "value", str(value))
        self.list_panel.items = [dict(r, have=r["key"] in self.have) for r in p["rows"]]
        self.raise_event("plan", svg=p["svg"])

    def _set(self, **values):
        o = self._opts()
        o.update(values)
        state.store_set("layOpts", o)
        self._work()

    def _chip(self, key, group=None, **event_args):
        self._set(**({"width": int(key)} if group == "width" else {"mode": key}))

    @handle("oneway", "change")
    def oneway_change(self, **event_args):
        self._set(oneway=bool(self.oneway.checked))

    def num_change(self, event):
        def num(box):
            try:
                return float(getattr(anvil.js.get_dom_node(box), "value").replace(",", "."))
            except ValueError:
                return None
        w = num(self.own_width)
        values = {"repeat": num(self.repeat) or 0, "shrink": num(self.shrink)}
        if w:
            values["width"] = min(320, max(50, int(w)))
        self._set(**values)

    def _have(self, key, have, **event_args):
        self.have = [k for k in self.have if k != key] + ([key] if have else [])
        kept = state.store_get("bought", {}) or {}
        kept.update({str(my.jget(self.pr, "pid", "") or my.jget(self.pr, "pattern", "")): self.have})
        state.store_set("bought", kept)

    @handle("copy_button", "click")
    def copy_button_click(self, **event_args):
        state.copy_text(str(window.MY.buyText(self.plan_json, my.to_js(self.have))), "The list is copied.")

    @handle("print_button", "click")
    def print_button_click(self, **event_args):
        window.MY.buyPrint(self.plan_json, my.to_js(self.have), "Your measurements" if my.jget(self.pr, "m", None) else "Size %s" % my.jget(self.pr, "size", "M"))
