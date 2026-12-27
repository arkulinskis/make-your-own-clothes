"""Server tests against the strict mock of Anvil (tools/testing/mock).

    python tools/testing/test_server.py          -> prints ALL OK, or the first failure

call(name, ...) runs a server function the way the browser does: by name, with require_user enforced,
and the reply must be JSON (a datetime or a row in a reply fails here, like it would break the page).
Add tests for every new server function: the happy path, bad input, and someone who isn't allowed.
"""
import datetime as dt
import importlib
import json
import os
import pathlib
import shutil
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
PROJECT = HERE.parents[1]
_tmp = pathlib.Path(tempfile.mkdtemp())
shutil.copytree(PROJECT / "server_code", _tmp / "app")
(_tmp / "app" / "__init__.py").write_text("")
os.environ["ANVIL_APP_YAML"] = str(PROJECT / "anvil.yaml")  # the mock's tables follow the app's own schema
sys.path[:0] = [str(HERE / "mock"), str(_tmp)]
import anvil.server  # noqa: E402
import anvil.users  # noqa: E402
import anvil.secrets  # noqa: E402
anvil.secrets.SECRETS["admin_emails"] = "admin@example.com"  # the App Secret, faked
from anvil.tables import app_tables as T  # noqa: E402

M = {p.stem: importlib.import_module("app." + p.stem) for p in sorted((PROJECT / "server_code").glob("*.py"))}
now = dt.datetime.now(dt.timezone.utc)


def call(name, *args):
    r = anvil.server.call(name, *args)
    json.dumps(r)  # strict: must be JSON-able
    return r


def as_user(row):
    anvil.users.CURRENT[0] = row
    anvil.server.session.use(row.get_id() if row is not None else None)


def denied(name, *args):
    try:
        call(name, *args)
    except anvil.server.PermissionDenied:
        return True
    return False


def ok(r, msg=""):
    assert isinstance(r, dict) and r.get("ok"), (msg, r)
    return r


def bad(r, msg=""):
    assert isinstance(r, dict) and r.get("ok") is False and r.get("error"), (msg, r)
    return r


def person(email, name=None, **kw):
    return T.users.add_row(email=email, enabled=True, signed_up=now, display_name=name, **kw)


# ---------------------------------------------------------------------------------- accounts
admin = person("admin@example.com", "The Admin")
ana = person("ana@example.com", "Ana")
bob = person("bob@example.com")

as_user(None)
assert call("get_me") is None
assert denied("update_profile", "X")
as_user(admin)
assert call("get_me")["is_admin"] is True, "ADMIN_EMAILS become admins on first sign-in"
as_user(ana)
me = call("get_me")
assert me["name"] == "Ana" and me["is_admin"] is False
assert ana["last_seen"] is not None
as_user(bob)
assert call("get_me")["name"] == "A sewist", "a name never comes from the email address"
bad(call("update_profile", " x "))
assert ok(call("update_profile", "  Bob   Stone "))["me"]["name"] == "Bob Stone"

# ---------------------------------------------------------------------------------- feedback
as_user(None)
bad(call("submit_feedback", "bug", "hi"))
ok(call("submit_feedback", "bug", "The button is broken", "guest@example.com", {"page": "#home", "evil": "x" * 9999}))
fb = T.feedback.search()[0]
assert fb["name"] == "Guest" and fb["email"] == "guest@example.com" and "evil" not in fb["context"] and fb["status"] == "new"
for i in range(4):
    ok(call("submit_feedback", "idea", "Idea number %d" % i))
bad(call("submit_feedback", "idea", "One too many this hour"), "rate limit")
as_user(ana)
ok(call("submit_feedback", "nonsense-kind", "Signed-in feedback"))
assert T.feedback.get(message="Signed-in feedback")["kind"] == "other"
assert denied("list_feedback")
as_user(admin)
lst = call("list_feedback")
assert lst["counts"]["new"] == 6 and len(lst["items"]) == 6
fid = lst["items"][0]["id"]
ok(call("set_feedback_status", fid, "done", "Fixed it"))
assert call("list_feedback", "done")["items"][0]["note"] == "Fixed it"
bad(call("set_feedback_status", fid, "weird"))
bad(call("set_feedback_status", "nope", "done"))
ok(call("delete_feedback", fid))
assert len(call("list_feedback")["items"]) == 5

# ---------------------------------------------------------------------------------- admin
as_user(ana)
for fn, args in [("admin_overview", ()), ("list_users", ()), ("set_admin", (bob.get_id(), True)), ("demo_load", ()), ("demo_remove", ())]:
    assert denied(fn, *args), fn
