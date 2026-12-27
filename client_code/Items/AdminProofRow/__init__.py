from anvil import *

from ._anvil_designer import AdminProofRowTemplate
from ... import my, state

STATUS = {"waiting": "Waiting", "live": "Shown", "hidden": "Hidden", "refused": "Refused"}
WHY = {"me": "it's the person in the photo", "face": "a face or a name shows", "false": "it isn't what it says", "other": "something else"}


class AdminProofRow(AdminProofRowTemplate):
    """Admin, Photos: one photo of the fit gallery with its reports. Raises "x-changed"."""

    def __init__(self, **properties):
        super().__init__(**properties)
        p = self.item
        src = (state.call_quiet("proof_photo", p["key"]) or {}).get("src") or ""
        self.photo.html = '<img class="pf-img" src="%s" alt="The photo to look at">' % src
        self.status.text = STATUS[p["status"]]
        self.status.role = ["badge", "badge-warn"] if p["status"] == "waiting" or p["reports"] else ["badge"]
        self.title.text = {x["key"]: x["name"] for x in my.patterns()}.get(p["pattern"], "")
        self.by.text = "%s, %s" % (p["by"], my.day_label(str(p["created"])[:10]))
        self.reports.text = "\n".join("Reported: %s%s" % (WHY.get(r["reason"], ""), (". " + r["note"]) if r["note"] else "") for r in p["reports"])
        self.reports.visible = bool(p["reports"])
        self.sizes.text = my.proof_sizes(p["sizes"])
        self.notes.text = p["notes"] + (("\nWhat went wrong: " + p["wrong"]) if p["wrong"] else "")
        self.note_box.text = p["admin_note"]
        self.show_button.enabled = p["status"] != "live" or bool(p["reports"])
        self.show_button.text = "Keep showing it" if p["status"] == "live" else "Show it"
        self.hide_button.visible = p["status"] == "live"
        self.no_button.visible = p["status"] in ("waiting", "hidden")

    def _do(self, action):
        if state.call("admin_proof", self.item["key"], action, self.note_box.text or "") and self.parent is not None:
            self.parent.raise_event("x-changed")

    @handle("show_button", "click")
    def show_button_click(self, **event_args):
        self._do("show")

    @handle("hide_button", "click")
    def hide_button_click(self, **event_args):
        self._do("hide")

    @handle("no_button", "click")
    def no_button_click(self, **event_args):
        self._do("no")
