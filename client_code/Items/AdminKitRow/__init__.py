from anvil import *

from ._anvil_designer import AdminKitRowTemplate
from ... import my, state

STATUS = {"asked": "Waiting", "open": "Open", "refused": "Refused", "ended": "Ended"}


class AdminKitRow(AdminKitRowTemplate):
    """Admin, Codes: a blogger's request, or a code with its count. Raises "x-changed"."""

    def __init__(self, **properties):
        super().__init__(**properties)
        k = self.item
        self.status.text = STATUS[k["status"]]
        self.status.role = ["badge", {"asked": "badge-warn", "open": "badge-good"}.get(k["status"], "badge")]
        self.blog.text, self.url.text, self.who.text, self.about.text = k["blog"], k["url"], k["who"], k["about"]
        state.set_attr(self.url_link, "href", k["url"])
        name = {x["key"]: x["name"] for x in my.patterns()}.get(k["pattern"], "")
        self.facts.text = name + ((" · code %s · used by %s of %d" % (k["code"], state.plural(k["used"], "account"), k["cap"])) if k["code"] else "")
        asked = k["status"] == "asked"
        self.yes_button.visible = self.no_button.visible = asked
        self.end_button.visible = k["status"] == "open"
        self.note_part.visible = asked or k["status"] == "open"
        self.note_box.text = k["note"]

    def _do(self, action):
        if state.call("admin_kit", self.item["id"], action, self.note_box.text or "") and self.parent is not None:
            self.parent.raise_event("x-changed")

    @handle("yes_button", "click")
    def yes_button_click(self, **event_args):
        self._do("yes")

    @handle("no_button", "click")
    def no_button_click(self, **event_args):
        self._do("no")

    @handle("end_button", "click")
    def end_button_click(self, **event_args):
        self._do("end")