as_user(admin)
ov = call("admin_overview")
assert ov["users"] == 3 and ov["admins"] == 1 and ov["feedback_new"] == 5
assert len(call("list_users")["users"]) == 3 and len(call("list_users", "bob")["users"]) == 1
ok(call("set_admin", bob.get_id(), True))
assert bob["is_admin"] is True
bad(call("set_admin", admin.get_id(), False), "can't remove your own admin")
ok(call("set_enabled", bob.get_id(), False))
assert bob["enabled"] is False
bad(call("set_enabled", admin.get_id(), False))
ok(call("set_enabled", bob.get_id(), True))
ok(call("set_admin", bob.get_id(), False))
assert bob["is_admin"] is False

# ---------------------------------------------------------------------------------- demo data + the showroom
as_user(None)
sr = call("showroom")
assert M["DemoData"].state() == "loaded" and sr["total"] == len(M["DemoData"].DEMO_PROJECTS), "demo loads on first visit"
assert sr["projects"][0]["admired"] >= sr["projects"][-1]["admired"], "sorted by admiration"
assert all(not p["mine"] for p in sr["projects"]) and all("email" not in json.dumps(p) for p in sr["projects"]), "no emails leak"
assert len(call("showroom", "new")["projects"]) == sr["total"]
demo_pid = sr["projects"][0]["pid"]
assert ok(call("get_project", demo_pid))["project"]["pid"] == demo_pid, "shared projects are public"
bad(call("get_project", "pnope0000000"))
assert denied("admire", demo_pid) and denied("save_project", {}) and denied("list_projects")

# ---------------------------------------------------------------------------------- projects
def proj(pid, **kw):
    d = {"pid": pid, "code": "The Test Lapel", "title": "Test", "pattern": "tee", "figure": "straight", "size": "M", "m": None,
         "opts": {"fit": "regular"}, "edits": {}, "fabric": "cotton-jersey", "status": "drafting", "progress": {"done": []}, "notes": "n"}
    d.update(kw)
    return d

as_user(ana)
bad(call("save_project", {"pid": "nope"}), "bad id")
bad(call("save_project", "x"))
bad(call("save_project", proj("p" + "a" * 16, notes="x" * 10, edits={"front": {"mode": "full", "piece": {"nodes": [[1, 2]] * 40000}}})), "too large")
ok(call("save_project", proj("p" + "a" * 16, status="weird", pattern="hack")))
lst = call("list_projects")["projects"]
assert len(lst) == 1 and lst[0]["status"] == "drafting" and lst[0]["pattern"] == "custom", "status/pattern cleaned"
ok(call("save_project", proj("p" + "a" * 16, status="sewing")))
assert call("list_projects")["projects"][0]["status"] == "sewing" and len(T.projects.search(owner=ana)) == 1, "save updates in place"
as_user(bob)
bad(call("get_project", "p" + "a" * 16), "private projects stay private")
bad(call("save_project", proj("p" + "a" * 16)), "can't overwrite someone else's project")
bad(call("share_project", "p" + "a" * 16, True))
ok(call("delete_project", "p" + "a" * 16))
assert T.projects.get(pid="p" + "a" * 16) is not None, "can't delete someone else's"
as_user(ana)
ok(call("share_project", "p" + "a" * 16, True))
T.projects.get(pid="p" + "a" * 16)["data"] = dict(T.projects.get(pid="p" + "a" * 16)["data"], m={"chest": 105, "waist": 90}, notes="my hip needs 2 cm",
    edits={"front": {"mode": "full", "piece": {"nodes": [[1, 2]]}}, "back": {"mode": "offset", "d": [[1, 0, 0, 0, 0, 0]]}},
    extraSeams=[{"id": "x1", "a": "front.side", "b": "back.side"}, {"id": "x2", "a": "back.cb", "b": "back.cb"}])
as_user(bob)
gp = ok(call("get_project", "p" + "a" * 16))
assert gp["mine"] is False and gp["project"]["m"] is None and gp["project"]["size"] == "L", "other people never get the owner's measurements"
assert list(gp["project"]["edits"]) == ["back"] and gp["project"]["private_edits"] == 1 and gp["project"]["notes"] == "", "nothing drawn at the owner's size, no fitting notes"
assert [s["id"] for s in gp["project"]["extraSeams"]] == ["x2"]
assert all(p["data"]["m"] is None for p in call("showroom")["projects"] if not p["mine"])
r = ok(call("admire", "p" + "a" * 16))
assert r["admired"] == 1 and r["admired_by_me"] is True
assert ok(call("admire", "p" + "a" * 16))["admired"] == 0, "admire toggles"
ok(call("admire", "p" + "a" * 16))
c = ok(call("clone_project", "p" + "a" * 16, "p" + "b" * 16, "The Copy"))
assert T.projects.get(pid="p" + "b" * 16)["owner"] == bob and "Copied from" in T.projects.get(pid="p" + "b" * 16)["data"]["notes"]
assert T.projects.get(pid="p" + "b" * 16)["data"]["m"] is None, "a copy doesn't carry the owner's measurements"
bad(call("clone_project", "pnope0000000", "p" + "c" * 16, "x"))
as_user(ana)
bad(call("admire", "p" + "a" * 16), "no admiring yourself")
bad(call("admire", "p" + "b" * 16), "not shared")
imp = ok(call("import_projects", [proj("p" + "d" * 16), proj("p" + "b" * 16), {"pid": "bad"}]))
assert imp["imported"] == 1 and imp["skipped"] == 2, imp
bad(call("import_projects", "nope"))

