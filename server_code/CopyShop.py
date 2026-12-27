"""Copy-shop sheets: the pattern as one true-size PDF for a wide printer (A0, A1 or a 36 inch roll).

The browser drafts and packs the pieces (MY.copyShop in theme/assets/my-draw.js) and sends plain lines and words in
centimetres; this module checks them and writes the PDF. Part of lifetime access, so the check is here and not on the
page. Home printing, the test page, the SVG file and the projector stay free.
One centimetre is written as 72 / 2.54 points through a single scale at the top of each page, nothing else scales.
"""
import re
import zlib

import anvil
import anvil.server

from . import Kits
from . import Lifetime
from . import common as C

SHEETS = {"a0": (84.1, 118.9), "a1": (59.4, 84.1), "roll36": (91.44, None)}   # width, height in cm (None: as long as needed)
EDGE = 1.5                     # white border kept free of lines, in cm (EDGE in my-draw.js)
MAX_ROLL = 500.0               # cm; a PDF page can be 508 cm at most
MAX_PAGES, MAX_NUMBERS = 40, 400000
STYLES = {"cut": (0.06, ""), "seam": (0.03, "0.4 0.25"), "fold": (0.08, "1.2 0.3 0.25 0.3"), "thin": (0.03, "")}
PT = 72 / 2.54
# Helvetica widths (1/1000 em) for the characters that differ most; enough to centre a short label
WIDE, NARROW = set("MWmw@%"), set("iljtfI.,:;'|()[] ")


def _num(v):
    v = float(v)
    if not (-1000 < v < 1000):
        raise ValueError("off the sheet")
    return v


def _width(text, size):
    return sum(0.86 if ch in WIDE else 0.29 if ch in NARROW else 0.56 for ch in text) * size


def _pdf_text(s):
    raw = str(s)[:160].encode("cp1252", "replace")
    return re.sub(rb"([\\()])", rb"\\\1", re.sub(rb"[\x00-\x1f]", b" ", raw))


def _page(page, w, h):
    """One page's drawing commands. Down is positive in the pattern, up in a PDF: the first line turns it over."""
    out = [b"%.6f 0 0 %.6f %.4f %.4f cm" % (PT, -PT, EDGE * PT, (h - EDGE) * PT)]
    if page.get("clip"):
        out.append(b"0 0 %.4f %.4f re W n" % (w - 2 * EDGE, h - 2 * EDGE))
    out.append(b"0 G 0 g 1 J 1 j")
    style = None
    for line in page["lines"]:
        name, close, nums = line[0], line[1], [_num(v) for v in line[2:]]
        if name not in STYLES or len(nums) < 4 or len(nums) % 2:
            raise ValueError("a line I can't read")
        if name != style:
            style = name
            out.append(b"%.3f w [%s] 0 d" % (STYLES[name][0], STYLES[name][1].encode()))
        pts = ["%.3f %.3f %s" % (nums[i], nums[i + 1], "l" if i else "m") for i in range(0, len(nums), 2)]
        out.append((" ".join(pts) + (" s" if close else " S")).encode())
    for t in page["texts"]:
        x, y, size, left, s = _num(t[0]), _num(t[1]), _num(t[2]), t[3], str(t[4])
        if not 0.1 <= size <= 5:
            raise ValueError("a label I can't read")
        if not left:
            x -= _width(s, size) / 2
        out.append(b"BT /F1 %.3f Tf 1 0 0 -1 %.3f %.3f Tm (%s) Tj ET" % (size, x, y, _pdf_text(s)))
    return b"\n".join(out)


def build(doc):
    """{sheet, title, pages: [{h, clip, lines, texts}]} -> the PDF's bytes. ValueError when something is off."""
    if not isinstance(doc, dict) or doc.get("sheet") not in SHEETS or not isinstance(doc.get("pages"), list):
        raise ValueError("no sheet")
    w, fixed = SHEETS[doc["sheet"]]
    pages = doc["pages"]
    if not 1 <= len(pages) <= MAX_PAGES or sum(len(ln) for p in pages for ln in p["lines"]) > MAX_NUMBERS:
        raise ValueError("too much on one file")
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"", b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
            b"<< /Title (%s) /Producer (Make Your Own Clothes) >>" % _pdf_text(doc.get("title") or "Pattern")]
    kids = []
    for p in pages:
        h = fixed or min(MAX_ROLL, max(20.0, _num(p.get("h") or 0)))
        body = zlib.compress(_page(p, w, h))
        objs.append(b"<< /Length %d /Filter /FlateDecode >>\nstream\n" % len(body) + body + b"\nendstream")
        objs.append(b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.4f %.4f] /Resources << /Font << /F1 3 0 R >> >> /Contents %d 0 R >>" % (w * PT, h * PT, len(objs)))
        kids.append(b"%d 0 R" % len(objs))
    objs[1] = b"<< /Type /Pages /Kids [%s] /Count %d >>" % (b" ".join(kids), len(kids))
    out, at = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"), []
    for i, o in enumerate(objs):
        at.append(len(out))
        out += b"%d 0 obj\n" % (i + 1) + o + b"\nendobj\n"
    start = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + b"".join(b"%010d 00000 n \n" % a for a in at)
    out += b"trailer\n<< /Size %d /Root 1 0 R /Info 4 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, start)
    return bytes(out)


@anvil.server.callable(require_user=True)
def copy_shop_pdf(doc, name="pattern", pid=None):
    """The PDF as a file, or {ok: False, error}. Lifetime access (free for everyone while payments are off), or one
    file from a blog's reader code (Kits.py): it is counted only once the file has been made."""
    me = C.require_user()
    pass_ = None
    if not Lifetime.unlocked(me):
        pass_ = Kits.pass_for(me, pid)
        if pass_ is None:
            return C.fail(Lifetime.LOCKED_MESSAGE)
    if C.rate_limited("copy_shop", 60, 3600):
        return C.fail("That's a lot of files in one hour. Please try again a little later.")
    try:
        data = build(doc)
    except (ValueError, TypeError, KeyError, IndexError):
        return C.fail("This pattern couldn't be laid out on that sheet. Try another size, or the SVG file.")
    if pass_ is not None and not Kits.spend(pass_):
        return C.fail(Lifetime.LOCKED_MESSAGE)
    safe = re.sub(r"[^A-Za-z0-9 _-]+", "", C.text(name, 60)).strip().replace(" ", "-") or "pattern"
    return anvil.BlobMedia("application/pdf", data, name="%s-%s.pdf" % (safe, doc["sheet"]))
