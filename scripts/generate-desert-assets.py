import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

INK = (26, 15, 7, 255)  # #1A0F07
ROOT = Path(__file__).resolve().parent.parent


def draw_thick_polyline(draw: ImageDraw.ImageDraw, pts, width: int, fill):
    if len(pts) < 2:
        return
    draw.line(pts, fill=fill, width=width, joint="curve")
    r = width / 2.0
    for x, y in pts:
        draw.ellipse((x - r, y - r, x + r, y + r), fill=fill)


def generate_dune_viper(out_path: Path):
    # 512x512 -> 256x256 supersampled
    S = 512
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # S-curve coiled tail to lunging neck
    spine = []
    for i in range(44):
        t = i / 43.0
        # Back coil at top-right -> mid loop left -> lunging neck down-center
        x = 256 + math.sin(t * math.pi * 2.35 + 0.4) * (108 * (1.0 - t * 0.42))
        y = 108 + t * 252
        spine.append((x, y))

    # Ink outer silhouette
    for i in range(len(spine) - 1):
        t = i / (len(spine) - 1)
        w = int(26 + 44 * math.sin(min(1.0, t * 1.15) * math.pi * 0.65))
        draw_thick_polyline(d, [spine[i], spine[i + 1]], w + 16, INK)

    # Base golden-ochre body
    for i in range(len(spine) - 1):
        t = i / (len(spine) - 1)
        w = int(26 + 44 * math.sin(min(1.0, t * 1.15) * math.pi * 0.65))
        col = (217, 146, 36, 255) if t < 0.7 else (234, 179, 8, 255)
        draw_thick_polyline(d, [spine[i], spine[i + 1]], w, col)

    # Top-left warm highlight ridge
    for i in range(2, len(spine) - 3):
        t = i / (len(spine) - 1)
        w = max(8, int((16 + 22 * math.sin(t * math.pi * 0.65)) * 0.52))
        x, y = spine[i]
        x2, y2 = spine[i + 1]
        draw_thick_polyline(
            d,
            [(x - 6, y - 5), (x2 - 6, y2 - 5)],
            w,
            (253, 224, 71, 210),
        )

    # Emerald-jade diamond dorsal scales along spine
    for i in range(4, len(spine) - 5, 4):
        x, y = spine[i]
        dx = spine[i + 1][0] - spine[i - 1][0]
        dy = spine[i + 1][1] - spine[i - 1][1]
        ang = math.atan2(dy, dx) + math.pi / 2
        sz = 16 if i < 28 else 19
        pts = [
            (x + math.cos(ang) * sz * 0.85, y + math.sin(ang) * sz * 0.85),
            (x + math.cos(ang + math.pi / 2) * sz * 0.55, y + math.sin(ang + math.pi / 2) * sz * 0.55),
            (x - math.cos(ang) * sz * 0.85, y - math.sin(ang) * sz * 0.85),
            (x - math.cos(ang + math.pi / 2) * sz * 0.55, y - math.sin(ang + math.pi / 2) * sz * 0.55),
        ]
        d.polygon(pts, fill=(34, 197, 94, 255), outline=INK, width=4)

    # Flared cobra-viper hood behind head
    hx, hy = 256, 365
    hood = [
        (hx - 78, hy - 38),
        (hx - 54, hy - 86),
        (hx, hy - 98),
        (hx + 54, hy - 86),
        (hx + 78, hy - 38),
        (hx + 48, hy + 8),
        (hx - 48, hy + 8),
    ]
    d.polygon(hood, fill=(180, 108, 18, 255), outline=INK, width=9)
    hood_inner = [
        (hx - 56, hy - 36),
        (hx - 36, hy - 72),
        (hx, hy - 80),
        (hx + 36, hy - 72),
        (hx + 56, hy - 36),
        (hx + 32, hy),
        (hx - 32, hy),
    ]
    d.polygon(hood_inner, fill=(245, 158, 11, 255), outline=INK, width=5)

    # Viper horns (left & right)
    for sign in (-1, 1):
        horn = [
            (hx + sign * 32, hy - 48),
            (hx + sign * 62, hy - 92),
            (hx + sign * 48, hy - 32),
        ]
        d.polygon(horn, fill=(254, 240, 138, 255), outline=INK, width=6)

    # Angular viper head facing down
    head = [
        (hx - 54, hy - 44),
        (hx, hy - 64),
        (hx + 54, hy - 44),
        (hx + 62, hy + 4),
        (hx + 28, hy + 52),
        (hx, hy + 62),
        (hx - 28, hy + 52),
        (hx - 62, hy + 4),
    ]
    d.polygon(head, fill=(234, 179, 8, 255), outline=INK, width=9)
    # Top-left head highlight
    d.polygon(
        [(hx - 42, hy - 36), (hx - 4, hy - 52), (hx + 18, hy - 32), (hx - 18, hy - 8)],
        fill=(254, 240, 138, 200),
    )

    # Emerald crest gem on forehead
    d.polygon(
        [(hx, hy - 38), (hx + 13, hy - 18), (hx, hy + 2), (hx - 13, hy - 18)],
        fill=(34, 197, 94, 255),
        outline=INK,
        width=4,
    )

    # Fierce glowing amber-red eyes
    for sign in (-1, 1):
        ex = hx + sign * 28
        ey = hy + 2
        d.polygon(
            [(ex - 15, ey - 8), (ex + 15, ey - 2), (ex + 8, ey + 12), (ex - 12, ey + 8)],
            fill=(239, 68, 68, 255),
            outline=INK,
            width=4,
        )
        d.ellipse((ex - 4, ey - 4, ex + 4, ey + 7), fill=(254, 249, 195, 255))

    # Open mouth & venomous curved white fangs + forked tongue
    d.polygon(
        [(hx - 26, hy + 38), (hx + 26, hy + 38), (hx + 16, hy + 68), (hx - 16, hy + 68)],
        fill=(127, 29, 29, 255),
        outline=INK,
        width=5,
    )
    # Forked crimson tongue
    draw_thick_polyline(d, [(hx, hy + 54), (hx, hy + 84), (hx - 12, hy + 102)], 7, (244, 63, 94, 255))
    draw_thick_polyline(d, [(hx, hy + 84), (hx + 12, hy + 102)], 7, (244, 63, 94, 255))
    # Twin fangs with venom tips
    for sign in (-1, 1):
        fx = hx + sign * 15
        d.polygon(
            [(fx - 6, hy + 38), (fx + 6, hy + 38), (fx + sign * 2, hy + 70)],
            fill=(255, 255, 255, 255),
            outline=INK,
            width=4,
        )
        d.ellipse((fx - 4, hy + 62, fx + 4, hy + 72), fill=(132, 204, 22, 255))

    out = img.resize((256, 256), Image.Resampling.LANCZOS)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out.save(out_path)
    print(f"Saved {out_path}")