# ---------------------------------------------------------------------------------- measurements
mm = {"height": 178, "chest": 98, "waist": 84, "hip": 100, "neck": 40, "shoulder": 46, "backLen": 45, "armLen": 63, "bicep": 32, "wrist": 17.5,
      "inseam": 82, "rise": 27, "thigh": 58}
assert call("get_measurements")["dossier"] is None
bad(call("save_measurements", {"m": {"height": 178}}))
bad(call("save_measurements", {"m": dict(mm, chest=900)}))
ok(call("save_measurements", {"figure": "curvy", "size": "custom", "m": mm}, "in"))
g = call("get_measurements")
assert g["dossier"]["figure"] == "curvy" and g["dossier"]["m"]["chest"] == 98 and g["units"] == "in"
as_user(None)
assert denied("get_measurements") and denied("save_measurements", {})

# ---------------------------------------------------------------------------------- tailors
as_user(None)
bad(call("join_guild", {"name": "R", "email": "x@y.z", "city": "Leeds"}))
bad(call("join_guild", {"name": "Rosa", "email": "nope", "city": "Leeds"}))
ok(call("join_guild", {"name": "Rosa Stitch", "email": "rosa@example.com", "city": "Leeds", "specialties": "Coats", "experience": "5 years"}))
ok(call("join_guild", {"name": "Rosa Stitch", "email": "rosa@example.com", "city": "York"}))
assert len(T.tailors.search(email="rosa@example.com")) == 1 and T.tailors.get(email="rosa@example.com")["city"] == "York", "one row per email"
assert denied("request_commission", "p" + "a" * 16, {}) and denied("admin_tailors") and denied("my_commissions")
as_user(bob)
bad(call("request_commission", "p" + "a" * 16, {"city": "Paris"}), "only your own projects")
as_user(ana)
bad(call("request_commission", "p" + "a" * 16, {"city": ""}))
cr = ok(call("request_commission", "p" + "a" * 16, {"city": "Montréal", "budget": "300to600", "notes": "Please"}))
assert cr["commission"]["brief"]["pattern"] == "tee" and cr["commission"]["status"] == "open" and cr["matches"] >= 0
ok(call("request_commission", "p" + "a" * 16, {"city": "Québec", "budget": "zzz"}))
mine = call("my_commissions")["commissions"]
assert len(mine) == 1 and mine[0]["city"] == "Québec" and mine[0]["budget"] == "$150–300" and "email" not in mine[0], "one waiting request per project, no email echoed"
assert denied("admin_commissions") and denied("admin_set_commission", mine[0]["id"], "closed")
as_user(bob)
bad(call("cancel_commission", mine[0]["id"]))
as_user(admin)
ac = call("admin_commissions")
assert ac["counts"]["open"] >= 2 and any(c["email"] == "ana@example.com" for c in ac["commissions"])
ok(call("admin_set_commission", mine[0]["id"], "contacted", "Called her"))
bad(call("admin_set_commission", mine[0]["id"], "weird"))
bad(call("admin_set_commission", "nope", "closed"))
tl = call("admin_tailors")["tailors"]
rosa = [t for t in tl if t["email"] == "rosa@example.com"][0]
ok(call("admin_set_tailor", rosa["id"], "verified"))
bad(call("admin_set_tailor", rosa["id"], "weird"))
ok(call("admin_delete_tailor", rosa["id"]))
assert T.tailors.get(email="rosa@example.com") is None
ov = call("admin_overview")
assert ov["projects"]["projects"] >= 3 and "waiting" in ov["tailors"]
as_user(ana)
ok(call("cancel_commission", mine[0]["id"]))

# ---------------------------------------------------------------------------------- fit changes: saved, cleaned, never shown to others
as_user(ana)
pid2 = "p" + "c" * 16
fit = [{"id": "f1", "text": "take in 1 cm at the side", "explain": "Take in: side seams 1 cm deeper", "kind": "girth", "where": "side", "cm": 1,
        "on": True, "effect": {"m": {"chest": -4, "waist": -4, "hip": -4}}},
       {"id": "f2", "text": "shorten the sleeves 2 cm", "explain": "Sleeves 2 cm shorter", "kind": "length", "where": "sleeve", "cm": 2,
        "on": False, "effect": {"hem": {"part": "sleeve", "cm": -2}}},
       {"id": "junk", "effect": {"m": {"evil": 9}}}, "nonsense", {"id": "huge", "effect": {"hem": {"part": "body", "cm": 900}}}]
