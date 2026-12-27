from anvil import *

from ._anvil_designer import PlainRowTemplate


class PlainRow(PlainRowTemplate):
    """A line of a plain list. item = "text" or [title, text]."""

    def __init__(self, **properties):
        super().__init__(**properties)
        it = self.item
        pair = not isinstance(it, str)
        self.title.text = it[0] if pair else ""
        self.title.visible = bool(pair and it[0])
        self.text.text = it[1] if pair else it
