"""Blogger kit: a free pattern for somebody who writes about sewing, and a code for their readers.

A member asks (kit_apply), an admin says yes (admin_kit) and only then a code exists. The code opens #kit/<code>: the
blog's design at a standard size (never the blogger's own measurements) and one copy-shop PDF of that pattern for every
reader who signs in. The blogger can end the code at any time; readers who already used it keep their file.
Counting: kits.used is the number of different accounts that used the code, without the blogger's own.
"""
import re
import secrets

import anvil.server
import anvil.tables as tables
from anvil.tables import app_tables

from . import Projects
from . import common as C

LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"   # no 0/O, 1/I/L: people type these from a page
CAP = 500            # readers for one code
MOST_ASKS = 3        # open or waiting requests for one member
URL_RE = re.compile(r"^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(/[^\s\"'<>]{0,200})?$")


def _new_code():
    """12 characters of 31: about 60 bits, so guessing is hopeless even without the limit on tries."""
    return "-".join("".join(secrets.choice(LETTERS) for _ in range(4)) for _ in range(3))


def _tidy(code):
    s = re.sub(r"[^A-Z0-9]", "", C.text(code, 40).upper())
    return "-".join(s[i:i + 4] for i in range(0, 12, 4)) if len(s) == 12 else ""


def clean_opts(value):
    """Design options from the browser: a few plain values under short names."""
    out = {}
    for k, v in (value.items() if isinstance(value, dict) else []):
        if isinstance(k, str) and re.match(r"^[a-zA-Z]{1,20}$", k) and len(out) < 20:
            if isinstance(v, bool) or not isinstance(v, (str, int, float)):
                continue
            out[k] = C.text(v, 20) if isinstance(v, str) else v
    return out


def _mine(r):
    return {"id": r.get_id(), "status": r["status"], "code": r["code"] or "", "blog": r["blog"], "url": r["url"], "about": r["about"], "pattern": r["pattern"],
            "opts": r["opts"] or {}, "cap": int(r["cap"] or 0), "used": int(r["used"] or 0), "left": int(r["owner_left"] or 0), "note": r["admin_note"] or "",
            "created": C.iso(r["created"]), "ended": C.iso(r["ended"])}


@anvil.server.callable(require_user=True)
def my_kits():
    me = C.require_user()
    return {"kits": [_mine(r) for r in app_tables.kits.search(tables.order_by("created", ascending=False), owner=me)]}


@anvil.server.callable(require_user=True)
@tables.in_transaction
def kit_apply(blog, url, about, pattern, opts=None):
    me = C.require_user()
    blog, url, about = C.text(blog, 80), C.text(url, 240), C.text(about, 800, multiline=True)
    if len(blog) < 2:
        return C.fail("What is your blog or channel called?")
    if not URL_RE.match(url):
        return C.fail("Please give its full address, starting with https://")
    if len(about) < 10:
        return C.fail("Say in a sentence or two what you would like to write.")
    if pattern not in Projects.PATTERNS or pattern == "custom":
        return C.fail("Choose one of the patterns.")
    me["last_seen"] = C.now()   # a write on the member's own row, so two requests at once are counted one after the other
    if len([r for r in app_tables.kits.search(owner=me) if r["status"] in ("asked", "open")]) >= MOST_ASKS:
        return C.fail("You already have %d requests or codes. End one first." % MOST_ASKS)
    r = app_tables.kits.add_row(owner=me, code="", status="asked", blog=blog, url=url, about=about, pattern=pattern, opts=clean_opts(opts), cap=CAP, used=0,
                                owner_left=0, admin_note="", created=C.now())
    return C.ok(kit=_mine(r))


@anvil.server.callable(require_user=True)
def kit_end(kit_id):
    """The blogger ends the code (or takes the request back). It can't be opened again: ask for a new one."""
    me = C.require_user()
    r = C.row_by_id(app_tables.kits, kit_id)
    if r is None or r["owner"] != me:
        return C.fail("That code isn't yours.")
    if r["status"] in ("asked", "open"):
        r.update(status="ended", ended=C.now())
    return C.ok(kit=_mine(r))


def _open_kit(code):
    code = _tidy(code)
    r = app_tables.kits.get(code=code) if code else None
    return r if r is not None and r["status"] == "open" else None


CLOSED = "This code isn't open. It may have a typing mistake, or the blog has ended it."


