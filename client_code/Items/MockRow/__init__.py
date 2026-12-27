from anvil import *
import anvil.js
from anvil.js import window

from ._anvil_designer import MockRowTemplate
from ... import my

AMOUNTS = {"cm": ["0.5", "1", "1.5", "2", "3"], "in": ["0.25", "0.5", "0.75", "1"]}


class MockRow(MockRowTemplate):
    """One thing to look at on a paper mock-up. item = {id, ask, answers: [[label, phrase, tip]]}.
    `result` is None until it is answered, "" when that part is right (or needs a hand edit), or a fit-change phrase.
    Raises "x-mock" on its RepeatingPanel when the answer changes."""

    def __init__(self, **properties):
        self.pick, self.result = None, None
        self.unit = "in" if my.units() == "in" else "cm"
        self.amt = AMOUNTS[self.unit][1]
        super().__init__(**properties)
        anvil.js.get_dom_node(self.ask).textContent = self.item["ask"]
        self.answers.add_event_handler("x-chip", self._chip)
        self.amounts.add_event_handler("x-chip", self._chip)
        self._draw()

    def _chip(self, key, group=None, **event_args):
        if group == "amt":
            self.amt = key
        else:
            self.pick = int(key)
        self._draw()
        if self.parent is not None:
            self.parent.raise_event("x-mock")

    def _draw(self):
        rows = self.item["answers"]
        self.answers.items = [{"key": str(i), "label": a[0], "on": i == self.pick, "group": "ans"} for i, a in enumerate(rows)]
        a = rows[self.pick] if self.pick is not None else []
        phrase, tip = (a[1] if len(a) > 1 else ""), (a[2] if len(a) > 2 else "")
        self.amt_part.visible = bool(phrase)
        self.result = None if self.pick is None else ""
        self.says.text = tip
        if phrase:
            self.amounts.items = [{"key": x, "label": "%s %s" % (x, self.unit), "on": x == self.amt, "group": "amt"} for x in AMOUNTS[self.unit]]
            text = phrase.replace("{a}", "%s %s" % (self.amt, "inch" if self.unit == "in" else "cm"))
            self.result = text[0].upper() + text[1:]
            found = my.to_py(window.MY.parseFit(self.result)) or []
            self.says.text = str(found[0].get("explain") or "") if found and found[0].get("ok") else ""
        self.says.visible = bool(self.says.text)