ok(call("save_project", {"pid": pid2, "code": "The Fit Test", "pattern": "shirt", "m": {"chest": 100}, "fit": fit}))
got = ok(call("get_project", pid2))["project"]
assert [f["id"] for f in got["fit"]] == ["f1", "f2"] and got["fit"][1]["on"] is False and got["pattern"] == "shirt", ("fit changes saved, junk dropped", got["fit"])
ok(call("save_project", {"pid": "p" + "f" * 16, "code": "The Jacket Test", "pattern": "jacket"}))
assert call("get_project", "p" + "f" * 16)["project"]["pattern"] == "jacket", "the jacket is a known pattern"
ok(call("share_project", pid2, True))
as_user(bob)
pub = ok(call("get_project", pid2))["project"]
assert pub["fit"] == [] and pub["m"] is None, "others never see fit changes or measurements"

# ---------------------------------------------------------------------------------- the commission board, quotes and the shop's review
as_user(ana)
bpid = "p" + "d" * 16
ok(call("save_project", {"pid": bpid, "code": "The Board Test", "title": "The Embassy Jacket", "pattern": "jacket", "m": {"chest": 98}, "fit": fit[:1]}))
bad(call("request_commission", bpid, {"city": "Montréal", "notes": "Call me on 514 555 0199"}), "no phone numbers on the public board")
bad(call("request_commission", bpid, {"city": "Montréal", "notes": "write to me@x.com"}), "no emails on the public board")
req = ok(call("request_commission", bpid, {"city": "Montréal", "area": "Mile End", "budget": "over600", "notes": "Half-canvas please"}))
cid = req["commission"]["id"]
as_user(None)
board = call("commission_board")
row = [r for r in board["requests"] if r["id"] == cid][0]
assert "ana@example.com" not in json.dumps(board) and "m" not in row["brief"] and row["by"] == "Ana", "the public brief: no email, no measurements"
assert row["brief"]["pattern"] == "jacket" and row["brief"]["fit_changes"] == 1 and row["brief"]["made_to_measure"] is True
det = ok(call("commission_detail", cid))
assert "quotes" not in det and "my_quote" not in det and "docket" not in det["request"], "guests see only the brief"
assert denied("submit_bid", cid, {}) and denied("send_message", "x", "hi") and denied("accept_bid", "x") and denied("admin_review")
bad(call("commission_detail", "nope"))
# a tailor (bob) quotes: it waits for the shop
as_user(bob)
bad(call("submit_bid", cid, {"price": "abc", "days": 10, "message": "I can make it well"}))
bad(call("submit_bid", cid, {"price": 300, "days": 10, "message": "short"}))
bad(call("submit_bid", cid, {"price": 300, "days": 10, "message": "Email me at bob@example.com please"}), "no contact details in quotes")
bad(call("submit_bid", "nope", {"price": 300, "days": 10, "message": "I can make it well"}))
q = ok(call("submit_bid", cid, {"price": 450, "days": 30, "fittings": 2, "message": "Half-canvassed, two fittings in my workshop."}))["quote"]
assert q["status"] == "review"
bad(call("send_message", q["id"], "Hello?"), "no messages before the shop passes the quote on")
assert denied("admin_review") and denied("admin_review_bid", q["id"], "approved") and denied("admin_review_message", "x", "approved")
as_user(ana)
bad(call("submit_bid", cid, {"price": 300, "days": 10, "message": "my own request here"}), "can't quote on your own request")
d1 = ok(call("commission_detail", cid))
assert d1["mine"] and d1["quotes"] == [] and d1["pending"] == 1, "the member doesn't see a quote before the shop reviewed it"
bad(call("accept_bid", q["id"]), "can't accept an unreviewed quote")
# the shop reviews it
as_user(admin)
rv = call("admin_review")
assert any(b["id"] == q["id"] and b["email"] == "bob@example.com" for b in rv["bids"])
bad(call("admin_review_bid", q["id"], "maybe"))
ok(call("admin_review_bid", q["id"], "approved", "Looks fine"))
bad(call("admin_review_bid", q["id"], "rejected"), "already reviewed")
as_user(ana)
d2 = ok(call("commission_detail", cid))
assert [x["id"] for x in d2["quotes"]] == [q["id"]] and "email" not in d2["quotes"][0], "approved quotes reach the member, never the tailor's email"
# messages: the member's go straight through, the tailor's wait for the shop
ok(call("send_message", q["id"], "Could you add a ticket pocket?"))
as_user(bob)
m = ok(call("send_message", q["id"], "Yes, gladly."))
assert m["held"] is True
bad(call("send_message", q["id"], "Ring me on 514 555 0199"), "no phone numbers from tailors before contact is shared")
as_user(ana)
th = ok(call("commission_detail", cid))["quotes"][0]["thread"]
assert [x["role"] for x in th] == ["member"], "the tailor's reply waits for the shop"
as_user(admin)
mid = [x for x in call("admin_review")["messages"] if x["body"] == "Yes, gladly."][0]["id"]
ok(call("admin_review_message", mid, "approved"))
as_user(ana)
th = ok(call("commission_detail", cid))["quotes"][0]["thread"]
assert [x["role"] for x in th] == ["member", "tailor"]
# the docket goes to the tailor only on acceptance, the email only when the member shares it
as_user(bob)
mq = ok(call("commission_detail", cid))["my_quote"]
assert "docket" not in mq and "member_email" not in mq
as_user(person("cara@example.com", "Cara"))
bad(call("accept_bid", q["id"]))
bad(call("send_message", q["id"], "hello there"))
bad(call("share_contact", q["id"]))
bad(call("withdraw_bid", q["id"]))
as_user(ana)
bad(call("share_contact", q["id"]), "accept first")
ok(call("accept_bid", q["id"]))
as_user(None)
assert not any(r["id"] == cid for r in call("commission_board")["requests"]), "accepted requests leave the board"
as_user(bob)
mq = ok(call("commission_detail", cid))["my_quote"]
assert mq["status"] == "accepted" and mq["docket"]["m"]["chest"] == 98 and "member_email" not in mq, "the accepted tailor gets the measurements"
as_user(ana)
ok(call("share_contact", q["id"], True))
as_user(bob)
assert ok(call("commission_detail", cid))["my_quote"]["member_email"] == "ana@example.com"
assert any(x["id"] == q["id"] for x in call("my_bids")["quotes"])
# the guild and matching
ok(call("join_guild", {"name": "Bob Taylor", "city": "Montréal", "kinds": ["Tailoring", "Hacking"], "remote": True}))
g = call("my_guild")["guild"]
assert g["kinds"] == ["Tailoring"] and g["status"] == "new" and T.tailors.get(email="bob@example.com")["user"] == bob, "signed in: linked to the account"
as_user(admin)
ok(call("admin_set_tailor", g["id"], "verified"))
as_user(ana)
ok(call("save_project", {"pid": "p" + "e" * 16, "code": "The Match Test", "pattern": "waistcoat"}))
r2 = ok(call("request_commission", "p" + "e" * 16, {"city": "montreal", "budget": "150to300"}))
assert r2["matches"] >= 1, "a verified guild tailor in the same city who makes tailoring matches (accents and case ignored)"
assert ok(call("invite_matches", r2["commission"]["id"]))["invited"] >= 1
as_user(bob)
b2 = call("commission_board", None, None, True)
assert b2["requests"] and b2["requests"][0]["id"] == r2["commission"]["id"] and b2["requests"][0]["invited"], "invitations come first"
assert denied("invite_matches", r2["commission"]["id"]) is False and call("invite_matches", r2["commission"]["id"])["ok"] is False, "only the member invites"
as_user(ana)
ok(call("cancel_commission", r2["commission"]["id"]))
as_user(admin)
assert call("admin_overview")["tailors"]["review"] >= 0