@anvil.server.callable
def kit_page(code):
    """What a reader sees before signing in: the blog's name and address, the pattern and its design. No sizes, no names."""
    if C.rate_limited("kit_page", 20, 600):
        return C.fail("That's a lot of codes in a few minutes. Please wait a little.")
    r = _open_kit(code)
    if r is None:
        return C.fail(CLOSED)
    me = C.me()
    use = app_tables.kit_uses.get(kit=r, user=me) if me is not None else None
    full = int(r["used"] or 0) >= int(r["cap"] or 0)
    return C.ok(kit={"code": r["code"], "blog": r["blog"], "url": r["url"], "pattern": r["pattern"], "opts": r["opts"] or {}, "full": full,
                     "mine": me is not None and r["owner"] == me, "used": use is not None, "left": int(use["left"] or 0) if use is not None else 0})


@anvil.server.callable(require_user=True)
@tables.in_transaction
def kit_use(code):
    """A reader takes the pattern: one copy-shop file for this account. A second click changes nothing."""
    me = C.require_user()
    if C.rate_limited("kit_use", 20, 600):
        return C.fail("That's a lot of codes in a few minutes. Please wait a little.")
    r = _open_kit(code)
    if r is None:
        return C.fail(CLOSED)
    if r["owner"] == me:
        return C.fail("This is your own code. Your free file is on your blogger page.")
    use = app_tables.kit_uses.get(kit=r, user=me)
    if use is None:
        if int(r["used"] or 0) >= int(r["cap"] or 0):
            return C.fail("Every free file of this code has been taken. The pattern itself is still free to draft and print at home.")
        r["used"] = int(r["used"] or 0) + 1   # writing the code's row makes two readers at once wait for each other
        use = app_tables.kit_uses.add_row(kit=r, user=me, left=1, created=C.now())
    return C.ok(left=int(use["left"] or 0), pattern=r["pattern"], opts=r["opts"] or {})


# ---------------------------------------------------------------------------- the free file, used by CopyShop.py
def pass_for(user, pid):
    """A free copy-shop file this member still has for the pattern of their own garment `pid`: (table, row id) or None."""
    pr = app_tables.projects.get(pid=pid) if isinstance(pid, str) and pid else None
    if pr is None or pr["owner"] != user:
        return None
    for r in app_tables.kits.search(owner=user, status="open", pattern=pr["pattern"]):
        if int(r["owner_left"] or 0) > 0:
            return ("kits", r.get_id())
    for u in app_tables.kit_uses.search(user=user):
        if int(u["left"] or 0) > 0 and u["kit"] is not None and u["kit"]["pattern"] == pr["pattern"]:
            return ("kit_uses", u.get_id())
    return None


@tables.in_transaction
def spend(pass_):
    table, row_id = pass_
    r = C.row_by_id(getattr(app_tables, table), row_id)
    col = "owner_left" if table == "kits" else "left"
    if r is None or int(r[col] or 0) < 1:
        return False
    r[col] = int(r[col]) - 1
    return True


@anvil.server.callable(require_user=True)
def my_passes():
    """Patterns this member can still get one free copy-shop file of."""
    me = C.require_user()
    out = [r["pattern"] for r in app_tables.kits.search(owner=me, status="open") if int(r["owner_left"] or 0) > 0]
    out += [u["kit"]["pattern"] for u in app_tables.kit_uses.search(user=me) if int(u["left"] or 0) > 0 and u["kit"] is not None]
    return {"patterns": sorted(set(out))}


# ---------------------------------------------------------------------------- admin
def waiting():
    return len(app_tables.kits.search(status="asked"))


@anvil.server.callable(require_user=True)
def admin_kits():
    C.require_admin()
    rows = [dict(_mine(r), who=(r["owner"]["email"] if r["owner"] is not None else "")) for r in app_tables.kits.search(tables.order_by("created", ascending=False))]
    return {"kits": sorted(rows, key=lambda k: k["status"] != "asked")}


@anvil.server.callable(require_user=True)
@tables.in_transaction
def admin_kit(kit_id, action, note=""):
    """yes: make the code and give the blogger one file; no: refuse with a note; end: stop an open code."""
    C.require_admin()
    r = C.row_by_id(app_tables.kits, kit_id)
    if r is None:
        return C.fail("That request no longer exists.")
    note = C.text(note, 400)
    if action == "yes" and r["status"] == "asked":
        code = _new_code()
        while app_tables.kits.get(code=code) is not None:
            code = _new_code()
        r.update(status="open", code=code, owner_left=1, admin_note=note, reviewed=C.now())
    elif action == "no" and r["status"] == "asked":
        r.update(status="refused", admin_note=note, reviewed=C.now())
    elif action == "end" and r["status"] == "open":
        r.update(status="ended", admin_note=note, ended=C.now())
    else:
        return C.fail("Somebody already decided on this one. Reload the page.")
    return C.ok(kit=_mine(r))
