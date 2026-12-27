from anvil import *

from ._anvil_designer import SizeGarmentTemplate
from ... import my, router, state


class SizeGarment(SizeGarmentTemplate):
    """A garment on #sizes. item = a project dict + _change (what is different today). Raises "x-remake" (project, keep)."""

    def __init__(self, **properties):
        super().__init__(**properties)
        p = self.item
        self.art.html = my.thumb(p)
        self.code.text = p.get("code") or "Untitled"
        self.meta.text = "%s · %s · %s" % (p.get("title") or "", my.status_label(p.get("status")), my.day_label(str(p.get("created") or "")[:10]))
        self.change.text = ("Since then: " + p["_change"]) if p["_change"] else "Same numbers as today."
        self.copy_button.visible = bool(p["_change"])
        self.keep.visible = bool(p.get("fit") and p["_change"])
        state.set_attr(self.open_link, "href", router.href("studio", p["pid"]))
        state.set_control_attr(self.copy_button, "aria-label", "Copy %s at today's size" % self.code.text)

    @handle("copy_button", "click")
    def copy_button_click(self, **event_args):
        if self.parent is not None:
            self.parent.raise_event("x-remake", project=dict(self.item), keep=self.keep.checked)