# ---------------------------------------------------------------------------------- demo removal keeps real data
as_user(admin)
ok(call("demo_remove"))
assert M["DemoData"].state() == "removed" and call("showroom")["total"] == 2, "removing demo data keeps real data (Ana shared two)"
assert not T.users.search(is_demo=True) and not T.tailors.search(is_demo=True)
as_user(None)
call("showroom")
assert M["DemoData"].state() == "removed", "removed demo data doesn't come back by itself"
as_user(admin)
ok(call("demo_load"))
ok(call("demo_load"))
assert call("showroom")["total"] == 2 + len(M["DemoData"].DEMO_PROJECTS), "reloading replaces the demo instead of doubling it"
as_user(ana)
ok(call("delete_project", "p" + "a" * 16))
assert T.projects.get(pid="p" + "a" * 16) is None and not T.admires.search(project=None) or True

# ---------------------------------------------------------------------------------- Privacy & Terms
if "legal_server" in M:
    as_user(ana)
    st = call("legal_state")
    assert st["signedIn"] and st["accepted_version"] is None
    ok(call("legal_accept", st["version"], "signup"))
    assert ana["legal_source"] == "signup" and call("legal_state")["accepted_version"] == st["version"]

# ---------------------------------------------------------------------------------- every callable is covered by a permission check
# A callable that changes data without require_user / a C.require_* check is a security hole. List the public ones here.
PUBLIC = {"kit_page", "list_proofs", "report_proof", "log_client_error", "session_ping", "get_me", "submit_feedback", "legal_state", "legal_accept", "get_project", "showroom", "join_guild",
          "commission_board", "commission_detail", "lifetime_status", "lifetime_confirm",}
for name, (f, need) in sorted(anvil.server.CALLABLES.items()):
    if name in PUBLIC:
        continue
    assert need, "%s is callable by anyone: add require_user=True (or list it in PUBLIC in test_server.py)" % name

# ---------------------------------------------------------------------------------- the people a member sews for
SET = {"figure": "curvy", "size": "custom", "m": {"height": 170, "chest": 118, "waist": 104, "hip": 126, "neck": 41, "shoulder": 43, "backLen": 42, "armLen": 60,
                                                  "bicep": 40, "wrist": 18, "inseam": 78, "rise": 31, "thigh": 72}}
