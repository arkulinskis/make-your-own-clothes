from anvil import *
from anvil.js import window

from ._anvil_designer import SizeDateTemplate
from ... import my, state


class SizeDate(SizeDateTemplate):
    """One dated set of measurements. item = {id, day, dossier, change, first}. Raises "x-forget" (key)."""

    def __init__(self, **properties):
        super().__init__(**properties)
        it = self.item
        self.when.text = my.day_label(it["day"])
        self.change.text = "The first set." if it["first"] else (it["change"] or "Less than half a centimetre of change.")
        self.numbers.html = window.MY.numbersHtml(my.to_js(it["dossier"]["m"]))
        state.set_control_attr(self.forget_button, "aria-label", "Delete the measurements of " + self.when.text)

    @handle("forget_button", "click")
    def forget_button_click(self, **event_args):
        if self.parent is not None:
            self.parent.raise_event("x-forget", key=self.item["id"])
