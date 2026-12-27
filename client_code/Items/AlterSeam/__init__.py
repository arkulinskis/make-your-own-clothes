from anvil import *

from ._anvil_designer import AlterSeamTemplate


class AlterSeam(AlterSeamTemplate):
    """One seam to move: the close-up strip and the same marks as a list. item = a row of MY.alterView's seams."""

    def __init__(self, **properties):
        super().__init__(**properties)
        it = self.item
        self.title.text = it["name"]
        self.facts.text = it["facts"]
        self.where.text = "Measure down from the %s. Every mark is the distance from the old stitching, on each of the %d edges." % (it["from"], it["edges"])
        self.strip.html = it["strip"]
        self.rows.items = it["rows"]
        self.box.classes["short"] = not it["enough"]
