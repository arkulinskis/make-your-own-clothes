"""Projects: a garment someone is making (pattern + measurements + hand edits + fabric + progress).

The browser does all the drafting and drawing; the server keeps each project as one JSON object (`data`)
plus a few columns to list and sort by. Guests keep projects in their browser; members' projects live here
and can be shared in the Showroom, admired ("a tip of the hat") and copied by others.
"""
import json
import re

import anvil.server
from anvil.tables import app_tables
import anvil.tables as tables

from . import common as C
from . import DemoData
from . import Lifetime

MAX_BYTES = 300000
PID_RE = re.compile(r"^p[0-9a-f]{8,40}$")
PATTERNS = {"tee", "shirt", "waistcoat", "jacket", "aline", "circle", "trousers", "shift", "kimono", "tote", "block", "custom"}
STATUSES = {"drafting", "cutting", "sewing", "done"}
KEYS = ["pid", "code", "title", "pattern", "figure", "size", "m", "opts", "edits", "extraSeams", "places", "fabric", "cloth", "sa",
        "progress", "status", "notes", "custom", "created", "updated", "layout", "fit", "like", "mock", "made_for", "from_pid"]
# what somebody else may see of a garment: a new key stays private until it is listed here on purpose
PUBLIC_KEYS = {"pid", "code", "title", "pattern", "figure", "size", "opts", "edits", "extraSeams", "places", "fabric", "cloth", "sa", "progress", "status",
               "custom", "created", "updated", "layout"}


def _clean(p):
    """The browser's project dict -> (data, error)."""
    if not isinstance(p, dict):
        return None, "That project couldn't be read."
    pid = C.text(p.get("pid"), 42)
    if not PID_RE.match(pid):
        return None, "That project has no valid id."
    data = {k: p[k] for k in KEYS if k in p}
    data["pid"] = pid
    data["code"] = C.text(p.get("code"), 60) or "Untitled"
    data["title"] = C.text(p.get("title"), 80) or "My garment"
    data["pattern"] = p.get("pattern") if p.get("pattern") in PATTERNS else "custom"
    data["status"] = p.get("status") if p.get("status") in STATUSES else "drafting"
    data["notes"] = C.text(p.get("notes"), 4000, multiline=True)
    data["fabric"] = C.text(p.get("fabric"), 40)
    data["fit"] = _clean_fit(p.get("fit"))
    like = p.get("like")  # flat measurements of a favourite garment, in cm (private, see public_data)
    data["mock"] = _clean_mock(p.get("mock"))
    data["made_for"] = C.text(p.get("made_for"), 60)   # whose measurements: only ever shown to the owner
    data["from_pid"] = C.text(p.get("from_pid"), 42)
    data["like"] = {k: float(v) for k, v in like.items() if k in LIKE_KEYS and isinstance(v, (int, float)) and 0 < v < 300} if isinstance(like, dict) else {}
    try:
        size = len(json.dumps(data))
    except (TypeError, ValueError):
        return None, "That project has something in it that can't be saved."
    if size > MAX_BYTES:
        return None, "This project is too large to save (traced photos stay in your browser). Try simplifying imported pieces."
    return data, None


def _clean_mock(mock):
    """Paper mock-ups already tried (theme/assets/my-mock.js): {part: ISO time}. Private, like the fit changes."""
    return {k: C.text(v, 30) for k, v in mock.items() if k in ("sleeve", "collar", "crotch", "bust")} if isinstance(mock, dict) else {}


def _clean_fit(fit):
    """Fit changes typed from a test garment (theme/assets/my-fit.js): at most 40, plain values only."""
    out = []
    for f in (fit if isinstance(fit, list) else [])[:40]:
        if not isinstance(f, dict) or not isinstance(f.get("effect"), dict):
            continue
        eff, clean = f["effect"], {}
        if isinstance(eff.get("m"), dict):
            m = {k: float(v) for k, v in eff["m"].items() if k in FIT_KEYS and isinstance(v, (int, float)) and abs(v) <= 60}
            if m:
                clean["m"] = m
        if isinstance(eff.get("hem"), dict) and eff["hem"].get("part") in ("body", "sleeve", "leg"):
            cm = eff["hem"].get("cm")
            if isinstance(cm, (int, float)) and abs(cm) <= 30:
                clean["hem"] = {"part": eff["hem"]["part"], "cm": float(cm)}
        if not clean:
            continue
        out.append({"id": C.text(f.get("id"), 30), "text": C.text(f.get("text"), 200), "explain": C.text(f.get("explain"), 300),
                    "kind": C.text(f.get("kind"), 10), "where": C.text(f.get("where"), 20), "on": f.get("on") is not False,
                    "cm": float(f["cm"]) if isinstance(f.get("cm"), (int, float)) else 0.0, "effect": clean})
    return out


