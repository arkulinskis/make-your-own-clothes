import json

from anvil import *
import anvil.server
from anvil.js import window

from ._anvil_designer import KitTemplate
from ... import my, router, state


class Kit(KitTemplate):
    """#kit/<code>: what a blog's readers see. The design in size M, and one press to take it (Kits.py). The blogger
    sees the same page, with pictures to download."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.k = {}
        self.said.visible = self.kit_part.visible = False
        self.code_box.text = args[0] if args else ""
        self.msg.text = "Type it as it is written in the article."
        if args:
            self._open(args[0])

    @handle("code_box", "pressed_enter")
    @handle("open_button", "click")
    def open_button_click(self, **event_args):
        if (self.code_box.text or "").strip():
            router.go("kit", self.code_box.text.strip())

    def _open(self, code):
        r = anvil.server.call("kit_page", code)
        if r.get("ok") is False:
            self.msg.text = r["error"]
            return
        self.k = r["kit"]
        k = self.k
        self.ask_part.visible, self.kit_part.visible = False, True
        name = {p["key"]: p["name"] for p in my.patterns()}[k["pattern"]]
        self.title.text, self.blog.text = name, k["blog"]
        state.set_attr(self.blog_link, "href", k["url"])
        pr = my.fresh(k["pattern"])
        pr.update(figure="straight", size="M", m=None)
        pr["opts"] = dict(pr["opts"], **k["opts"])
        self.pr = my.to_js(pr)
        rows = json.loads(window.MY.optRowsJson(self.pr))
        self.design.items = [[o["label"], o["word"]] for o in rows]
        self.pieces.html = my.thumb(pr, all_pieces=True)
        self.pics_part.visible = k["mine"]
        self._button()
        self.fit.load_project(self.pr)

    def _button(self):
        k = self.k
        self.take_button.text = "Begin it in my size" if k["used"] or k["mine"] else "Take the pattern"
        self.take_button.enabled = not k["full"] or k["used"] or k["mine"]
        self.said.visible = True
        self.said.text = "This is your own code. Readers see this page without the pictures." if k["mine"] else \
            ("Your copy-shop file is still free: Studio, Lay plan." if k["left"] else "You have already made your free file.") if k["used"] else \
            "Every free file of this code has been taken. You can still draft the pattern and print it at home, free." if k["full"] else \
            "One copy-shop file is free with this code. You need an account for it; printing at home is free either way."

    @handle("take_button", "click")
    def take_button_click(self, **event_args):
        k = self.k
        if not state.me():
            router.remember_after(router.href("kit", k["code"]))
            router.go("auth", "signup")
            return
        if not (k["used"] or k["mine"]):
            r = state.call("kit_use", k["code"])
            if not r:
                return
        my.begin(k["pattern"], {"opts": my.to_py(my.jget(self.pr, "opts", None))})

    def _picture(self, what, name):
        try:
            window.MY.kitPicture(self.pr, what, "%s, size M. Computed at %s, not a photo" % (self.title.text, window.location.host), name)
        except Exception as e:
            state.toast(str(getattr(e, "message", None) or e).replace("Error: ", ""), "error")

    @handle("pic3d_button", "click")
    def pic3d_button_click(self, **event_args):
        src = self.fit.snapshot()
        if not src:
            state.toast("The 3D picture isn't ready yet. Try again in a moment.", "error")
            return
        self._picture(src, "garment-3d.png")

    @handle("pieces_button", "click")
    def pieces_button_click(self, **event_args):
        self._picture("pieces", "pattern-pieces.png")
