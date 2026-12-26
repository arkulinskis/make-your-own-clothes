from anvil import *

from ._anvil_designer import PhotoRowTemplate
from ... import state


class PhotoRow(PhotoRowTemplate):
    """One fitting photo. item = {id, at, note, url, a, b}. Raises x-photo(action, id, value) on the RepeatingPanel."""

    def __init__(self, **properties):
        super().__init__(**properties)
        i = self.item
        self.thumb.html = '<img src="%s" alt="">' % i["url"]
        self.when.text = state.short_date(i["at"])
        self.note_box.text = i["note"]
        state.set_control_attr(self.note_box, "aria-label", "Note for the photo of " + state.short_date(i["at"]))
        for b, on in ((self.a_button, i["a"]), (self.b_button, i["b"])):
            b.role = ["chip", "on"] if on else ["chip"]
            state.set_control_attr(b, "aria-pressed", "true" if on else "false")

    def _tell(self, action, value=None):
        self.parent.raise_event("x-photo", action=action, id=self.item["id"], value=value)

    @handle("a_button", "click")
    def a_button_click(self, **event_args):
        self._tell("before")

    @handle("b_button", "click")
    def b_button_click(self, **event_args):
        self._tell("after")

    @handle("x_button", "click")
    def x_button_click(self, **event_args):
        self._tell("remove")

    @handle("note_box", "lost_focus")
    def note_box_lost_focus(self, **event_args):
        if (self.note_box.text or "") != self.item["note"]:
            self._tell("note", (self.note_box.text or "").strip()[:200])
