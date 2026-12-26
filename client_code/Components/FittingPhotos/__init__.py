import json

from anvil import *
import anvil.js
from anvil.js import window

from ._anvil_designer import FittingPhotosTemplate
from ... import state

MOST = 24


class FittingPhotos(FittingPhotosTemplate):
    """Photos of each fitting, two of them side by side. Kept in this browser (IndexedDB), never uploaded."""

    def __init__(self, **properties):
        self.pid, self.rows, self.a, self.b = "", [], None, None
        super().__init__(**properties)
        self.pair.visible = False
        self.row_panel.add_event_handler("x-photo", self._act)

    def load(self, pid):
        self.pid, self.a, self.b = pid, None, None
        self._read()

    def _read(self):
        try:
            self.rows = json.loads(window.MY.photos.list(self.pid))
            self.msg.visible = False
        except Exception as e:  # private browsing: say so instead of an empty list
            self.rows = []
            self._say(e)
        ids = [r["id"] for r in self.rows]
        self.a = self.a if self.a in ids else (ids[0] if ids else None)
        self.b = self.b if self.b in ids and self.b != self.a else (ids[-1] if len(ids) > 1 else None)
        self._draw()

    def _say(self, e):
        self.msg.text = str(getattr(e, "message", None) or e).replace("Error: ", "")
        self.msg.visible = True

    def _draw(self):
        by = {r["id"]: r for r in self.rows}
        self.pair.visible = bool(self.a)
        for pid, view, cap, word in ((self.a, self.before, self.before_cap, "Before"), (self.b, self.after, self.after_cap, "After")):
            r = by.get(pid)
            view.html = '<img src="%s" alt="%s: fitting on %s">' % (r["url"], word, state.short_date(r["at"])) if r else '<div class="fp-none">Add a second photo after your changes</div>'
            cap.text = (state.short_date(r["at"]) + (": " + r["note"] if r["note"] else "")) if r else ""
        self.row_panel.items = [dict(r, a=r["id"] == self.a, b=r["id"] == self.b) for r in self.rows]

    def file_change(self, event):
        node = anvil.js.get_dom_node(self.file_in)
        files = getattr(node, "files")
        if not files.length:
            return
        if len(self.rows) >= MOST:
            state.toast("Up to %d photos per garment. Remove one first." % MOST, "error")
            return
        try:
            new = window.MY.photos.add(self.pid, files[0])
            setattr(node, "value", "")
        except Exception as e:
            self._say(e)
            return
        if self.a:
            self.b = str(new)
        self._read()

    def _act(self, action, id, value=None, **event_args):
        if action == "before":
            self.a, self.b = id, (self.a if self.b == id else self.b)
        elif action == "after":
            self.b, self.a = id, (self.b if self.a == id else self.a)
        elif action == "note":
            window.MY.photos.note(id, value)
            for r in self.rows:
                if r["id"] == id:
                    r["note"] = value
        elif action == "remove":
            if not confirm("The photo is deleted from this device.", title="Remove this photo?", buttons=[("Keep it", False), ("Remove", True)], role="app-dialog"):
                return
            window.MY.photos.remove(id)
            self._read()
            return
        self._draw()
