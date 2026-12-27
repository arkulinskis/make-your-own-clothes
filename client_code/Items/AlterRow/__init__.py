from anvil import *
import anvil.js

from ._anvil_designer import AlterRowTemplate
from ... import state

FEEL = [("ok", "Fine"), ("tight", "Too tight"), ("loose", "Too loose")]


class AlterRow(AlterRowTemplate):
    """One place on a garment (chest, waist, thigh...). item = {key, label, help, mode, feel, value, unit, found}.
    mode "feel": fine / too tight / too loose and by how much round; mode "flat": the width of the garment laid flat.
    Raises "x-alter" (key, feel, value) on the panel; value is in the shown units."""

    def __init__(self, **properties):
        super().__init__(**properties)
        it = self.item
        flat = it["mode"] == "flat"
        self.label.text, self.help.text = it["label"], it["help"]
        self.chips.visible = not flat
        if not flat:
            self.chips.items = [{"key": k, "label": label, "on": k == it["feel"], "group": it["key"]} for k, label in FEEL]
            self.chips.add_event_handler("x-chip", self._chip)
        self.amount_part.visible = flat or it["feel"] != "ok"
        self.amount_label.text = ("Across, laid flat (%s)" if flat else "By how much, all the way round (%s)") % it["unit"]
        self.amount.text = it["value"]
        state.set_control_attr(self.amount, "aria-label", "%s: %s" % (it["label"], self.amount_label.text))
        state.set_control_attr(self.amount, "inputmode", "decimal")
        state.set_control_attr(self.amount, "min", "0")
        self.found.text = it.get("found") or ""
        self.found.visible = bool(it.get("found"))
        state.control(self.amount).addEventListener("input", anvil.js.report_exceptions(self._typed))

    def _chip(self, key, group=None, **event_args):
        self.parent.raise_event("x-alter", key=self.item["key"], feel=key, value=None)

    def _typed(self, event):
        if self.parent is not None:
            self.parent.raise_event("x-alter", key=self.item["key"], feel=None, value=self.amount.text)

    def show_found(self, text):
        self.found.text = text or ""
        self.found.visible = bool(text)
