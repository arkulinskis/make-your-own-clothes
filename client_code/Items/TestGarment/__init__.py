from anvil import *

from ._anvil_designer import TestGarmentTemplate
from ... import router, state


class TestGarment(TestGarmentTemplate):
    """A garment worth sewing as a first test. item = {key, name, time, table} from MY.testGarments."""

    def __init__(self, **properties):
        super().__init__(**properties)
        it = self.item
        self.name.text, self.table.html = it["name"], it["table"]
        state.set_attr(self.buy_link, "href", router.href("buy", it["key"]))
        state.set_attr(self.buy_link, "aria-label", "How much cloth for: " + it["name"])