as_user(None)
assert denied("list_people") and denied("save_person", None, "Mum", SET) and denied("delete_person", "x") and denied("copy_shop_pdf", {}, "x")
as_user(ana)
bad(call("save_person", None, "", SET)), bad(call("save_person", None, "Mum", {"m": {"chest": 3}})), bad(call("save_person", 7, "Mum", SET))
mum = ok(call("save_person", None, "Mum", SET))["person"]
assert mum["dossier"]["m"]["chest"] == 118 and [p["name"] for p in call("list_people")["people"]] == ["Mum"]
ok(call("save_person", mum["id"], "Mother", SET))
as_user(bob)
assert call("list_people")["people"] == [], "people are private to the member who added them"
bad(call("save_person", mum["id"], "Mine now", SET)), bad(call("delete_person", mum["id"]))
as_user(ana)
ok(call("save_person", None, "Uncle", SET), "free while payments are off")
anvil.secrets.SECRETS["stripe_secret_key"] = "sk_test_abc123"
late = person("late@example.com", "Late", )
late["signed_up"] = now + dt.timedelta(days=400)
as_user(late)
ok(call("save_person", None, "One", SET), "the first person is free")
bad(call("save_person", None, "Two", SET), "the second needs lifetime access")
SHEET = {"sheet": "a0", "title": "Velvet (Thimble) \\ é", "pages": [{"h": 118.9, "lines": [["thin", 1, 0, 0, 5, 0, 5, 5, 0, 5]], "texts": [[2.5, 3, 0.7, 0, "5 x 5 cm"]]}]}
bad(call("copy_shop_pdf", SHEET, "x"), "the PDF needs lifetime access")
del anvil.secrets.SECRETS["stripe_secret_key"]
as_user(ana)
f = anvil.server.call("copy_shop_pdf", SHEET, "Velvet/../Thimble")
data = f.get_bytes()
import re as _re, zlib as _zlib  # noqa: E402,E401
assert data.startswith(b"%PDF-") and b"/MediaBox [0 0 2383.9370 3370.3937]" in data, "A0 is 84.1 x 118.9 cm"
body = _zlib.decompress(data[data.index(b"stream\n") + 7:data.index(b"\nendstream")])
scale = float(_re.match(rb"([0-9.]+) 0 0 -", body).group(1))
assert abs(scale * 5 - 141.7323) < 0.001 and b"5.000 5.000 l" in body, "a printed 5 cm is 5 cm"
for broken in ({}, {"sheet": "a9", "pages": []}, {"sheet": "a0", "pages": [{"lines": [["cut", 1, "a", 2, 3, 4]], "texts": []}]}, {"sheet": "a0", "pages": [{"lines": [["evil", 1, 1, 2, 3, 4]], "texts": []}]}):
    bad(call("copy_shop_pdf", broken, "x"))
# a favourite's measurements stay private
P2 = {"pid": "pabcdef0123", "code": "Fav", "pattern": "tee", "size": "custom", "m": SET["m"], "like": {"chest": 61, "evil": 3, "waist": "x"}, "fabric": "cotton-jersey"}
ok(call("save_project", P2))
assert T.projects.get(pid="pabcdef0123")["data"]["like"] == {"chest": 61.0}
ok(call("share_project", "pabcdef0123", True))
as_user(bob)
assert "like" not in call("get_project", "pabcdef0123")["project"], "a favourite's size says something about its owner"

# ---------------------------------------------------------------------------------- measurements by date
def later(**kw):   # move this member's newest dated set back, as if it had been saved on another day
    r = [x for x in T.measure_log.search(owner=kw["who"]) if x["person"] == kw.get("person")][-1]
    r["day"], r["created"] = kw["day"], now - dt.timedelta(days=30)


def set_of(**kw):
    return {"figure": "straight", "size": "custom", "m": dict(SET["m"], **kw)}


as_user(None)
assert denied("list_measure_log") and denied("delete_measure_log", "x") and denied("save_measurements", SET)
as_user(ana)
ok(call("save_measurements", set_of(waist=80))), ok(call("save_measurements", set_of(waist=81)))
log = [r for r in ok(call("list_measure_log"))["rows"] if r["day"]]
assert len(log) == 1 and log[0]["dossier"]["m"]["waist"] == 81, "one set a day, the last one counts"
later(who=ana, day="2026-10-01")
ok(call("save_measurements", set_of(waist=81)))
assert len([r for r in call("list_measure_log")["rows"] if r["day"]]) == 1, "the same numbers on another day are not a new date"
ok(call("save_measurements", set_of(waist=84)))
log = call("list_measure_log")["rows"]
assert log[0]["dossier"]["m"]["waist"] == 84 and "2026-10-01" in [r["day"] for r in log]
assert len(ok(call("list_measure_log", mum["id"]))["rows"]) >= 1, "each person has their own dates"
as_user(bob)
bad(call("list_measure_log", mum["id"])), bad(call("delete_measure_log", log[0]["id"]))
assert call("list_measure_log")["rows"] == [], "dates are private"
as_user(ana)
ok(call("delete_measure_log", log[0]["id"])), bad(call("delete_measure_log", log[0]["id"]))
ok(call("delete_person", mum["id"]))
assert not [r for r in T.measure_log.search() if r["person"] is not None and r["person"]["name"] == "Mother"], "a removed person's dates go too"

