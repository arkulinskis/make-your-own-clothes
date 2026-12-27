"""What lifetime access means in THIS app (Lifetime.py is the same in every app; this file is the app's own).

    APP_NAME   shown on the offer and on the Stripe receipt
    FREE       what everyone gets (shown on the offer, so people see what they keep)
    PAID       what the one-time price unlocks (shown on the offer); keep each line short
    PRICE      the one-time price in US dollars
    CAPS, FREE_CAPS  fair-use limits per month (not used here)
Everything that was free before payments stays free. The checks: CopyShop.copy_shop_pdf and Projects.save_person.
"""
APP_NAME = "Make Your Own Clothes"
FREE = [
    "All eleven patterns, drafted to your measurements",
    "Match a favourite, fit changes and the 3D fitting",
    "Measuring, how much cloth to buy, and altering clothes you own",
    "Home printing, the SVG file and the projector",
    "The making book with close-ups, and one other person to sew for",
]
PAID = [
    "Copy-shop PDFs: A0, A1 and 36 inch rolls, no taping",
    "Measurements for up to 40 people you sew for",
]
PRICE = 29
CAPS = {}
FREE_CAPS = {}
