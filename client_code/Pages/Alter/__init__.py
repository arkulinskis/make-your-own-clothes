import json

from anvil import *
import anvil.js
from anvil.js import window

from ._anvil_designer import AlterTemplate
from ... import my, state

KINDS = [("top", "Shirt or T-shirt"), ("dress", "Dress"), ("jacket", "Jacket or coat"), ("skirt", "Skirt"), ("trousers", "Trousers")]
HAS = [("cb", "Seam down the middle of the back"), ("nosleeves", "No sleeves"), ("lined", "Lined"), ("pockets", "Pockets in the side seams")]
FEEL = {"top": [("shoulderNarrow", "Shoulders too narrow"), ("shoulderWide", "Shoulders too wide"), ("neck", "Collar too tight"), ("armhole", "Armholes cut in"), ("short", "Too short")],
        "legs": [("rise", "Too short between the legs"), ("short", "Legs too short")], "skirt": [("short", "Too short")]}
NUMS = ["side", "back", "sleeve", "inseam", "hem"]
LENS = ["waist", "hip", "crotch", "knee", "hem", "sleeve"]
START = {"kind": "top", "mode": "feel", "cloth": "firm", "like": "close", "has": [], "feel": [], "areas": {}, "flat": {}, "sa": {}, "len": {}}


