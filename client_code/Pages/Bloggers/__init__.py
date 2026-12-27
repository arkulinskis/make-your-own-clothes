import json

from anvil import *
import anvil.server
from anvil.js import window

from ._anvil_designer import BloggersTemplate
from ... import my, router, state

RULES = [["A person at the shop says yes or no", "Then your code appears here. No emails are sent."],
         ["Your measurements stay private", "Readers see the design in a standard size, never your numbers."],
         ["One free copy-shop file for each reader", "Up to 500 readers for one code. Printing at home is free for everybody, with or without it."],
         ["An honest count", "You see how many accounts used your code. Not who, and not how many only looked."],
         ["End it whenever you like", "Readers who already used it keep their file."],
         ["Tell your readers it was free", "Many countries ask you to say so when you were given something. One sentence near the top is enough."]]


class Bloggers(BloggersTemplate):
    """#bloggers: ask for a free pattern and a code for readers; the member's codes with their counts (Kits.py)."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.rules.items = RULES
        self.msg.visible = False
        me = bool(state.me())
        self.form_part.visible, self.guest_part.visible = me, not me
        self.mine_part.visible = False
        self.pattern_drop.items = [(p["name"], p["key"]) for p in my.patterns()]
        self.opt_panel.add_event_handler("x-opt", self._opt)
        self.panel.add_event_handler("x-changed", self._load)
        self._start()
        if me:
            self._load()

    def _load(self, **event_args):
        kits = (state.call("my_kits") or {}).get("kits") or []
        self.panel.items = kits
        self.mine_part.visible = bool(kits)

    @handle("pattern_drop", "change")
    def _start(self, **event_args):
        self.pr = my.to_js(my.fresh(self.pattern_drop.selected_value or "tee"))
        self._show()

    def _show(self):
        self.opt_panel.items = json.loads(window.MY.optRowsJson(self.pr))

    def _opt(self, key, value, quiet=False, row=None, **event_args):
        opts = my.to_py(my.jget(self.pr, "opts", None)) or {}
        opts[key] = float(value) if row is not None else value
        self.pr.opts = my.to_js(opts)
        if row is not None:
            shown = [r for r in json.loads(window.MY.optRowsJson(self.pr)) if r["key"] == key]
            row.show_value(shown[0]["shown"] if shown else "")
        if not quiet:
            self._show()

    @handle("signup_button", "click")
    def signup_button_click(self, **event_args):
        router.remember_after("#bloggers")
        router.go("auth", "signup")

    @handle("ask_button", "click")
    def ask_button_click(self, **event_args):
        r = anvil.server.call("kit_apply", self.blog_box.text or "", (self.url_box.text or "").strip(), self.about_box.text or "",
                              self.pattern_drop.selected_value, my.to_py(my.jget(self.pr, "opts", None)) or {})
        self.msg.visible = r.get("ok") is False
        if r.get("ok") is False:
            self.msg.text = r["error"]
            return
        self.blog_box.text = self.url_box.text = self.about_box.text = ""
        state.toast("Asked. The answer appears on this page.", "ok")
        self._load()
        window.scrollTo(0, 0)