def generate_sand_vulture(out_path: Path):
    S = 512
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    cx, cy = 256, 246

    # Tail feathers (top)
    for angle_deg in (-24, -12, 0, 12, 24):
        rad = math.radians(angle_deg - 90)
        tx = cx + math.cos(rad) * 145
        ty = cy + math.sin(rad) * 145
        feather = [
            (cx - 14, cy - 20),
            (tx - 16, ty),
            (tx + 16, ty),
            (cx + 14, cy - 20),
        ]
        d.polygon(feather, fill=(120, 53, 15, 255), outline=INK, width=7)

    # Wide spread wings (left & right) with layered primary feathers
    for sign in (-1, 1):
        # Outer dark bronze wing base
        wing = [
            (cx + sign * 24, cy - 28),
            (cx + sign * 125, cy - 92),
            (cx + sign * 224, cy - 42),
            (cx + sign * 212, cy + 28),
            (cx + sign * 155, cy + 56),
            (cx + sign * 75, cy + 38),
            (cx + sign * 22, cy + 16),
        ]
        d.polygon(wing, fill=(146, 64, 14, 255), outline=INK, width=9)

        # Mid golden-ochre wing coverts
        coverts = [
            (cx + sign * 28, cy - 18),
            (cx + sign * 118, cy - 72),
            (cx + sign * 188, cy - 30),
            (cx + sign * 134, cy + 22),
            (cx + sign * 40, cy + 12),
        ]
        d.polygon(coverts, fill=(217, 119, 6, 255), outline=INK, width=6)

        # Warm top highlight rim on leading edge
        draw_thick_polyline(
            d,
            [(cx + sign * 30, cy - 22), (cx + sign * 124, cy - 82), (cx + sign * 214, cy - 38)],
            12,
            (253, 224, 71, 220),
        )

        # Feathered wingtip notches
        for k in range(3):
            fx = cx + sign * (170 + k * 18)
            fy = cy + (-10 + k * 20)
            d.polygon(
                [(fx, fy - 12), (fx + sign * 36, fy + 8), (fx - sign * 6, fy + 16)],
                fill=(180, 83, 9, 255),
                outline=INK,
                width=5,
            )

    # Armored bronze chest / body
    d.ellipse((cx - 56, cy - 54, cx + 56, cy + 72), fill=(180, 83, 9, 255), outline=INK, width=9)
    d.ellipse((cx - 42, cy - 34, cx + 42, cy + 56), fill=(245, 158, 11, 255), outline=INK, width=6)

    # Golden breastplate collar
    collar = [
        (cx - 48, cy + 6),
        (cx + 48, cy + 6),
        (cx + 34, cy + 48),
        (cx, cy + 64),
        (cx - 34, cy + 48),
    ]
    d.polygon(collar, fill=(250, 204, 21, 255), outline=INK, width=6)
    d.polygon(
        [(cx, cy + 18), (cx + 12, cy + 36), (cx, cy + 52), (cx - 12, cy + 36)],
        fill=(6, 182, 212, 255),
        outline=INK,
        width=4,
    )

    # Sharp talons gripping forward
    for sign in (-1, 1):
        tx = cx + sign * 26
        ty = cy + 74
        for claw in (-10, 0, 10):
            d.polygon(
                [(tx + claw - 5, ty - 12), (tx + claw + 5, ty - 12), (tx + claw, ty + 22)],
                fill=(254, 243, 199, 255),
                outline=INK,
                width=4,
            )

    # Vulture head & solar crest facing downward
    d.ellipse((cx - 34, cy + 28, cx + 34, cy + 92), fill=(153, 27, 27, 255), outline=INK, width=8)
    # Solar crest feathers
    crest = [(cx - 22, cy + 32), (cx, cy + 4), (cx + 22, cy + 32)]
    d.polygon(crest, fill=(250, 204, 21, 255), outline=INK, width=6)

    # Fierce amber eyes
    for sign in (-1, 1):
        ex = cx + sign * 16
        ey = cy + 62
        d.ellipse((ex - 9, ey - 7, ex + 9, ey + 7), fill=(254, 240, 138, 255), outline=INK, width=4)
        d.ellipse((ex - 3, ey - 3, ex + 3, ey + 3), fill=INK)

    # Hooked ivory-gold beak
    beak = [
        (cx - 14, cy + 74),
        (cx + 14, cy + 74),
        (cx + 8, cy + 114),
        (cx, cy + 128),
        (cx - 10, cy + 108),
    ]
    d.polygon(beak, fill=(253, 224, 71, 255), outline=INK, width=7)

    out = img.resize((256, 256), Image.Resampling.LANCZOS)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out.save(out_path)
    print(f"Saved {out_path}")