LIKE_KEYS = {"chest", "waist", "hip", "shoulder", "length", "sleeve", "bicep", "thigh", "rise", "inside"}
FIT_KEYS = {"chest", "waist", "hip", "neck", "shoulder", "bicep", "wrist", "thigh", "rise", "backLen"}


# chest / bust per standard size (same table as the browser's MY.SIZES), to stand in for private measurements
SIZE_CHEST = {"straight": [86, 92, 98, 104, 112, 120], "curvy": [80, 86, 92, 98, 106, 114]}
SIZE_NAMES = ["XS", "S", "M", "L", "XL", "XXL"]


def public_data(data):
    """What other people may see of a garment: never the owner's body measurements.
    A made-to-measure garment is shown at the nearest standard size instead. Two more things would give the
    measurements away, so they stay private: a piece redrawn with points added or removed is stored whole, at the
    owner's own size (small moves are stored as offsets and are shown), and notes are the owner's fitting diary."""
    d = {k: v for k, v in (data or {}).items() if k in PUBLIC_KEYS}
    edits: dict = d.get("edits") or {}
    whole = [k for k, e in edits.items() if not (isinstance(e, dict) and e.get("mode") == "offset")]
    if whole and d.get("pattern") != "custom":
        d["edits"] = {k: e for k, e in edits.items() if k not in whole}
        d["extraSeams"] = [s for s in (d.get("extraSeams") or []) if isinstance(s, dict)
                           and not any(str(s.get(side) or "").split(".")[0] in whole for side in ("a", "b"))]
        d["private_edits"] = len(whole)
    d["notes"] = ""
    m = (data or {}).get("m")
    if isinstance(m, dict) and m:
        chests = SIZE_CHEST.get(d.get("figure"), SIZE_CHEST["straight"])
        try:
            chest = float(m.get("chest"))
            i = min(range(len(chests)), key=lambda k: abs(chests[k] - chest))
        except (TypeError, ValueError):
            i = 2
        d["size"] = SIZE_NAMES[i]
        d["sized_for_owner"] = True
    d["m"] = None
    d["fit"] = []  # fit changes from the owner's test garment say something about their body too
    return d


def _meta(r, me, with_data=True):
    owner = r["owner"]
    d = {"pid": r["pid"], "code": r["code"], "title": r["title"], "pattern": r["pattern"], "fabric": r["fabric"],
         "status": r["status"], "shared": bool(r["shared"]), "admired": int(r["admired"] or 0),
         "updated": C.iso(r["updated"]), "created": C.iso(r["created"]), "owner": C.name_of(owner),
         "mine": me is not None and owner == me, "demo": bool(r["is_demo"])}
    if with_data:
        d["data"] = (r["data"] or {}) if d["mine"] else public_data(r["data"])
        if r["is_demo"] and not d["mine"]:
            d["data"]["notes"] = (r["data"] or {}).get("notes") or ""   # the shop's own example garments
    return d


def _mine(pid, me):
    if not isinstance(pid, str):
        return None
    r = app_tables.projects.get(pid=pid)
    return r if r is not None and r["owner"] == me else None


@anvil.server.callable(require_user=True)
def list_projects():
    me = C.require_user()
    rows = app_tables.projects.search(tables.order_by("updated", ascending=False), owner=me)
    return {"projects": [dict(_meta(r, me)["data"], pid=r["pid"], shared=bool(r["shared"]), admired=int(r["admired"] or 0)) for r in rows]}


@anvil.server.callable
def get_project(pid):
    """Your own project, or anyone's shared one (read-only)."""
    me = C.me()
    r = app_tables.projects.get(pid=pid) if isinstance(pid, str) else None
    if r is None or not (r["shared"] or (me is not None and r["owner"] == me)):
        return C.fail("That project isn't here, or it's private.")
    m = _meta(r, me)
    admired = me is not None and app_tables.admires.get(user=me, project=r) is not None
    project = dict(m["data"], pid=r["pid"], shared=bool(r["shared"]))
    return C.ok(project=project, mine=m["mine"], owner=m["owner"], admired=m["admired"], admired_by_me=admired)


@anvil.server.callable(require_user=True)
@tables.in_transaction
def save_project(p):
    me = C.require_user()
    data, err = _clean(p)
    if err:
        return C.fail(err)
    if C.rate_limited("save_project", 900, 3600):
        return C.fail("That's a lot of saving in one hour. Your work is still in this browser; try again shortly.")
    r = app_tables.projects.get(pid=data["pid"])
    if r is not None and r["owner"] != me:
        return C.fail("That project belongs to someone else. Make a copy instead.")
    now = C.now()
    cols = dict(code=data["code"], title=data["title"], pattern=data["pattern"], fabric=data["fabric"], status=data["status"], data=data, updated=now)
    if r is None:
        if len(app_tables.projects.search(owner=me)) >= 200:
            return C.fail("Your wardrobe is full (200 projects). Delete one to make room.")
        r = app_tables.projects.add_row(owner=me, pid=data["pid"], shared=False, admired=0, created=now, is_demo=False, **cols)
    else:
        r.update(**cols)
    return C.ok(project=_meta(r, me, with_data=False))


