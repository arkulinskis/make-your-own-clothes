from anvil import *

from ._anvil_designer import DoubtRowTemplate


class DoubtRow(DoubtRowTemplate):
    """Two measurements that can't both be true (MY.measureDoubt). item = {key, level, keys, title, why, fix}.
    Raises "x-again" (keys) or "x-sure" (key) on the panel: the person always has the last word."""

    def __init__(self, **properties):
        super().__init__(**properties)
        it = self.item
        cannot = it["level"] == "cannot"
        self.title.text = "%s: %s" % (it["title"], "these can't both be right" if cannot else "worth a second reading")
        self.why.text, self.fix.text = it["why"], it["fix"]
        self.box.classes["hard"] = cannot

    @handle("again_button", "click")
    def again_button_click(self, **event_args):
        self.parent.raise_event("x-again", keys=self.item["keys"])

    @handle("sure_button", "click")
    def sure_button_click(self, **event_args):
        self.parent.raise_event("x-sure", key=self.item["key"])