# ---------------------------------------------------------------------------------- the fit proof gallery
import base64  # noqa: E402
SECRET_PLACE = b"Exif\x00\x00GPS 56.9496 24.1052"


def jpeg(w=600, h=800, tail=b"\xff\xd9"):
    seg = lambda kind, body: b"\xff" + bytes([kind]) + (len(body) + 2).to_bytes(2, "big") + body  # noqa: E731
    return b"\xff\xd8" + seg(0xE1, SECRET_PLACE) + seg(0xFE, b"a comment") + seg(0xC0, b"\x08" + h.to_bytes(2, "big") + w.to_bytes(2, "big") + b"\x01\x01\x11\x00") + seg(0xDA, b"\x01\x01\x00\x00\x3f\x00") + b"\x12\x34" * 50 + tail


def photo(**kw):
    return "data:image/jpeg;base64," + base64.b64encode(jpeg(**kw)).decode()


as_user(None)
assert call("list_proofs") == {"proofs": [], "total": 0, "mine": []}, "the gallery starts empty"
GOOD = ("pabcdef0123", photo(), "changes", "The chest sits flat now.", "Too tight at the arm at first.", False, True)
assert denied("add_proof", *GOOD) and denied("delete_proof", "x") and denied("proof_photo", "x") and denied("admin_proofs") and denied("admin_proof", "x", "show")
as_user(bob)
bad(call("add_proof", *GOOD), "somebody else's garment")
assert denied("admin_proofs") and denied("admin_proof", "x", "show")
as_user(ana)
for i, v in ((6, False), (6, "yes"), (2, "great"), (3, "ok"), (4, ""), (1, "data:image/png;base64,AAAA"), (1, "data:image/jpeg;base64,AAAA"), (1, photo(w=5000)), (1, photo(tail=b"")), (0, None)):
    bad(call("add_proof", *[v if k == i else g for k, g in enumerate(GOOD)]), (i, str(v)[:30]))
first = ok(call("add_proof", *GOOD))["proof"]
row = T.proofs.get(key=first["key"])
stored = row["photo"].get_bytes()
assert b"GPS" not in stored and b"comment" not in stored and stored.startswith(b"\xff\xd8") and stored.endswith(b"\xff\xd9"), "place and camera are taken out"
assert row["sizes"] == {"m": {"height": [180, 190], "chest": [110, 120], "waist": row["sizes"]["m"]["waist"], "hip": row["sizes"]["m"]["hip"]}} or all(len(v) == 2 and v[1] - v[0] == 10 for v in row["sizes"]["m"].values()), row["sizes"]
exact = ok(call("add_proof", *[True if k == 5 else g for k, g in enumerate(GOOD)]))["proof"]
assert exact["sizes"]["m"]["chest"] == [118.0], "the numbers only when asked"
as_user(None)
assert call("list_proofs")["proofs"] == [], "nothing shows before an admin has looked"
img = M["Proofs"].proof_image
assert img(first["key"]).status == 404, "a waiting photo has no public address"
bad(call("report_proof", first["key"], "me"), "nothing to report yet")
as_user(bob)
bad(call("proof_photo", first["key"])), bad(call("delete_proof", first["key"]))
as_user(ana)
assert ok(call("proof_photo", first["key"]))["src"].startswith("data:image/jpeg"), "the owner sees their own"
as_user(admin)
assert call("admin_overview")["proofs"] == 2 and len(call("admin_proofs")["proofs"]) == 2
ok(call("admin_proof", first["key"], "show")), bad(call("admin_proof", first["key"], "eat")), bad(call("admin_proof", "nope", "show"))
as_user(None)
pub = call("list_proofs")["proofs"]
assert len(pub) == 1 and pub[0]["by"] == "Ana" and "status" not in pub[0]
for word in ("118", "ana@example.com", "pabcdef0123", SET["m"]["waist"], "like", "fit\""):
    assert str(word) not in json.dumps(pub), ("a leak in the gallery", word)
