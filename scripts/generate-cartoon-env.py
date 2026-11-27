import math
import os
from PIL import Image, ImageDraw, ImageOps

ART = r"C:\Users\leoma\.gemini\antigravity\brain\7704eb55-390b-4167-b5a8-6526e24cbdb2"
BASE = r"packages/client/public/assets"
INK = (20, 17, 15, 255)


def make_water_tile(out_path):
    # Seamless 512x288 2D cartoon turquoise water tile
    w, h = 512, 288
    im = Image.new("RGBA", (w, h), (14, 165, 194, 255))
    d = ImageDraw.Draw(im)

    # Soft cel-shaded horizontal bands
    d.rectangle([0, 0, w, 46], fill=(10, 140, 172, 255))
    d.rectangle([0, 240, w, h], fill=(10, 140, 172, 255))
    d.rectangle([0, 90, w, 195], fill=(24, 184, 212, 255))

    # Seamless sinusoidal cartoon wave ribbons (period = w)
    for row_y, amp, freq, col, thick in [
        (58, 8, 2, (56, 208, 232, 255), 14),
        (132, 10, 3, (103, 232, 249, 255), 12),
        (210, 7, 2, (56, 208, 232, 255), 14),
    ]:
        pts = []
        for x in range(0, w + 8, 8):
            y = row_y + math.sin((x / w) * math.pi * 2 * freq) * amp
            pts.append((x, y))
        d.line(pts, fill=col, width=thick, joint="curve")

    # Crisp white/sky cartoon foam dashes
    for sx, sy, sw in [(42, 42, 48), (190, 82, 62), (355, 50, 52), (110, 168, 56), (305, 196, 68), (445, 138, 42)]:
        d.rounded_rectangle([sx, sy, sx + sw, sy + 7], radius=4, fill=(224, 247, 254, 210))

    im.save(out_path)


def make_bridge(out_path):
    # 2x supersampled 512x560 -> 256x280
    w, h = 512, 560
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    # Wooden plank deck
    d.rounded_rectangle([96, 28, 416, 532], radius=16, fill=(180, 104, 42, 255), outline=INK, width=10)
    num_planks = 7
    plank_h = (532 - 36) / num_planks
    for i in range(num_planks):
        y0 = int(34 + i * plank_h)
        y1 = int(y0 + plank_h - 4)
        col = (205, 126, 54, 255) if i % 2 == 0 else (186, 108, 44, 255)
        d.rounded_rectangle([104, y0, 408, y1], radius=8, fill=col, outline=INK, width=6)
        # Cel highlight on top edge of plank
        d.line([116, y0 + 8, 396, y0 + 8], fill=(238, 168, 86, 255), width=5)
        # Iron rivets
        for rx in (126, 386):
            cy = (y0 + y1) // 2
            d.ellipse([rx - 7, cy - 7, rx + 7, cy + 7], fill=(71, 85, 105, 255), outline=INK, width=4)

    # Left and right chunky grey cartoon stone parapets
    for x0, x1 in [(36, 114), (398, 476)]:
        d.rounded_rectangle([x0, 20, x1, 540], radius=18, fill=(148, 163, 184, 255), outline=INK, width=10)
        # 4 chunky coping blocks per side
        for idx, by in enumerate([22, 150, 280, 410]):
            bh = 122 if idx < 3 else 126
            d.rounded_rectangle([x0 + 4, by, x1 - 4, by + bh], radius=12, fill=(203, 213, 225, 255), outline=INK, width=7)
            d.rounded_rectangle([x0 + 12, by + 10, x1 - 24, by + 26], radius=6, fill=(241, 245, 249, 255))

    im = im.resize((256, 280), Image.Resampling.LANCZOS)
    im.save(out_path)