@anvil.server.callable(require_user=True)
def delete_project(pid):
    me = C.require_user()
    r = _mine(pid, me)
    if r is None:
        return C.ok()
    for a in app_tables.admires.search(project=r):
        a.delete()
    for c in app_tables.commissions.search(project=r):
        c["project"] = None
    r.delete()
    return C.ok()


@anvil.server.callable(require_user=True)
def share_project(pid, flag):
    me = C.require_user()
    r = _mine(pid, me)
    if r is None:
        return C.fail("You can only share your own projects.")
    r["shared"] = bool(flag)
    return C.ok(shared=bool(flag))


@anvil.server.callable
def showroom(sort="admired"):
    """Shared projects for the Showroom (demo ones included)."""
    DemoData.ensure_loaded()
    me = C.me()
    rows = list(app_tables.projects.search(shared=True))
    if sort == "new":
        rows.sort(key=lambda r: r["updated"] or r["created"], reverse=True)
    else:
        rows.sort(key=lambda r: (int(r["admired"] or 0), r["updated"] or r["created"]), reverse=True)
    mine = set()
    if me is not None:
        mine = {a["project"].get_id() for a in app_tables.admires.search(user=me) if a["project"] is not None}
    out = []
    for r in rows[:60]:
        m = _meta(r, me)
        m["admired_by_me"] = r.get_id() in mine
        out.append(m)
    return {"projects": out, "total": len(rows)}


@anvil.server.callable(require_user=True)
@tables.in_transaction
def admire(pid):
    """Tip your hat to a shared project (again to take it back)."""
    me = C.require_user()
    r = app_tables.projects.get(pid=pid) if isinstance(pid, str) else None
    if r is None or not r["shared"]:
        return C.fail("That project isn't in the Showroom.")
    if r["owner"] == me:
        return C.fail("A gentleman never tips his hat to himself.")
    a = app_tables.admires.get(user=me, project=r)
    if a is None:
        app_tables.admires.add_row(user=me, project=r, created=C.now(), is_demo=False)
    else:
        a.delete()
    r["admired"] = len(app_tables.admires.search(project=r))
    return C.ok(admired=r["admired"], admired_by_me=a is None)


@anvil.server.callable(require_user=True)
def clone_project(pid, new_pid, new_code):
    """Copy a shared project (or your own) into your wardrobe, with a fresh id from the browser."""
    me = C.require_user()
    r = app_tables.projects.get(pid=pid) if isinstance(pid, str) else None
    if r is None or not (r["shared"] or r["owner"] == me):
        return C.fail("That project can't be copied.")
    data = dict(r["data"] or {}) if r["owner"] == me else public_data(r["data"])
    data.pop("mock", None)   # paper already tried belongs to the garment it was tried for
    data.update(pid=new_pid, code=C.text(new_code, 60) or data.get("code"), status="drafting", progress={"done": []}, shared=False)
    data["notes"] = ("Copied from %s by %s. " % (r["code"], C.name_of(r["owner"]))) + (data.get("notes") or "")
    return save_project(data)


@anvil.server.callable(require_user=True)
def import_projects(items):
    """Move projects made before signing in (kept in the browser) into the account."""
    me = C.require_user()
    if not isinstance(items, list):
        return C.fail("Nothing to import.")
    done, skipped = 0, 0
    for p in items[:25]:
        data, err = _clean(p)
        if err:
            skipped += 1
            continue
        r = app_tables.projects.get(pid=data["pid"])
        if r is not None and r["owner"] != me:
            skipped += 1
            continue
        res = save_project(data)
        if res.get("ok"):
            done += 1
        else:
            skipped += 1
    return C.ok(imported=done, skipped=skipped)


# ---------------------------------------------------------------------------- measurements
FIELDS = ["height", "chest", "waist", "hip", "neck", "shoulder", "backLen", "armLen", "bicep", "wrist", "inseam", "rise", "thigh"]


def clean_dossier(d):
    if not isinstance(d, dict) or not isinstance(d.get("m"), dict):
        return None
    m = {}
    for k in FIELDS:
        try:
            v = float(d["m"].get(k))
        except (TypeError, ValueError):
            return None
        if not (5 <= v <= 250):
            return None
        m[k] = round(v, 1)
    return {"figure": "curvy" if d.get("figure") == "curvy" else "straight", "size": C.text(d.get("size"), 10) or "custom", "m": m}


