from anvil import *
import anvil.js
import anvil.server
from anvil.js import window

from ._anvil_designer import AddProofTemplate
from ... import my, state

FITS = [("yes", "Yes"), ("changes", "After some changes"), ("no", "No")]
SHOWN = ("height", "chest", "waist", "hip")


class AddProof(AddProofTemplate):
    """Add a photo to the fit gallery. The picture is cropped, covered and painted again in this browser (my-proof.js);
    only that new picture is sent. Closes with True once it is waiting for the shop."""

    def __init__(self, projects=(), **properties):
        super().__init__(**properties)
        self.projects = {p["pid"]: p for p in projects}
        self.garment.items = [("%s (%s)" % (p.get("code") or "Untitled", p.get("title") or ""), p["pid"]) for p in projects]
        self.fits = ""
        self.ed = my.NULL
        self.edit_part.visible = self.msg.visible = False
        self.fit_panel.add_event_handler("x-chip", self._fit)
        self._chips()
        self._sizes()

    def _chips(self):
        self.fit_panel.items = [{"key": k, "label": label, "on": k == self.fits, "group": "fits"} for k, label in FITS]

    def _fit(self, key, group=None, **event_args):
        self.fits = key
        self._chips()

    @handle("garment", "change")
    @handle("exact", "change")
    def _sizes(self, **event_args):
        p = self.projects.get(self.garment.selected_value) or {}
        m = p.get("m") or {}
        if m:
            d = {"m": {k: [m[k]] if self.exact.checked else [int(m[k] // 10) * 10, int(m[k] // 10) * 10 + 10] for k in SHOWN if m.get(k)}}
        else:
            d = {"size": p.get("size") or "M"}
        self.shown.text = "Shown with it: " + my.proof_sizes(d)

    def _say(self, text):
        self.msg.text, self.msg.visible = text, bool(text)

    def _covers(self, n):
        self.covers.text = "Nothing is covered yet." if not n else "%s covered." % state.plural(int(n), "part")

    def file_change(self, event):
        node = anvil.js.get_dom_node(self.file_in)
        files = getattr(node, "files")
        if not files.length:
            return
        self.edit_part.visible = True
        if self.ed is None:
            self.ed = window.MY.proofEditor(anvil.js.get_dom_node(self.stage), self._covers)
        try:
            self.ed.load(files[0])
        except Exception as e:
            self.edit_part.visible = False
            self._say(str(getattr(e, "message", None) or e).replace("Error: ", ""))
            return
        for t in (self.t_top, self.t_bottom, self.t_left, self.t_right):
            setattr(anvil.js.get_dom_node(t), "value", "0")
        self._say("")

    def trim(self, event):
        node = event.target
        self.ed.crop(node.getAttribute("data-side"), float(node.value))

    @handle("cover_button", "click")
    def cover_button_click(self, **event_args):
        self.ed.add()

    @handle("undo_button", "click")
    def undo_button_click(self, **event_args):
        self.ed.undo()

    @handle("close_button", "click")
    def close_button_click(self, **event_args):
        self.raise_event("x-close-alert", value=None)

    @handle("send_button", "click")
    def send_button_click(self, **event_args):
        photo = self.ed.result() if self.edit_part.visible else ""
        if not photo:
            return self._say("Choose a photo first, and leave a good part of it uncropped.")
        if not self.no_face.checked:
            return self._say("Look at the picture once more: cover or trim off faces and names, then tick the box.")
        if not self.consent.checked:
            return self._say("Tick the last box if you want everybody to see it.")
        r = anvil.server.call("add_proof", self.garment.selected_value, photo, self.fits, self.notes_box.text or "", self.wrong_box.text or "",
                              bool(self.exact.checked), True)
        if r.get("ok") is False:
            return self._say(r["error"])
        self.raise_event("x-close-alert", value=True)
