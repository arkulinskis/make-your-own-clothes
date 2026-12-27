import json

from anvil import *
from anvil.js import window

from ._anvil_designer import BuyTemplate
from ... import my, state


class Buy(BuyTemplate):
    """#buy, #buy/<pattern>: how much cloth and which small things a garment takes, before anything is saved."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        my.load_measure()
        keys = [p["key"] for p in my.patterns()]
        self.pattern_drop.items = [(p["name"], p["key"]) for p in my.patterns()]
        self.fabric_drop.items = [tuple(x) for x in json.loads(window.MY.fabricOptions())]
        state.set_control_attr(self.pattern_drop, "aria-label", "Garment")
        state.set_control_attr(self.fabric_drop, "aria-label", "Cloth")
        self.opt_panel.add_event_handler("x-opt", self._opt)
        self._later = my.Later(self._plan, 200)
        self._start(args[0] if args and args[0] in keys else keys[0])

    def _start(self, key):
        self.pr = my.to_js(my.fresh(key))
        self.pr.pid = "buy-" + key   # the ticks belong to the garment, not to a new one each visit
        self.pattern_drop.selected_value = key
        self.fabric_drop.selected_value = self.pr.fabric
        self.size_label.text = "Drafted from your measurements." if my.jget(self.pr, "m", None) else "Drafted in size %s." % my.jget(self.pr, "size", "M")
        self._show()

    def _show(self):
        self.opt_panel.items = json.loads(window.MY.optRowsJson(self.pr))
        self._plan()

    def _plan(self):
        self.buying.load(self.pr)

    @handle("buying", "plan")
    def buying_plan(self, svg, **event_args):
        self.lay.html = svg

    def _opt(self, key, value, quiet=False, row=None, **event_args):
        opts = my.to_py(my.jget(self.pr, "opts", None)) or {}
        opts[key] = float(value) if row is not None else value
        self.pr.opts = my.to_js(opts)
        if row is not None:
            shown = [r for r in json.loads(window.MY.optRowsJson(self.pr)) if r["key"] == key]
            row.show_value(shown[0]["shown"] if shown else "")
            self._later()
        if not quiet:
            self._show()

    @handle("pattern_drop", "change")
    def pattern_drop_change(self, **event_args):
        self._start(self.pattern_drop.selected_value)

    @handle("fabric_drop", "change")
    def fabric_drop_change(self, **event_args):
        self.pr.fabric = self.fabric_drop.selected_value
        self.pr.cloth = window.MY.fabric(self.pr.fabric).look
        self._plan()

    @handle("begin_button", "click")
    def begin_button_click(self, **event_args):
        d = my.to_py(self.pr)
        my.begin(d["pattern"], {"opts": d.get("opts") or {}, "fabric": d["fabric"], "cloth": d.get("cloth")})
