import json

from anvil import *
import anvil.js
from anvil.js import window

from ._anvil_designer import AssemblyTemplate
from ... import my, state


class Assembly(AssemblyTemplate):
    """Flat to finished: which piece goes where. The drawing is theme/assets/my-nd.js; this form owns the words and
    the controls. load_project(pr_js, loop=False, autoplay=True) can be called before the component is on the page."""

    def __init__(self, **properties):
        self._h, self._spec, self._shown, self._facts, self._stops = None, None, False, [], []
        self._sel, self._opt = None, {"loop": False, "autoplay": True}
        super().__init__(**properties)
        self.info_part.visible = False
        self.piece_panel.add_event_handler("x-chip", self._chip)

    def load_project(self, pr_js, loop=False, autoplay=True):
        """Show a project (a JS object: my.to_js(dict) or the Studio's live one). False when nothing can go in 3D."""
        self._opt = {"loop": bool(loop), "autoplay": bool(autoplay)}
        spec = window.MY.fitProject(pr_js, my.to_js({}))
        if bool(my.jget(spec, "empty", False)):
            return False
        self._spec = spec
        self._facts = [f for f in my.to_py(window.MY.pieceFacts(spec.draft)) or []]
        self._sel = None
        self._chips()
        self._info()
        if self._shown:
            self._mount()
        return True

    @handle("", "show")
    def form_show(self, **event_args):
        self._shown = True
        if self._h is None and self._spec is not None:
            self._mount()

    @handle("", "hide")
    def form_hide(self, **event_args):
        self._shown = False
        if self._h is not None:
            self._h.destroy()
            self._h = None

    def _mount(self):
        if self._h is not None:
            self._h.destroy()
        self._h = window.MY.mountAssembly(anvil.js.get_dom_node(self.stage), anvil.js.get_dom_node(self.slider), self._spec,
                                          window.JSON.parse(json.dumps(self._opt)))
        self._h.onStepPy, self._h.onPickPy, self._h.onPlayPy = self._on_step, self._on_pick, self._on_play
        self.bar.visible = not bool(self._h.failed)
        self._stops = my.to_py(self._h.stops()) or []
        self._on_step(-1)
        self._on_play(bool(self._h.playing()))

    # ------------------------------------------------------------------ what the drawing tells us
    def _on_step(self, k):
        k = int(k)
        if k < 0:
            self.now_title.text = "The pieces find their place"
            self.now_text.text = "Each one leaves the board and wraps the part of the body it covers. Edges with the same colour of thread are sewn together."
        elif k < len(self._stops):
            s = self._stops[k]
            self.now_title.text = "%d of %d. %s" % (k + 1, len(self._stops), s["title"])
            self.now_text.text = s["text"]

    def _on_pick(self, pid):
        self._select(None if pid == self._sel else str(pid))

    def _on_play(self, on):
        self.play_button.text = "Pause" if on else "Play"
        state.set_control_attr(self.play_button, "aria-pressed", "true" if on else "false")

    # ------------------------------------------------------------------ pieces
    def _chip(self, key, group=None, **event_args):
        self._select(None if key == self._sel else key)

    def _select(self, pid):
        self._sel = pid
        if self._h is not None:
            self._h.select(pid)
        self._chips()
        self._info()

    def _chips(self):
        self.piece_panel.items = [{"key": f["id"], "label": f["name"], "on": f["id"] == self._sel, "group": "piece"} for f in self._facts]

    def _info(self):
        f = next((x for x in self._facts if x["id"] == self._sel), None)
        self.info_part.visible = f is not None
        if f is None:
            return
        self.info_name.text = f["name"]
        self.info_cut.text = f["cut"] + (". Sewn on flat, so it is not in the 3D view." if f["flat"] else "")
        self.info_note.text = f["note"]
        self.info_note.visible = bool(f["note"])
        self.join_panel.items = f["joins"]
        self.join_panel.visible = bool(f["joins"])

    # ------------------------------------------------------------------ controls
    @handle("play_button", "click")
    def play_button_click(self, **event_args):
        if self._h is not None:
            self._h.play(not bool(self._h.playing()))

    @handle("turn_button", "click")
    def turn_button_click(self, **event_args):
        if self._h is not None:
            self._h.turn(180)