@anvil.server.callable(require_user=True)
def get_measurements():
    me = C.require_user()
    return {"dossier": me["measurements"], "units": me["units"] or "cm"}


MOST_DATES = 60   # dated measurements kept for one person


def _log(me, person, d, before=None):
    """Keep today's measurements under today's date (one set a day). Call it inside the transaction that also writes the
    member's or the person's own row: that write is what makes two simultaneous saves wait for each other."""
    rows = list(app_tables.measure_log.search(tables.order_by("created", ascending=False), owner=me, person=person))
    now = C.now()
    if not rows and before and before.get("m") and before["m"] != d["m"]:   # measurements from before dates were kept
        app_tables.measure_log.add_row(owner=me, person=person, day="", data=before, created=now)
    day = now.date().isoformat()
    today = next((r for r in rows if r["day"] == day), None)
    if today is not None:
        today.update(data=d, created=now)
    elif not rows or (rows[0]["data"] or {}).get("m") != d["m"]:
        app_tables.measure_log.add_row(owner=me, person=person, day=day, data=d, created=now)
        for old in rows[MOST_DATES - 1:]:
            old.delete()


@anvil.server.callable(require_user=True)
def list_measure_log(person_id=None):
    """The dated measurements of the member (person_id None) or of one person they sew for, newest first."""
    me = C.require_user()
    person = None
    if person_id is not None:
        person = _my_person(me, person_id)
        if person is None:
            return C.fail("That person isn't in your list any more.")
    rows = app_tables.measure_log.search(tables.order_by("created", ascending=False), owner=me, person=person)
    return C.ok(rows=[{"id": r.get_id(), "day": r["day"], "dossier": r["data"]} for r in rows])


@anvil.server.callable(require_user=True)
def delete_measure_log(row_id):
    me = C.require_user()
    r = C.row_by_id(app_tables.measure_log, row_id)
    if r is None or r["owner"] != me:
        return C.fail("That date isn't in your list any more.")
    r.delete()
    return C.ok()


@anvil.server.callable(require_user=True)
@tables.in_transaction
def save_measurements(dossier, units="cm"):
    me = C.require_user()
    d = clean_dossier(dossier)
    if d is None:
        return C.fail("Some measurements are missing or out of range.")
    _log(me, None, d, before=me["measurements"])
    me.update(measurements=d, units="in" if units == "in" else "cm")
    return C.ok(dossier=d)


# ---------------------------------------------------------------------------- the people a member sews for
FREE_PEOPLE, MOST_PEOPLE = 1, 40   # one other person is free; more come with lifetime access


def _person(r):
    return {"id": r.get_id(), "name": r["name"], "dossier": r["data"]}


def _my_person(me, person_id):
    r = app_tables.people.get_by_id(person_id) if isinstance(person_id, str) and person_id else None
    return r if r is not None and r["owner"] == me else None


@anvil.server.callable(require_user=True)
def list_people():
    me = C.require_user()
    return {"people": [_person(r) for r in app_tables.people.search(tables.order_by("created"), owner=me)]}


@anvil.server.callable(require_user=True)
@tables.in_transaction
def save_person(person_id, name, dossier):
    """Add (person_id None) or change one person's measurements. Only the member who added them ever sees them."""
    me = C.require_user()
    name = C.text(name, 40)
    d = clean_dossier(dossier)
    if not name:
        return C.fail("Please give a name.")
    if d is None:
        return C.fail("Some measurements are missing or out of range.")
    if person_id is not None:
        r = _my_person(me, person_id)
        if r is None:
            return C.fail("That person isn't in your list any more.")
        _log(me, r, d, before=r["data"])
        r.update(name=name, data=d, updated=C.now())
        return C.ok(person=_person(r))
    n = len(app_tables.people.search(owner=me))
    if n >= FREE_PEOPLE and not Lifetime.unlocked(me):
        return C.fail(Lifetime.LOCKED_MESSAGE)
    if n >= MOST_PEOPLE:
        return C.fail("You can keep up to %d people. Remove one first." % MOST_PEOPLE)
    r = app_tables.people.add_row(owner=me, name=name, data=d, created=C.now(), updated=C.now())
    _log(me, r, d)
    return C.ok(person=_person(r))


@anvil.server.callable(require_user=True)
def delete_person(person_id):
    me = C.require_user()
    r = _my_person(me, person_id)
    if r is None:
        return C.fail("That person isn't in your list any more.")
    for old in app_tables.measure_log.search(owner=me, person=r):
        old.delete()
    r.delete()
    return C.ok()


def counts():
    rows = app_tables.projects.search()
    return {"projects": len([r for r in rows if not r["is_demo"]]), "shared": len([r for r in rows if r["shared"] and not r["is_demo"]])}
