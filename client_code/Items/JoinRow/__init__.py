from anvil import *

from ._anvil_designer import JoinRowTemplate
from ... import my, state


class JoinRow(JoinRowTemplate):
    """One seam a piece takes part in. item = a join from MY.pieceFacts: {colour, label, with, a, b, self, closure}."""

    def __init__(self, **properties):
        super().__init__(**properties)
        j = self.item
        state.set_attr(self.dot, "style", "background:" + str(j["colour"]))
        self.label.text = "%s: joins %s" % (j["label"], j["with"] if j["self"] else "the " + str(j["with"]).lower())
        gap = abs(j["a"] - j["b"])
        if j["closure"]:
            self.detail.text = "Closed with buttons, not sewn."
        elif gap < 0.15:
            self.detail.text = "Both edges measure %s." % my.length(j["a"])
        else:
            self.detail.text = "%s sewn to %s: the longer edge is eased or gathered in." % (my.length(j["a"]), my.length(j["b"]))
