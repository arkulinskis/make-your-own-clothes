"""Fit proof gallery: real people in garments they sewed from their own pattern.

Nothing is shown until an admin has looked at it, and nothing is made up: with no proofs the page says so. The browser
crops and covers the photo before it is sent (theme/assets/my-proof.js); here it is checked, stripped of everything that
is not picture (place, camera, thumbnail) and kept in the row. The size shown is a 10 cm range worked out from the
member's own saved garment, or the numbers if they chose that; the browser never decides what is shown.
The photo is served by /_/api/proof/<key> only while the proof is live, checked on every request.
"""
import base64
import secrets

import anvil
import anvil.server
import anvil.tables as tables
from anvil.tables import app_tables

from . import Kits
from . import Projects
from . import common as C

SHOWN = ("height", "chest", "waist", "hip")
FITS = {"yes", "changes", "no"}
REASONS = {"me", "face", "false", "other"}
MAX_PHOTO = 1500000
MOST = 20   # proofs for one member


def clean_jpeg(data):
    """A JPEG without its APP and comment segments (GPS, camera, thumbnail). ValueError when it isn't one we can read."""
    if len(data) > MAX_PHOTO or data[:2] != b"\xff\xd8":
        raise ValueError("not a photo")
    out, i, size = bytearray(b"\xff\xd8"), 2, None
    while True:
        if i + 4 > len(data) or data[i] != 0xFF:
            raise ValueError("broken photo")
        kind = data[i + 1]
        if kind == 0xFF:
            i += 1
            continue
        n = int.from_bytes(data[i + 2:i + 4], "big")
        if n < 2 or i + 2 + n > len(data):
            raise ValueError("broken photo")
        if kind in (0xC0, 0xC1, 0xC2):
            size = (int.from_bytes(data[i + 7:i + 9], "big"), int.from_bytes(data[i + 5:i + 7], "big"))
        if not (0xE0 <= kind <= 0xEF or kind == 0xFE):
            out += data[i:i + 2 + n]
        i += 2 + n
        if kind == 0xDA:   # the picture itself follows, up to the end mark
            end = data.rfind(b"\xff\xd9")
            if end < i:
                raise ValueError("broken photo")
            out += data[i:end + 2]
            break
    if size is None or not (200 <= size[0] <= 2400 and 200 <= size[1] <= 2400):
        raise ValueError("wrong size")
    return bytes(out)