def generate_great_pyramid(out_path: Path):
    # 640x640 -> 320x320 supersampled
    S = 640
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    cx, cy = 320, 340

    # Stepped sandstone pyramid tiers (bottom to top)
    tiers = [
        (248, 178, (180, 126, 56, 255), (217, 162, 82, 255)),
        (206, 148, (194, 138, 62, 255), (229, 175, 92, 255)),
        (162, 118, (209, 152, 70, 255), (240, 189, 104, 255)),
        (118, 86, (224, 166, 78, 255), (250, 204, 118, 255)),
    ]
    for idx, (hw, hh, shade_col, lit_col) in enumerate(tiers):
        y_off = cy - idx * 34
        # Full tier base
        pts = [
            (cx - hw, y_off + hh),
            (cx + hw, y_off + hh),
            (cx + hw * 0.84, y_off - hh * 0.72),
            (cx - hw * 0.84, y_off - hh * 0.72),
        ]
        d.polygon(pts, fill=shade_col, outline=INK, width=10)
        # Warm top-left lit face
        lit_pts = [
            (cx - hw, y_off + hh),
            (cx, y_off + hh),
            (cx, y_off - hh * 0.72),
            (cx - hw * 0.84, y_off - hh * 0.72),
        ]
        d.polygon(lit_pts, fill=lit_col, outline=INK, width=6)
        # Carved block joints
        for seg in (-0.45, 0.45):
            bx = cx + hw * seg
            d.line([(bx, y_off - hh * 0.72), (bx * 1.02 - cx * 0.02, y_off + hh)], fill=INK, width=4)

    # Recessed obsidian & gold portal arch at front-bottom
    portal_outer = [
        (cx - 58, cy + 178),
        (cx + 58, cy + 178),
        (cx + 46, cy + 72),
        (cx, cy + 48),
        (cx - 46, cy + 72),
    ]
    d.polygon(portal_outer, fill=(120, 53, 15, 255), outline=INK, width=9)
    portal_inner = [
        (cx - 38, cy + 178),
        (cx + 38, cy + 178),
        (cx + 30, cy + 88),
        (cx, cy + 68),
        (cx - 30, cy + 88),
    ]
    d.polygon(portal_inner, fill=(15, 23, 42, 255), outline=INK, width=7)
    # Glowing solar eye glyph inside arch
    d.ellipse((cx - 16, cy + 106, cx + 16, cy + 138), fill=(245, 158, 11, 255), outline=INK, width=4)
    d.ellipse((cx - 6, cy + 116, cx + 6, cy + 128), fill=(254, 249, 195, 255))

    # Royal crimson-gold banners flanking the portal
    for sign in (-1, 1):
        bx = cx + sign * 102
        by = cy + 68
        d.line([(bx, by - 42), (bx, by + 64)], fill=INK, width=9)
        banner = [
            (bx - 18, by - 28),
            (bx + 18, by - 28),
            (bx + 18, by + 34),
            (bx, by + 48),
            (bx - 18, by + 34),
        ]
        d.polygon(banner, fill=(185, 28, 28, 255), outline=INK, width=6)
        d.polygon(
            [(bx, by - 14), (bx + 9, by + 4), (bx, by + 22), (bx - 9, by + 4)],
            fill=(250, 204, 21, 255),
            outline=INK,
            width=3,
        )

    # Glowing Golden Solar Capstone (Pyramidion) at apex
    apex_y = cy - 228
    # Soft radial glow behind capstone
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((cx - 105, apex_y - 40, cx + 105, apex_y + 150), fill=(250, 204, 21, 95))
    glow = glow.filter(ImageFilter.GaussianBlur(18))
    img = Image.alpha_composite(img, glow)
    d = ImageDraw.Draw(img)

    cap_left = [(cx, apex_y), (cx - 88, apex_y + 114), (cx, apex_y + 132)]
    cap_right = [(cx, apex_y), (cx + 88, apex_y + 114), (cx, apex_y + 132)]
    d.polygon(cap_right, fill=(217, 119, 6, 255), outline=INK, width=9)
    d.polygon(cap_left, fill=(253, 224, 71, 255), outline=INK, width=9)
    # Solar crest jewel
    d.ellipse((cx - 14, apex_y + 44, cx + 14, apex_y + 72), fill=(254, 249, 195, 255), outline=INK, width=4)

    out = img.resize((320, 320), Image.Resampling.LANCZOS)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out.save(out_path)
    print(f"Saved {out_path}")


if __name__ == "__main__":
    generate_dune_viper(ROOT / "packages/client/public/assets/units/unit-dune_viper-front.png")
    generate_sand_vulture(ROOT / "packages/client/public/assets/units/unit-sand_vulture-front.png")
    generate_great_pyramid(ROOT / "packages/client/public/assets/arena/tower-great-pyramid.png")
