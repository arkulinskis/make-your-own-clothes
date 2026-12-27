from anvil import *
import anvil.server

from ._anvil_designer import ReportProofTemplate

REASONS = [("me", "It's me, and I don't want it here"), ("face", "A face or a name shows"), ("false", "It isn't what it says"), ("other", "Something else")]


class ReportProof(ReportProofTemplate):
    """Report a photo in the fit gallery, signed in or not. Closes with "hidden", "sent" or None."""

    def __init__(self, key="", **properties):
        super().__init__(**properties)
        self.key, self.reason = key, ""
        self.msg.visible = False
        self.reasons.add_event_handler("x-chip", self._pick)
        self._draw()

    def _draw(self):
        self.reasons.items = [{"key": k, "label": label, "on": k == self.reason, "group": "why"} for k, label in REASONS]

    def _pick(self, key, group=None, **event_args):
        self.reason = key
        self._draw()

    @handle("close_button", "click")
    def close_button_click(self, **event_args):
        self.raise_event("x-close-alert", value=None)

    @handle("send_button", "click")
    def send_button_click(self, **event_args):
        r = anvil.server.call("report_proof", self.key, self.reason, self.note_box.text or "")
        if r.get("ok") is False:
            self.msg.text, self.msg.visible = r["error"], True
            return
        self.raise_event("x-close-alert", value="hidden" if r["hidden"] else "sent")
