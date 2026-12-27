import json

from anvil import *
from anvil.js import window

from ._anvil_designer import ProofsTemplate
from ... import my, router, state


class Proofs(ProofsTemplate):
    """#proofs, #proofs/<pattern>: photos of real garments on the people who made them, each one looked at by an admin.
    Starts empty and says so; the test garments show computed numbers and are labelled that way."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.names = {p["key"]: p["name"] for p in my.patterns()}
        self.pattern = args[0] if args and args[0] in self.names else ""
        self.pattern_panel.add_event_handler("x-chip", self._pick)
        self.mine_panel.add_event_handler("x-changed", self._load)
        self.panel.add_event_handler("x-changed", self._load)
        self.tests.items = json.loads(window.MY.testGarmentsJson(my.to_js(my.load_measure())))
        self._load()

    def _load(self, **event_args):
        d = state.call("list_proofs", None) or {}
        live, mine = d.get("proofs") or [], d.get("mine") or []
        self.live = [dict(p, _name=self.names.get(p["pattern"], "Garment")) for p in live]
        self.mine_panel.items = [dict(p, _name=self.names.get(p["pattern"], "Garment"), _own=True) for p in mine]
        self.mine_part.visible = bool(mine)
        self._draw()

    def _draw(self):
        used = [k for k in self.names if any(p["pattern"] == k for p in self.live)]
        self.pattern_panel.visible = len(used) > 1 or bool(self.pattern)
        self.pattern_panel.items = [{"key": "", "label": "All", "on": not self.pattern, "group": "p"}] + \
            [{"key": k, "label": self.names[k], "on": k == self.pattern, "group": "p"} for k in self.names if k in used or k == self.pattern]
        rows = [p for p in self.live if not self.pattern or p["pattern"] == self.pattern]
        self.panel.items = rows
        self.empty.visible = not rows
        self.empty_title.text = "No photos of the %s yet" % self.names[self.pattern].lower() if self.pattern else "No photos yet"

    def _pick(self, key, group=None, **event_args):
        self.pattern = key
        router.replace("proofs", key)
        self._draw()

    @handle("add_button", "click")
    def add_button_click(self, **event_args):
        if not state.me():
            router.remember_after("#proofs")
            state.toast("Open an account first, so you can take the photo back whenever you like.")
            router.go("auth", "signup")
            return
        mine = [p for p in my.list_projects() if p.get("pattern") != "custom"]
        if not mine:
            state.toast("Draft a garment and sew it first. Then show it here.")
            router.go("patterns")
            return
        from ...Dialogs.AddProof import AddProof
        if alert(AddProof(projects=mine), buttons=[], large=True, role="app-dialog"):
            state.toast("Sent. The shop looks at it before anybody else can see it.", "ok")
            self._load()
