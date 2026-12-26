from anvil import *
from anvil.js import window

from ._anvil_designer import FavouriteTemplate
from ... import my, state


class Favourite(FavouriteTemplate):
    """Match a favourite: flat measurements of a garment you own, next to this pattern's finished size."""

    def __init__(self, **properties):
        self.pr, self.mine, self.sel = None, True, None
        self.given: dict = {}
        self.res: dict = {}
        super().__init__(**properties)
        self._later = my.Later(self._work, 250)
        self.row_panel.add_event_handler("x-like", self._typed)
        self.row_panel.add_event_handler("x-focus", self._focus)

    def load(self, pr_js, mine=True):
        """False when this pattern has no finished measurements (a bag, or your own imported pieces)."""
        self.pr, self.mine = pr_js, mine
        rows = my.to_py(window.MY.finished(pr_js)) or []
        if not rows:
            return False
        saved = my.to_py(my.jget(pr_js, "like", None)) or {}
        self.given = {k: float(v) for k, v in saved.items() if isinstance(v, (int, float)) and v > 0}
        self.row_panel.items = [dict(r, want=self.given.get(r["key"]), mine=mine) for r in rows]
        self._work()
        return True

    def _typed(self, key, cm, **event_args):
        if cm:
            self.given[key] = cm
        else:
            self.given.pop(key, None)
        self._later()
        self.raise_event("wants", wants=dict(self.given))

    def _focus(self, key, **event_args):
        self.sel = key
        self._draw()

    def _draw(self):
        self.art.html = window.MY.likeSvg(self.pr, my.to_js(self.given), self.sel)

    def _work(self):
        self.res = my.to_py(window.MY.likeMatch(self.pr, my.to_js(self.given)))
        by = {r["key"]: r for r in self.res["rows"]}
        self.row_panel.raise_event_on_children("x-result", rows=by)
        self._draw()
        self.fav_key.visible = self.clear_button.visible = bool(self.given)
        best = self.res["best"]
        self.best_part.visible = bool(best) and self.mine
        if best:
            self.best_label.text = "%s set to %s starts closer: %s away in all, instead of %s." % (
                best["label"], best["choice"], my.length(best["total"]), my.length(best["now"]))
            self.best_button.text = "Use %s" % best["choice"]
        items = self.res["items"]
        measured = [r for r in self.res["rows"] if r.get("want")]
        pending = [r for r in measured if r.get("diff") is not None and r.get("left") is not None and abs(r["diff"] - r["left"]) >= 0.2]
        self.apply_button.visible = bool(items) and bool(pending) and self.mine
        if not measured:
            self.sum_label.text = "Start with the chest or the waist: those two decide most of how a garment feels." if len(self.res["rows"]) > 3 else "Start with the waist."
        elif pending:
            self.sum_label.text = "%s would bring it to within %s of your favourite everywhere you measured." % (
                state.plural(len(items), "change"), my.length(max([abs(r["left"]) for r in measured if r.get("left") is not None] or [0])))
        else:
            self.sum_label.text = "This pattern already comes out like your favourite, as close as it can get."

    @handle("apply_button", "click")
    def apply_button_click(self, **event_args):
        self._later.flush()
        self.raise_event("apply", items=self.res["items"])

    @handle("best_button", "click")
    def best_button_click(self, **event_args):
        if self.res.get("best"):
            self.raise_event("option", key=self.res["best"]["key"], value=self.res["best"]["value"])

    @handle("clear_button", "click")
    def clear_button_click(self, **event_args):
        self.given = {}
        self.raise_event("wants", wants={})
        self.row_panel.items = [dict(r, want=None, mine=self.mine) for r in my.to_py(window.MY.finished(self.pr)) or []]
        self._work()

    @handle("", "hide")
    def form_hide(self, **event_args):
        self._later.cancel()
