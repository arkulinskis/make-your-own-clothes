from anvil import *

from ._anvil_designer import ProofCardTemplate
from ... import my, state

FITS = {"yes": "It fits", "changes": "It fits after changes", "no": "It doesn't fit"}
STATUS = {"waiting": ("The shop hasn't looked at it yet", "badge-warn"), "live": ("Shown to everybody", "badge-good"),
          "hidden": ("Taken out of sight while the shop looks at it", "badge-warn"), "refused": ("Not shown", "badge")}


class ProofCard(ProofCardTemplate):
    """A photo in the fit gallery. item = a row of list_proofs + _name; _own: the member's own, with its state and
    "Take it back". The photo has a web address only while it is live, so the owner's comes through a call."""

    def __init__(self, **properties):
        super().__init__(**properties)
        p = self.item
        own = bool(p.get("_own"))
        src = "_/api/proof/" + p["key"]
        if own and p["status"] != "live":
            src = (state.call_quiet("proof_photo", p["key"]) or {}).get("src") or ""
        self.photo.html = '<img class="pf-img" loading="lazy" src="%s" alt="%s, sewn and worn by the person who made it">' % (src, p["_name"])
        word, role = STATUS[p["status"]] if own else ("", "badge")
        self.status.text, self.status.visible = word, own
        self.status.role = ["badge", role]
        self.title.text, self.fits.text = p["_name"], FITS.get(p["fits"], "")
        self.sizes.text = my.proof_sizes(p["sizes"]) + " · " + my.fabric_name(p["fabric"])
        self.notes.text = p["notes"]
        note = p.get("admin_note") if own and p["status"] in ("refused", "hidden") else ""
        self.wrong.text = "\n".join(x for x in (("What went wrong: " + p["wrong"]) if p["wrong"] else "", ("From the shop: " + note) if note else "") if x)
        self.wrong.visible = bool(self.wrong.text)
        self.by.text = "%s, %s" % (p["by"], my.day_label(str(p["created"])[:10]))
        self.act_button.text = "Take it back" if own else "Report"
        state.set_control_attr(self.act_button, "aria-label", "%s: %s by %s" % (self.act_button.text, p["_name"], p["by"]))

    @handle("act_button", "click")
    def act_button_click(self, **event_args):
        if self.item.get("_own"):
            if not confirm("The photo and everything you wrote with it are deleted at once.", title="Take this photo back?",
                           buttons=[("Leave it", False), ("Take it back", True)], role="app-dialog"):
                return
            done = state.call("delete_proof", self.item["key"])
        else:
            from ...Dialogs.ReportProof import ReportProof
            done = alert(ReportProof(key=self.item["key"]), buttons=[], large=True, role="app-dialog")
            if done:
                state.toast("Hidden at once. The shop will look at it." if done == "hidden" else "Thank you. The shop will look at it.", "ok")
        if done and self.parent is not None:
            self.parent.raise_event("x-changed")