class Alter(AlterTemplate):
    """#alter, #alter/<kind>: "Alter what I own". From "too tight here", or from the garment measured flat and this
    browser's measurements, to chalk marks on its seams (my-alter.js does the arithmetic and the drawings).
    Kept in this browser only: no server call, works signed out."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.o = dict(json.loads(json.dumps(START)), **(my.to_py(state.store_get("alter", {})) or {}))
        if args and args[0] in dict(KINDS):
            self.o["kind"] = args[0]
        self._later = my.Later(self._redraw, 250)
        state.live(self.say)
        for p in (self.kind_panel, self.has_panel, self.mode_panel, self.unit_panel, self.cloth_panel, self.like_panel, self.feel_panel):
            p.add_event_handler("x-chip", self._chip)
        self.areas.add_event_handler("x-alter", self._area)
        self._ask()
        self._redraw()

    def _cm(self, text):
        try:
            v = float(str(text if text is not None else "").replace(",", "."))
        except ValueError:
            return None
        return None if v < 0 else v * 2.54 if my.units() == "in" else v

    def _shown(self, cm):
        return "" if cm is None else round(cm / 2.54, 2) if my.units() == "in" else round(cm, 1)

    # ------------------------------------------------------------------ the questions
    def _ask(self):
        o = self.o
        kind, legs, skirt = o["kind"], o["kind"] == "trousers", o["kind"] == "skirt"
        chips = lambda rows, on, group: [{"key": k, "label": label, "on": k in on, "group": group} for k, label in rows]
        self.kind_panel.items = chips(KINDS, [kind], "kind")
        self.has_panel.items = chips([h for h in HAS if not ((legs or skirt) and h[0] == "nosleeves") and not (legs and h[0] == "cb")], o["has"], "has")
        self.mode_panel.items = chips([("feel", "I can feel it"), ("flat", "Work it out from measurements")], [o["mode"]], "mode")
        self.unit_panel.items = chips([("cm", "cm"), ("in", "inches")], [my.units()], "units")
        self.feel_panel.items = chips(FEEL["legs" if legs else "skirt" if skirt else "top"], o["feel"], "feel")
        flat = o["mode"] == "flat"
        self.flat_part.visible = flat
        if flat:
            self.cloth_panel.items = chips([("firm", "Firm cloth"), ("stretch", "Stretchy")], [o["cloth"]], "cloth")
            self.like_panel.items = chips([("close", "I like it close"), ("easy", "I like it easy")], [o["like"]], "like")
            d = my.measure()
            self.mode_help.text = "Lay the garment flat, buttoned, and measure straight across. It is compared with %s, plus the room this kind of garment needs." % my.size_label(d)
        else:
            self.mode_help.text = "Too loose: pinch the spare cloth between two fingers; a pinch of 2 is 4 all the way round. Too tight: leave it open and measure the gap."
        names = my.to_py(window.MY.ALTER_AREAS)
        keys = my.to_py(window.MY.ALTER)[kind]["areas"]
        self.areas.items = [{"key": k, "label": names[k][0], "help": names[k][1], "mode": o["mode"], "unit": my.units(),
                             "feel": (o["areas"].get(k) or {}).get("feel", "ok"),
                             "value": self._shown(o["flat"].get(k) if flat else (o["areas"].get(k) or {}).get("cm"))}
                            for k in keys if not (k == "arm" and "nosleeves" in o["has"])]
        self.side_part.visible = True
        self.back_part.visible = legs or "cb" in o["has"]
        self.sleeve_part.visible = self.len_sleeve_part.visible = not (legs or skirt or "nosleeves" in o["has"])
        self.inseam_part.visible = self.len_crotch_part.visible = self.len_knee_part.visible = legs
        self.len_waist_part.visible = not (legs or skirt)
        self.hem_part.visible = "short" in o["feel"]
        base = my.to_py(window.MY.ALTER)[kind]["len"]
        for k in NUMS:
            setattr(anvil.js.get_dom_node(getattr(self, "sa_" + k)), "value", str(self._shown(o["sa"].get(k, 3 if k == "hem" else 1.5))))
        for k in LENS:
            v = (o["len"].get(kind) or {}).get(k, base.get(k))
            setattr(anvil.js.get_dom_node(getattr(self, "len_" + k)), "value", str(self._shown(v)))

    def _chip(self, key, group=None, **event_args):
        o = self.o
        if group == "units":
            window.MY.setUnits(key)
        elif group in ("has", "feel"):
            o[group] = [k for k in o[group] if k != key] if key in o[group] else o[group] + [key]
        else:
            o.update({str(group): key})
        self._ask()
        self._redraw()

    def _area(self, key, feel=None, value=None, **event_args):
        o = self.o
        if o["mode"] == "flat":
            o["flat"][key] = self._cm(value)
            self._later()
            return
        a = o["areas"].setdefault(key, {"feel": "ok", "cm": 2})
        if feel:
            a["feel"] = feel
            if not a.get("cm"):
                a["cm"] = 2
            self._ask()
            self._redraw()
        else:
            a["cm"] = self._cm(value)
            self._later()

    def num_input(self, event):
        o = self.o
        for k in NUMS:
            v = self._cm(getattr(anvil.js.get_dom_node(getattr(self, "sa_" + k)), "value"))
            if v is not None:
                o["sa"][k] = v
        lens = o["len"].setdefault(o["kind"], {})
        for k in LENS:
            v = self._cm(getattr(anvil.js.get_dom_node(getattr(self, "len_" + k)), "value"))
            if v:
                lens[k] = v
        self._later()

    # ------------------------------------------------------------------ the answer
    def _spec(self):
        """What the engine wants: every change in cm round, + for more room."""
        o = self.o
        kind = o["kind"]
        change, found = {}, {}
        keys = my.to_py(window.MY.ALTER)[kind]["areas"]
        if o["mode"] == "flat":
            r = my.to_py(window.MY.alterFromFlat(my.to_js({"kind": kind, "cloth": o["cloth"], "like": o["like"], "flat": o["flat"], "body": my.measure()["m"]})))
            for k, v in r.items():
                change[k] = v["d"]
                found[k] = "You are %s and need %s of room. It is %s round: %s." % (
                    my.length(v["body"]), my.length(v["ease"]), my.length(v["garment"]),
                    "it fits" if not v["d"] else ("%s too small" if v["d"] > 0 else "%s more than it needs") % my.length(abs(v["d"])))
        else:
            for k in keys:
                a = o["areas"].get(k) or {}
                if a.get("feel") in ("tight", "loose") and a.get("cm"):
                    change[k] = min(30, a["cm"]) * (1 if a["feel"] == "tight" else -1)
        if "nosleeves" in o["has"]:
            change.pop("arm", None)
        lens = {k: v for k, v in (o["len"].get(kind) or {}).items() if v}
        feel = [f for f in o["feel"] if f in dict(FEEL["legs" if kind == "trousers" else "skirt" if kind == "skirt" else "top"])]
        flat = {k: v for k, v in o["flat"].items() if v} if o["mode"] == "flat" else {}
        return {"kind": kind, "change": change, "sa": o["sa"], "cb": "cb" in o["has"], "sleeves": "nosleeves" not in o["has"], "lined": "lined" in o["has"],
                "pockets": "pockets" in o["has"], "len": lens, "feel": feel, "hemSa": o["sa"].get("hem", 3), "flat": flat}, found

    def _redraw(self):
        self._later.cancel()
        state.store_set("alter", my.to_js(self.o))
        spec, found = self._spec()
        self._o = my.to_js(spec)
        v = json.loads(window.MY.alterView(self._o))
        self.art.html = v["art"]
        self.say.text = v["say"]
        self.say.role = ["alp-say"] if v["enough"] else ["alp-say", "short"]
        if self.o["mode"] == "flat":
            for c in self.areas.get_components():
                getattr(c, "show_found")(found.get(getattr(c, "item")["key"], ""))
        self.out_part.visible = bool(v["any"] and (v["seams"] or v["cant"]))
        self.seams.items = v["seams"]
        self.cant.items, self.panels.items, self.order.items, self.care.items = v["cant"], v["panels"], v["order"], v["care"]
        self.cant_part.visible, self.panels_part.visible = bool(v["cant"]), bool(v["panels"])
        self.order_part.visible, self.care_part.visible = bool(v["order"]), bool(v["care"])
        self.guide_button.visible = self.sheet_button.visible = bool(v["seams"])

    @handle("guide_button", "click")
    def guide_button_click(self, **event_args):
        window.MY.alterPrintGuide(self._o)

    @handle("sheet_button", "click")
    def sheet_button_click(self, **event_args):
        window.MY.alterPrintSheet(self._o, dict(KINDS)[self.o["kind"]])
