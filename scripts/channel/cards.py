# Ticket 93: the 78 card pictures WhatsApp can send (it takes JPEG or PNG, not the app's WebP): 1080 x 1350 JPEGs in public/tarot/card/,
# served as static files by wrangler [assets], so they add nothing to the Worker bundle. Each: the 1909 Waite-Smith scan (Pamela Colman
# Smith, public domain; Wikimedia Commons), framed in gold on the app's night colours, the card's name, its three words and "DISHA DIRA".
# Needs: pip install pillow fonttools brotli
# Usage: python3 scripts/channel/cards.py <folder of scans m00.jpg ... pents14.jpg> <cards.json from deck.ts>
import io, json, os, sys
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFilter, ImageFont

scans, deck = sys.argv[1], json.load(open(sys.argv[2]))
W, H = 1080, 1350
NIGHT, VIOLET, GOLD, IVORY, MIST = (18, 15, 38), (46, 35, 92), (217, 181, 108), (245, 238, 225), (185, 176, 207)

def font(name, size):  # the app's own fonts (fonts/*.woff2, OFL), unpacked for Pillow
    t = TTFont(os.path.join("fonts", name)); t.flavor = None; b = io.BytesIO(); t.save(b); b.seek(0)
    return ImageFont.truetype(b, size)

def background():
    bg = Image.new("RGB", (W, H), NIGHT)
    top = Image.new("RGB", (W, H), VIOLET)
    mask = Image.linear_gradient("L").resize((W, H)).point(lambda v: 255 - v)  # violet at the top, night at the foot
    return Image.composite(top, bg, mask)

def make(card):
    src = os.path.join(scans, card["id"].replace("pentacles", "pents") + ".jpg")
    art = Image.open(src).convert("RGB")
    m = round(art.width * 0.012); art = art.crop((m, m, art.width - m, art.height - m))  # the scans' white edge
    h = 900; w = round(art.width * h / art.height)
    if w > 600: w = 600; h = round(art.height * w / art.width)
    art = art.resize((w, h), Image.LANCZOS)
    im = background()
    x, y = (W - w) // 2, 96
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0)); ImageDraw.Draw(glow).rectangle([x - 18, y - 18, x + w + 18, y + h + 18], fill=GOLD + (90,))
    im.paste(glow.filter(ImageFilter.GaussianBlur(28)), (0, 0), glow.filter(ImageFilter.GaussianBlur(28)))
    d = ImageDraw.Draw(im)
    d.rectangle([x - 8, y - 8, x + w + 7, y + h + 7], outline=GOLD, width=3)
    im.paste(art, (x, y))
    name = font("cormorant-garamond-latin-600.woff2", 72)
    words = font("jost-latin-400.woff2", 28)
    mark = font("jost-latin-500.woff2", 24)
    d.text((W // 2, y + h + 92), card["name"], font=name, fill=IVORY, anchor="mm")
    d.text((W // 2, y + h + 160), "  ·  ".join(card["up"]).upper(), font=words, fill=MIST, anchor="mm")
    d.text((W // 2, H - 52), "D I S H A   D I R A", font=mark, fill=GOLD, anchor="mm")
    im.save(os.path.join("public/tarot/card", card["id"] + ".jpg"), "JPEG", quality=80, optimize=True, progressive=True)

os.makedirs("public/tarot/card", exist_ok=True)
only = set(sys.argv[3:])  # optional: just these ids
for c in deck:
    if not only or c["id"] in only: make(c)
print("wrote", sum(1 for c in deck if not only or c["id"] in only), "cards to public/tarot/card/")