def _sizes(data, exact):
    """What may be shown of the wearer's size, from their own garment."""
    m = data.get("m")
    if not isinstance(m, dict) or not m:
        return {"size": data.get("size") if data.get("size") in Projects.SIZE_NAMES else "M"}
    out = {}
    for k in SHOWN:
        try:
            v = float(m.get(k))
        except (TypeError, ValueError):
            continue
        out[k] = [round(v, 1)] if exact else [int(v // 10) * 10, int(v // 10) * 10 + 10]
    return {"m": out}


def _public(r, me=None):
    mine = me is not None and r["owner"] == me
    d = {"key": r["key"], "pattern": r["pattern"], "opts": r["opts"] or {}, "fabric": r["fabric"], "sizes": r["sizes"] or {}, "fits": r["fits"],
         "notes": r["notes"] or "", "wrong": r["wrong"] or "", "by": C.name_of(r["owner"]), "created": C.iso(r["created"]), "mine": mine}
    if mine:
        d.update(status=r["status"], admin_note=r["admin_note"] or "")
    return d


@anvil.server.callable
def list_proofs(pattern=None):
    """The gallery: live proofs, and the member's own in any state."""
    me = C.me()
    rows = list(app_tables.proofs.search(tables.order_by("created", ascending=False), status="live"))
    mine = list(app_tables.proofs.search(tables.order_by("created", ascending=False), owner=me)) if me is not None else []
    live = [_public(r) for r in rows if not isinstance(pattern, str) or r["pattern"] == pattern]
    return {"proofs": live[:60], "total": len(rows), "mine": [_public(r, me) for r in mine]}


@anvil.server.callable(require_user=True)
@tables.in_transaction
def add_proof(pid, photo, fits, notes, wrong, exact, consent):
    """photo: the JPEG as a data address, already cropped and covered in the browser. Waits for an admin."""
    me = C.require_user()
    if consent is not True:
        return C.fail("Please confirm that you want this shown.")
    pr = app_tables.projects.get(pid=pid) if isinstance(pid, str) else None
    if pr is None or pr["owner"] != me:
        return C.fail("Choose one of your own garments.")
    if pr["pattern"] == "custom":
        return C.fail("The gallery is for garments drafted here. This one started from your own pattern.")
    if fits not in FITS:
        return C.fail("Say how it fits.")
    notes, wrong = C.text(notes, 600, multiline=True), C.text(wrong, 600, multiline=True)
    if len(notes) < 10:
        return C.fail("Write a sentence about how it fits, so it helps the next person.")
    if fits != "yes" and len(wrong) < 5:
        return C.fail("Say what didn't fit: that is the most useful part.")
    if C.rate_limited("add_proof", 10, 3600):
        return C.fail("That's a lot of photos in one hour. Please try again later.")
    head = "data:image/jpeg;base64,"
    if not isinstance(photo, str) or not photo.startswith(head) or len(photo) > MAX_PHOTO * 1.4:
        return C.fail("That photo couldn't be read. Try another one.")
    try:
        jpeg = clean_jpeg(base64.b64decode(photo[len(head):], validate=True))
    except ValueError:
        return C.fail("That photo couldn't be read. Try another one.")
    me["last_seen"] = C.now()   # a write on the member's own row, so two uploads at once are counted one after the other
    if len(app_tables.proofs.search(owner=me)) >= MOST:
        return C.fail("You have %d proofs here. Take one back first." % MOST)
    data = pr["data"] or {}
    r = app_tables.proofs.add_row(owner=me, key=secrets.token_urlsafe(12), pattern=pr["pattern"], opts=Kits.clean_opts(data.get("opts")), fabric=C.text(data.get("fabric"), 40),
                                  sizes=_sizes(data, exact is True), exact=exact is True, fits=fits, notes=notes, wrong=wrong,
                                  photo=anvil.BlobMedia("image/jpeg", jpeg, name="proof.jpg"), status="waiting", admin_note="", consent=C.now(), created=C.now())
    return C.ok(proof=_public(r, me))


def _by_key(key):
    return app_tables.proofs.get(key=key) if isinstance(key, str) and key else None


@anvil.server.callable(require_user=True)
def delete_proof(key):
    """The member takes a proof back: the row, the photo and its reports are gone at once."""
    me = C.require_user()
    r = _by_key(key)
    if r is None or r["owner"] != me:
        return C.fail("That proof isn't yours.")
    for x in app_tables.proof_reports.search(proof=r):
        x.delete()
    r.delete()
    return C.ok()


@anvil.server.callable
def report_proof(key, reason, note=""):
    """Anybody may report, signed in or not. "It's me" hides the photo at once; an admin then looks at it."""
    if reason not in REASONS:
        return C.fail("Say what is wrong with it.")
    if C.rate_limited("report_proof", 5, 3600):
        return C.fail("You have sent several reports. An admin will look at them.")
    r = _by_key(key)
    if r is None or r["status"] != "live":
        return C.fail("That photo is no longer shown.")
    app_tables.proof_reports.add_row(proof=r, reporter=C.me(), reason=reason, note=C.text(note, 400, multiline=True), done=False, created=C.now())
    if reason == "me":
        r["status"] = "hidden"
    return C.ok(hidden=reason == "me")


@anvil.server.callable(require_user=True)
def proof_photo(key):
    """The photo as a data address for its owner or an admin, whatever its state (the gallery uses the web address)."""
    me = C.require_user()
    r = _by_key(key)
    if r is None or r["photo"] is None or not (r["owner"] == me or C.is_admin(me)):
        return C.fail("That photo isn't here.")
    return C.ok(src="data:image/jpeg;base64," + base64.b64encode(r["photo"].get_bytes()).decode("ascii"))


@anvil.server.http_endpoint("/proof/:key", methods=["GET"])
def proof_image(key, **params):
    r = _by_key(key)
    if r is None or r["status"] != "live" or r["photo"] is None:
        return anvil.server.HttpResponse(404, "Not shown")
    res = anvil.server.HttpResponse(200, anvil.BlobMedia("image/jpeg", r["photo"].get_bytes(), name="proof.jpg"))
    res.headers["Cache-Control"] = "no-store"   # taken back means gone, not kept by a cache
    res.headers["X-Content-Type-Options"] = "nosniff"
    return res


# ---------------------------------------------------------------------------- admin
def waiting():
    return len(app_tables.proofs.search(status="waiting")) + len(app_tables.proof_reports.search(done=False))


@anvil.server.callable(require_user=True)
def admin_proofs():
    C.require_admin()
    order = {"waiting": 0, "hidden": 1, "live": 2, "refused": 3}
    out = []
    for r in app_tables.proofs.search(tables.order_by("created", ascending=False)):
        reports = [{"reason": x["reason"], "note": x["note"] or ""} for x in app_tables.proof_reports.search(proof=r, done=False)]
        out.append(dict(_public(r), status=r["status"], admin_note=r["admin_note"] or "", reports=reports))
    out.sort(key=lambda p: (0 if p["reports"] else 1, order.get(p["status"], 9)))
    return {"proofs": out[:200]}


@anvil.server.callable(require_user=True)
def admin_proof(key, action, note=""):
    """show: publish (or bring back); hide: take it out of sight; no: refuse with a note the member can read."""
    C.require_admin()
    r = _by_key(key)
    if r is None:
        return C.fail("The member has taken this proof back.")
    status = {"show": "live", "hide": "hidden", "no": "refused"}.get(action)
    if status is None:
        return C.fail("Choose what to do with it.")
    r.update(status=status, admin_note=C.text(note, 400), reviewed=C.now())
    for x in app_tables.proof_reports.search(proof=r, done=False):
        x["done"] = True
    return C.ok(status=status)
