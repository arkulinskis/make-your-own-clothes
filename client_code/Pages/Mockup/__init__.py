import json

from anvil import *
import anvil.js
from anvil.js import window

from ._anvil_designer import MockupTemplate
from ... import my, router, state


class Mockup(MockupTemplate):
    """#mockup/<pid>, #mockup/<pid>/<sleeve|collar|crotch>: the hard part of a garment in paper (theme/assets/my-mock.js),
    what to look at, and the answers written into the garment's fit changes."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.none_part.visible, self.main_part.visible = True, False
        pid = args[0] if args else None
        r = my.load_project(pid) if pid else None
        if not r or r.get("ok") is False or not r.get("project"):
            self.none_label.text = ((r or {}).get("error") or "That garment isn't here.") if pid else "A paper mock-up belongs to a garment: open one in the Studio and come back from Fit changes."
            return
        if r.get("mine") is False:
            self.none_label.text = "This is someone else's garment. Make a copy in the Studio, at your own size, and try that one in paper."
            return
        self.p = r["project"]
        self.parts = json.loads(window.MY.mockParts(my.to_js(self.p)))
        if not self.parts:
            self.none_label.text = "This garment has no part that is worth trying in paper: its seams are straight enough to pin on the cloth."
            return
        self.none_part.visible, self.main_part.visible = False, True
        keys = [x["key"] for x in self.parts]
        self.part = args[1] if len(args) > 1 and args[1] in keys else keys[0]
        anvil.js.get_dom_node(self.code).textContent = self.p.get("code") or "your garment"
        state.set_attr(self.back_link, "href", router.href("studio", pid))
        self.part_panel.add_event_handler("x-chip", self._chip)
        self.paper_panel.add_event_handler("x-chip", self._chip)
        self.asks.add_event_handler("x-mock", self._answered)
        self._show()

    def _paper(self):
        return (state.store_get("layOpts", {}) or {}).get("paper") or ("letter" if my.units() == "in" else "a4")

    def _show(self):
        v = json.loads(window.MY.mockView(my.to_js(self.p), self.part, self._paper()))
        self.part_panel.items = [{"key": x["key"], "label": x["title"], "on": x["key"] == self.part, "group": "part"} for x in self.parts]
        self.part_panel.visible = len(self.parts) > 1
        self.art.html = v["svg"]
        self.steps.items = v["steps"]
        self.asks.items = v["asks"]
        self._pages(v)
        when = (self.p.get("mock") or {}).get(self.part)
        self.done_label.text = "You tried this one on %s." % state.short_date(when) if when else ""
        self._answered()

    def _pages(self, v):
        self.print_button.text = "Print %s" % state.plural(int(v["pages"]), "page")
        self.pages.text = "%s The whole pattern is %d pages. Print at 100%% and check the square on the first page." % (v["why"], int(v["whole"]))
        self.paper_panel.items = [{"key": k, "label": label, "on": self._paper() == k, "group": "paper"} for k, label in (("a4", "A4"), ("letter", "US Letter"))]

    def _chip(self, key, group=None, **event_args):
        if group == "paper":
            o = state.store_get("layOpts", {}) or {}
            o["paper"] = key
            state.store_set("layOpts", o)
            self._pages(json.loads(window.MY.mockView(my.to_js(self.p), self.part, key)))
        else:
            self.part = key
            self._show()

    def _results(self):
        return [getattr(c, "result") for c in self.asks.get_components()]

    def _answered(self, **event_args):
        res = self._results()
        n = len([x for x in res if x])
        self.save_button.enabled = any(x is not None for x in res)
        self.save_button.text = "Redraft with %s" % state.plural(n, "change") if n else "It fits: note that I tried it"

    @handle("print_button", "click")
    def print_button_click(self, **event_args):
        window.MY.mockPrint(my.to_js(self.p), self.part, self._paper())

    @handle("save_button", "click")
    def save_button_click(self, **event_args):
        found = []
        for text in [x for x in self._results() if x]:
            found += [dict(f, on=True) for f in (my.to_py(window.MY.parseFit(text)) or []) if f.get("ok")]
        p = dict(self.p, fit=(self.p.get("fit") or []) + found, mock=dict(self.p.get("mock") or {}, **{self.part: my.now_iso()}))
        r = my.save_project(p)
        if not r or r.get("ok") is False:
            return
        self.p = p
        if found:
            state.toast("Redrafted with %s. They are listed under Fit changes, where you can switch each one off." % state.plural(len(found), "change"), "ok")
        else:
            state.toast("Noted. The pattern stays as it is.", "ok")
        self._show()
