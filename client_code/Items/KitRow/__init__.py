from anvil import *
from anvil.js import window

from ._anvil_designer import KitRowTemplate
from ... import my, router, state

STATUS = {"asked": ("Waiting for the shop", "badge-warn"), "open": ("Open", "badge-good"), "refused": ("Not this time", "badge"), "ended": ("Ended", "badge")}


class KitRow(KitRowTemplate):
    """One request or code of a blogger. item = a row of my_kits. Raises "x-changed" when it is ended."""

    def __init__(self, **properties):
        super().__init__(**properties)
        k = self.item
        live = k["status"] == "open"
        word, role = STATUS[k["status"]]
        self.status.text, self.status.role = word, ["badge", role]
        names = {p["key"]: p["name"] for p in my.patterns()}
        self.blog.text, self.what.text = k["blog"], names.get(k["pattern"], "")
        self.code_part.visible = self.begin_button.visible = live
        self.code.text = k["code"]
        state.set_attr(self.page_link, "href", router.href("kit", k["code"]))
        self.count.visible = k["status"] in ("open", "ended") and bool(k["code"])
        self.count.text = "%s used it, of %d. %s" % (state.plural(k["used"], "account has", "accounts have"), k["cap"],
                                                     "Your own copy-shop file is still free." if k["left"] else "You have made your own free file.")
        self.note.text, self.note.visible = "From the shop: " + k["note"], bool(k["note"])
        self.end_button.visible = k["status"] in ("asked", "open")
        self.end_button.text = "End this code" if live else "Take the request back"

    @handle("copy_button", "click")
    def copy_button_click(self, **event_args):
        state.copy_text(window.location.origin + "/" + router.href("kit", self.item["code"]), "The link is copied.")

    @handle("begin_button", "click")
    def begin_button_click(self, **event_args):
        my.begin(self.item["pattern"], {"opts": self.item["opts"]} if self.item["opts"] else None)

    @handle("end_button", "click")
    def end_button_click(self, **event_args):
        live = self.item["status"] == "open"
        if live and not confirm("Nobody new can use it, and it can't be opened again. Readers who used it keep their file.", title="End this code?",
                                buttons=[("Keep it open", False), ("End it", True)], role="app-dialog"):
            return
        if state.call("kit_end", self.item["id"]) and self.parent is not None:
            self.parent.raise_event("x-changed")