def make_tower(out_path, team):
    # 2x supersampled 640x680 -> 320x340
    w, h = 640, 680
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    if team == "blue":
        roof_dark = (29, 78, 216, 255)
        roof_mid = (37, 99, 235, 255)
        roof_hi = (96, 165, 250, 255)
    else:
        roof_dark = (153, 27, 27, 255)
        roof_mid = (220, 38, 38, 255)
        roof_hi = (248, 113, 113, 255)

    # Base stone keep body
    d.rounded_rectangle([120, 300, 520, 636], radius=36, fill=(148, 163, 184, 255), outline=INK, width=12)
    # Cel shadow on right side of keep
    d.polygon([(380, 304), (514, 304), (514, 620), (380, 630)], fill=(118, 134, 156, 255))
    d.rounded_rectangle([120, 300, 520, 636], radius=36, outline=INK, width=12)

    # Chunky cartoon masonry lines
    for row_y in [380, 460, 540]:
        d.line([126, row_y, 514, row_y], fill=INK, width=6)
    for vx, vy0, vy1 in [(230, 304, 380), (410, 304, 380), (185, 380, 460), (320, 380, 460), (455, 380, 460), (240, 460, 540), (395, 460, 540), (195, 540, 630), (340, 540, 630)]:
        d.line([vx, vy0, vx, vy1], fill=INK, width=6)

    # Arched wooden door at bottom
    d.chord([256, 510, 384, 634], 180, 360, fill=(146, 64, 14, 255), outline=INK, width=8)
    d.rectangle([256, 570, 384, 634], fill=(146, 64, 14, 255), outline=INK, width=8)
    d.line([320, 516, 320, 632], fill=INK, width=6)

    # Timber deck collar under battlements
    d.rounded_rectangle([94, 278, 546, 330], radius=16, fill=(180, 104, 42, 255), outline=INK, width=10)
    for bx in [130, 225, 320, 415, 510]:
        d.rectangle([bx - 12, 286, bx + 12, 322], fill=(71, 85, 105, 255), outline=INK, width=5)

    # Battlement stone merlons
    for mx in [102, 208, 320, 432]:
        mw = 84
        d.rounded_rectangle([mx, 232, mx + mw, 286], radius=14, fill=(203, 213, 225, 255), outline=INK, width=10)
        d.rounded_rectangle([mx + 10, 240, mx + mw - 18, 254], radius=6, fill=(241, 245, 249, 255))

    # Pointed cartoon shingle roof
    d.polygon([(320, 74), (508, 246), (132, 246)], fill=roof_mid, outline=INK, width=12)
    # Cel highlight left slope + shadow right slope
    d.polygon([(320, 82), (320, 240), (144, 240)], fill=roof_hi)
    d.polygon([(320, 82), (496, 240), (320, 240)], fill=roof_dark)
    d.polygon([(320, 74), (508, 246), (132, 246)], outline=INK, width=12)
    for ry in [136, 174, 210]:
        span = int((ry - 74) * 1.05)
        d.line([320 - span, ry, 320 + span, ry], fill=INK, width=5)

    # Golden royal crown finial at top
    d.polygon([(274, 88), (264, 28), (296, 52), (320, 18), (344, 52), (376, 28), (366, 88)], fill=(250, 204, 21, 255), outline=INK, width=9)
    d.rounded_rectangle([270, 76, 370, 98], radius=8, fill=(234, 179, 8, 255), outline=INK, width=8)
    d.ellipse([310, 56, 330, 76], fill=(254, 249, 195, 255), outline=INK, width=4)

    im = im.resize((320, 340), Image.Resampling.LANCZOS)
    im.save(out_path)


def make_lobby_bg(out_path):
    # Clean square 720x720 cartoon castle illustration (scaled by CSS object-cover in LobbyOverlay)
    src = Image.open(os.path.join(ART, "sample_arena_cartoon_1795763668647.jpg")).convert("RGBA")
    src.resize((720, 720), Image.Resampling.LANCZOS).save(out_path)


def main():
    os.makedirs(os.path.join(BASE, "arena"), exist_ok=True)
    os.makedirs(os.path.join(BASE, "ui"), exist_ok=True)

    # Convert generated arena_ground_cartoon
    Image.open(os.path.join(ART, "arena_ground_cartoon_1795764124559.jpg")).convert("RGBA").resize(
        (720, 1120), Image.Resampling.LANCZOS
    ).save(os.path.join(BASE, "arena/arena-ground.png"))

    make_water_tile(os.path.join(BASE, "arena/water-tile.png"))
    make_bridge(os.path.join(BASE, "arena/bridge.png"))
    make_tower(os.path.join(BASE, "arena/tower-blue.png"), "blue")
    make_tower(os.path.join(BASE, "arena/tower-red.png"), "red")
    make_lobby_bg(os.path.join(BASE, "ui/lobby-bg.png"))
    print("Generated all 2D cartoon environment assets cleanly!")


if __name__ == "__main__":
    main()
