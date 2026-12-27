import json

from anvil import *
from anvil.js import window

from ._anvil_designer import MeasureTemplate
from ... import lifetime, my, state

SIZES = ["XS", "S", "M", "L", "XL", "XXL"]


class Measure(MeasureTemplate):
    """#measure: the dossier. 13 measurements (help + the highlighted figure), size presets, straight / curved
    figures, cm or inches, a drawing for every measurement, a second look at numbers that can't both be true, and a 3D mannequin built from the numbers (it follows as you type).
    "Measure with me" (Dialogs/MeasureSession) walks through them one at a time, two readings each, averaged."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.d = my.load_measure()
        self.focus = "chest"
        self._defs = json.loads(window.MY.measureFields())
        self._later = my.Later(self._refresh_3d, 400)
        self._people: list = []
        self._adding = False
        for p in (self.figure_panel, self.size_panel, self.unit_panel, self.who_panel):
            p.add_event_handler("x-chip", self._chip)
        self.fields.add_event_handler("x-measure", self._typed)
        self.fields.add_event_handler("x-focus", self._focused)
        self.doubts.add_event_handler("x-again", self._again)
        self.doubts.add_event_handler("x-sure", self._sure)
        self.guest_note.visible = not state.me()
        self.who_part.visible = bool(state.me())
        self._who()
        self.draw()
        self.fit.load_body(self.d["m"], self.d["figure"])
        self.fit.frame(100, 340)
        self.fit.toggle("spin", True)

    # ------------------------------------------------------------------ the people I sew for
    def _who(self):
        """The row of names. The chosen person's measurements are the dossier every pattern drafts from."""
        if not state.me():
            return
        self._people = my.people()
        now = self.d.get("who")
        self.who_panel.items = [{"key": "", "label": "Me", "on": not now, "group": "who"}] + \
            [{"key": p["id"], "label": p["name"], "on": p["id"] == now, "group": "who"} for p in self._people] + \
            [{"key": "+", "label": "Someone else", "on": self._adding, "group": "who"}]
        self.add_part.visible = self._adding
        self.person_note.visible = bool(now)
        if now:
            self.person_text.text = "New patterns are drafted for %s until you choose Me again. Ask before you keep someone's measurements; only you can see them." % self.d["name"]
            self.remove_button.text = "Remove %s" % self.d["name"]

    def _switch(self, who):
        self._adding = False
        p = next((x for x in self._people if x["id"] == who), None)
        if p:
            self.d = dict(p["dossier"], who=p["id"], name=p["name"])
            my.set_measure(self.d)
        else:
            my.set_measure({k: v for k, v in self.d.items() if k not in ("who", "name")})
            self.d = my.load_measure()
        self._who()
        self.draw()
        self._refresh_3d()

    @handle("person_box", "pressed_enter")
    def person_box_pressed_enter(self, **event_args):
        self.add_button_click()

    @handle("add_button", "click")
    def add_button_click(self, **event_args):
        name = (self.person_box.text or "").strip()
        if not name:
            state.toast("Type a name first.", "error")
            return
        if self._people and not lifetime.gate("More people to sew for"):
            return
        start = {"figure": self.d["figure"], "size": "M", "m": my.to_py(window.MY.sizeMeasures(self.d["figure"], "M"))}
        r = state.call("save_person", None, name, start)
        if r:
            self.person_box.text = ""
            self._people = my.people()
            self._switch(r["person"]["id"])
            state.toast("Now type in %s's measurements and save." % r["person"]["name"], "ok")

    @handle("remove_button", "click")
    def remove_button_click(self, **event_args):
        if confirm("Their measurements are deleted. Garments you already drafted for them stay as they are.", title="Remove %s?" % self.d["name"],
                   buttons=[("Cancel", False), ("Remove", True)], role="app-dialog"):
            if state.call("delete_person", self.d["who"]):
                self._people = []
                self._switch("")

    def _u(self, cm):
        return round(cm / 2.54, 2) if my.units() == "in" else round(cm, 1)

    def draw(self):
        u = my.units()
        self.figure_panel.items = [{"key": "straight", "label": "Straight figure", "on": self.d["figure"] == "straight", "group": "figure"},
                                   {"key": "curvy", "label": "Curved figure", "on": self.d["figure"] == "curvy", "group": "figure"}]
        self.size_panel.items = [{"key": s, "label": s, "on": self.d["size"] == s, "group": "size"} for s in SIZES] + \
            [{"key": "custom", "label": "Mine", "on": self.d["size"] == "custom", "group": "size"}]
        self.unit_panel.items = [{"key": "cm", "label": "cm", "on": u == "cm", "group": "units"}, {"key": "in", "label": "inches", "on": u == "in", "group": "units"}]
        twice = my.to_py(state.store_get("twice", {}) or {})
        self.fields.items = [{"key": f["key"], "label": f["label"], "help": f["help"], "value": self._u(self.d["m"][f["key"]]),
                              "unit": u, "step": "0.25" if u == "in" else "0.5", "on": f["key"] == self.focus,
                              "twice": twice.get(f["key"]) == self.d["m"][f["key"]]} for f in self._defs]
        self._checks()
        self._show_focus()

    def _checks(self):
        """The numbers that can't both be true (my-check.js), minus the ones this person has said are right."""
        open_ = json.loads(window.JSON.stringify(window.MY.openDoubts(my.to_js(self.d["m"]), my.to_js(state.store_get("sure", []) or []))))
        self.doubts.items = open_
        n = len(open_)
        self.stamp.text = ("%s to check" % state.plural(n, "pair")) if n else "Cleared for cutting"
        self.stamp.role = ["my-stamp"] if n else ["my-stamp", "good"]
        twice = my.to_py(state.store_get("twice", {}) or {})
        for c in self.fields.get_components():
            key = getattr(c, "item")["key"]
            v = self.d["m"].get(key)
            getattr(c, "set_state")(v is not None and twice.get(key) == v, "" if v is None else str(window.MY.measureUnit(key, self._u(v), my.units())))

    def _again(self, keys, **event_args):
        self._session(list(keys))

    def _sure(self, key, **event_args):
        state.store_set("sure", (list(my.to_py(state.store_get("sure", []) or [])) + [key])[-40:])
        self._checks()

    def _show_focus(self):
        f = [x for x in self._defs if x["key"] == self.focus][0]
        self.f_title.text, self.f_text.text, self.f_other.text = f["label"], f["help"], f["other"]
        self.diagram.focus(self.focus)

    def _chip(self, key, group=None, **event_args):
        if group == "who":
            if key == "+":
                self._adding = not self._adding
                self._who()
            elif key != (self.d.get("who") or ""):
                self._switch(key)
            return
        if group == "units":
            window.MY.setUnits(key)
        elif group == "figure":
            self.d["figure"] = key
            if self.d["size"] != "custom":
                self.d["m"] = my.to_py(window.MY.sizeMeasures(key, self.d["size"]))
        elif group == "size":
            self.d["size"] = key
            if key != "custom":
                self.d["m"] = my.to_py(window.MY.sizeMeasures(self.d["figure"], key))
        my.set_measure(self.d)
        self.draw()
        self._refresh_3d()

    def _typed(self, key, value, **event_args):
        try:
            v = float(str(value).replace(",", "."))
        except ValueError:
            return
        self.d["m"][key] = round(v * 2.54 if my.units() == "in" else v, 1)
        if self.d["size"] != "custom":
            self.d["size"] = "custom"
            self.size_panel.items = [dict(i, on=i["key"] == "custom") for i in self.size_panel.items]
        my.set_measure(self.d)
        self._checks()
        self._later()  # the mannequin follows once typing pauses

    def _focused(self, key, **event_args):
        self.focus = key
        for c in self.fields.get_components():
            getattr(c, "set_on")(getattr(c, "item")["key"] == key)
        self._show_focus()

    def _refresh_3d(self):
        self._later.cancel()
        self.fit.load_body(self.d["m"], self.d["figure"])
        self.fit.frame(100, 340)

    @handle("session_button", "click")
    def session_button_click(self, **event_args):
        self._session(None)

    def _session(self, only):
        """Two readings of every measurement, or only of the ones that don't agree."""
        from ...Dialogs.MeasureSession import MeasureSession
        got = alert(MeasureSession(current=dict(self.d["m"]), only=only), buttons=[], large=True, role="app-dialog")
        if not got:
            return
        twice = my.to_py(state.store_get("twice", {}) or {})
        for k, v in got.items():
            self.d["m"][k] = twice[k] = round(float(v), 1)
        state.store_set("twice", twice)
        self.d["size"] = "custom"
        my.set_measure(self.d)
        self.draw()
        self._refresh_3d()
        state.toast("%s in your dossier. Save it to draft every pattern to you." % state.plural(len(got), "measurement"), "ok")

    @handle("save_button", "click")
    def save_button_click(self, **event_args):
        for f in self._defs:
            v = self.d["m"].get(f["key"])
            if v is None or not (f["min"] * 0.8 <= v <= f["max"] * 1.2):
                state.toast("%s looks out of range. Please check it." % f["label"], "error")
                return
        self.save_button.enabled = False
        try:
            if my.save_measure(self.d):
                self._who()
                state.toast("Dossier saved. The patterns now draft to %s." % (self.d.get("name") or "you"), "ok")
        finally:
            self.save_button.enabled = True