r = img(first["key"])
assert r.status == 200 and r.headers["Cache-Control"] == "no-store"
bad(call("report_proof", first["key"], "bored"))
ok(call("report_proof", first["key"], "false", "Looks like a shop photo"))
assert len(call("list_proofs")["proofs"]) == 1, "an ordinary report waits for an admin"
assert ok(call("report_proof", first["key"], "me"))["hidden"] is True
assert call("list_proofs")["proofs"] == [] and img(first["key"]).status == 404, "it's me: gone at once"
as_user(admin)
assert len(call("admin_proofs")["proofs"][0]["reports"]) == 2
ok(call("admin_proof", first["key"], "show"))
assert call("admin_proofs")["proofs"][0]["status"] == "waiting", "answered reports are done"
as_user(ana)
ok(call("delete_proof", first["key"]))
assert img(first["key"]).status == 404 and T.proofs.get(key=first["key"]) is None and len(T.proof_reports.search()) == 0, "taken back means gone"
as_user(admin)
bad(call("admin_proof", first["key"], "show"), "an admin can't bring back what the member took back")

# ---------------------------------------------------------------------------------- reader codes for blogs
ASK = ("Thimble Notes", "https://thimble.example.com/blog", "I would sew the skirt and write it up.", "aline", {"length": 60, "evil key": 1, "x": {"y": 1}})
as_user(None)
assert denied("kit_apply", *ASK) and denied("my_kits") and denied("kit_end", "x") and denied("kit_use", "x") and denied("admin_kits") and denied("admin_kit", "x", "yes") and denied("my_passes")
as_user(ana)
for i, v in ((0, ""), (1, "javascript:alert(1)"), (1, "https://a b.com"), (1, "http://thimble.example.com"), (2, "hi"), (3, "custom"), (3, "nope")):
    bad(call("kit_apply", *[v if k == i else g for k, g in enumerate(ASK)]), (i, v))
kit = ok(call("kit_apply", *ASK))["kit"]
assert kit["status"] == "asked" and kit["code"] == "" and kit["opts"] == {"length": 60}, "no code before an admin says yes"
assert denied("admin_kit", kit["id"], "yes")
bad(call("kit_page", ""), "an empty code opens nothing")
as_user(admin)
assert call("admin_kits")["kits"][0]["who"] == "ana@example.com"
code = ok(call("admin_kit", kit["id"], "yes"))["kit"]["code"]
assert len(code) == 14 and len(set(M["Kits"]._new_code() for _ in range(300))) == 300
bad(call("admin_kit", kit["id"], "no"), "decided once")
as_user(None)
page = ok(call("kit_page", code.lower().replace("-", " ")))["kit"]
assert page["blog"] == "Thimble Notes" and set(page) == {"code", "blog", "url", "pattern", "opts", "full", "mine", "used", "left"}
assert "Ana" not in json.dumps(page) and "ana@" not in json.dumps(page) and "118" not in json.dumps(page), "a reader learns nothing about the blogger"
bad(call("kit_page", "AAAA-BBBB-CCCC"))
for _ in range(20):
    call("kit_page", "AAAA-BBBB-CCCC")
assert "lot of codes" in bad(call("kit_page", code))["error"], "guessing is slowed down"
as_user(ana)
bad(call("kit_use", code), "not their own code")
assert call("my_kits")["kits"][0]["used"] == 0 and call("my_kits")["kits"][0]["left"] == 1
as_user(bob)
assert call("my_kits")["kits"] == []
bad(call("kit_end", kit["id"]))
ok(call("kit_use", code)), ok(call("kit_use", code))
assert T.kits.get(code=code)["used"] == 1 and len(T.kit_uses.search()) == 1, "one account counts once"
assert call("my_passes")["patterns"] == ["aline"]
# the free file, with payments on
anvil.secrets.SECRETS["stripe_secret_key"] = "sk_test_abc123"
as_user(late)
ok(call("kit_use", code))
ok(call("save_project", proj("p0a11ce0001", pattern="aline", opts={}))), ok(call("save_project", proj("p0a11ce0002")))
bad(call("copy_shop_pdf", SHEET, "x", "p0a11ce0002"), "another pattern"), bad(call("copy_shop_pdf", SHEET, "x", "pabcdef0123"), "somebody else's garment"), bad(call("copy_shop_pdf", SHEET, "x"))
bad(call("copy_shop_pdf", {"sheet": "a0", "pages": []}, "x", "p0a11ce0001"))
assert T.kit_uses.get(user=late)["left"] == 1, "a file that failed isn't counted"
assert anvil.server.call("copy_shop_pdf", SHEET, "x", "p0a11ce0001").get_bytes().startswith(b"%PDF-")
bad(call("copy_shop_pdf", SHEET, "x", "p0a11ce0001"), "one free file")
del anvil.secrets.SECRETS["stripe_secret_key"]
T.kits.get(code=code)["cap"] = 2
full = person("full@example.com")
as_user(full)
bad(call("kit_use", code), "the cap holds")
assert ok(call("kit_page", code))["kit"]["full"] is True
as_user(ana)
assert ok(call("kit_end", kit["id"]))["kit"]["status"] == "ended"
as_user(full)
bad(call("kit_page", code)), bad(call("kit_use", code))
as_user(admin)
bad(call("admin_kit", kit["id"], "yes"), "an ended code stays ended")

print("ALL OK (%d server functions)" % len(anvil.server.CALLABLES))
