from anvil import *
from anvil.js import window

from ._anvil_designer import SizesTemplate
from ... import my, router, state


class Sizes(SizesTemplate):
    """#sizes: measurements by date (the member's, or one of the people they sew for) and every garment drafted for that
    person, which can be copied at today's numbers. The old garment is never changed (MY.remake in my-proof.js)."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.everyone = my.people()
        self.who = None
        self.guest_note.visible = not state.me()
        self.who_panel.add_event_handler("x-chip", self._person)
        self.dates.add_event_handler("x-forget", self._forget)
        self.garments.add_event_handler("x-remake", self._remake)
        mine = my.own_measure()
        self.mine = mine
        self.projects = [p for p in my.list_projects() if p.get("pattern") != "custom"]
        self._show()

    def _person(self, key, group=None, **event_args):
        self.who = key or None
        self._show()

    def _show(self):
        person = next((p for p in self.everyone if p["id"] == self.who), None)
        self.now = dict(person["dossier"], who=person["id"], name=person["name"]) if person else self.mine
        self.who_part.visible = bool(self.everyone)
        self.who_panel.items = [{"key": "", "label": "Me", "on": person is None, "group": "who"}] + \
            [{"key": p["id"], "label": p["name"], "on": p["id"] == self.who, "group": "who"} for p in self.everyone]
        rows = my.measure_log(self.who)
        self.dates.items = [dict(r, first=i == len(rows) - 1, change="" if i == len(rows) - 1 else window.MY.sizeDiffText(
            my.to_js(rows[i + 1]["dossier"]["m"]), my.to_js(r["dossier"]["m"]))) for i, r in enumerate(rows)]
        self.no_dates.visible = not rows
        name = person["name"] if person else ""
        made = [p for p in self.projects if (p.get("made_for") or "") == name]
        now = my.to_js(self.now["m"])
        self.garments.items = [dict(p, _change=window.MY.sizeDiffText(window.MY.measuresOf(my.to_js(p)), now)) for p in made]
        self.no_garments.visible = not made
        self.today.text = "Today: %s." % my.size_label(self.now)

    def _forget(self, key, **event_args):
        if not confirm("The numbers of that day are deleted. Your current measurements and your garments stay.", title="Delete this date?",
                       buttons=[("Keep it", False), ("Delete", True)], role="app-dialog"):
            return
        if my.forget_measure(key):
            self._show()

    def _remake(self, project, keep, **event_args):
        old = {k: v for k, v in project.items() if not k.startswith("_")}
        r = my.to_py(window.MY.remake(my.to_js(old), my.to_js(self.now), bool(keep)))
        pr = r["project"]
        done = my.save_project(pr)
        if not done or done.get("ok") is False:
            return
        say = "%s is a new file at today's size." % pr["code"]
        if r["redrawn"]:
            say += " Redrawn by hand before, so back to the plain draft: %s." % ", ".join(r["redrawn"])
        if r["liked"]:
            say += " The match with your favourite was worked out for the old size: do it again in the Studio."
        state.toast(say, "ok")
        router.go("studio", pr["pid"])
