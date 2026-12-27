import json

from anvil import *
import anvil.js
from anvil.js import window

from ._anvil_designer import CloseUpTemplate
from ... import my, state


class CloseUp(CloseUpTemplate):
    """A hard step drawn close up, frame by frame (theme/assets/my-closeup.js). item = {steps: [[id, title]]}.
    Play goes through the frames; with reduced motion the drawings themselves stand still."""

    def __init__(self, **properties):
        self.steps, self.cur, self.k, self.playing = [], "", 0, False
        self.data: dict = {"title": "", "frames": []}
        super().__init__(**properties)
        self.still = bool(getattr(window.matchMedia("(prefers-reduced-motion: reduce)"), "matches", False))
        self._later = my.Later(self._tick, 3600)
        self.which.add_event_handler("x-chip", self._which)
        state.set_attr(self.cap_box, "aria-live", "polite")
        self.steps = self.item["steps"]
        self._open(self.steps[0][0])

    def _open(self, cid):
        self.cur, self.k, self.playing = cid, 0, False
        self.data = json.loads(window.MY.closeup(cid))
        self.which.items = [{"key": s[0], "label": s[1], "on": s[0] == cid, "group": "cu"} for s in self.steps]
        self.which.visible = len(self.steps) > 1
        self._draw()

    def _which(self, key, **event_args):
        self._open(key)

    def _draw(self):
        f, n = self.data["frames"][self.k], len(self.data["frames"])
        self.frame.classes["cu-play"] = not self.still
        self.art.html = f["svg"]
        self.count.text = "%d of %d" % (self.k + 1, n)
        self.cap.text = f["cap"]
        self.back_button.enabled, self.next_button.enabled = self.k > 0, self.k < n - 1
        self.play_button.text = "Stop" if self.playing else "Play"

    def _tick(self):
        if not self.playing or not anvil.js.get_dom_node(self).isConnected:
            self.playing = False
            return
        if self.k >= len(self.data["frames"]) - 1:
            self.playing = False
            self._draw()
            return
        self.k += 1
        self._draw()
        self._later()

    def _go(self, k):
        self.playing = False
        self.k = k
        self._draw()

    @handle("back_button", "click")
    def back_button_click(self, **event_args):
        self._go(max(0, self.k - 1))

    @handle("next_button", "click")
    def next_button_click(self, **event_args):
        self._go(min(len(self.data["frames"]) - 1, self.k + 1))

    @handle("play_button", "click")
    def play_button_click(self, **event_args):
        if self.playing:
            self._go(self.k)
            return
        self.playing, self.k = True, 0
        self._draw()
        self._later()
