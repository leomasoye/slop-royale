import os
from PIL import Image, ImageDraw

BASE = r"packages/client/public/assets/arena"
INK = (20, 17, 15, 255)


def make_training_bridge(out_path: str) -> None:
    """Pont d'entraînement rustique en planches de chêne et rondins liés de fer (256x280)."""
    w, h = 512, 560
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    # Tablier de madriers de chêne chaud
    d.rounded_rectangle(
        [88, 28, 424, 532],
        radius=16,
        fill=(152, 86, 36, 255),
        outline=INK,
        width=10,
    )
    num_planks = 7
    plank_h = (532 - 36) / num_planks
    for i in range(num_planks):
        y0 = int(34 + i * plank_h)
        y1 = int(y0 + plank_h - 4)
        col = (196, 120, 52, 255) if i % 2 == 0 else (172, 98, 40, 255)
        d.rounded_rectangle(
            [96, y0, 416, y1], radius=8, fill=col, outline=INK, width=6
        )
        d.line([110, y0 + 8, 402, y0 + 8], fill=(238, 172, 92, 255), width=5)
        for rx in (118, 394):
            cy = (y0 + y1) // 2
            d.ellipse(
                [rx - 7, cy - 7, rx + 7, cy + 7],
                fill=(71, 85, 105, 255),
                outline=INK,
                width=4,
            )

    # Traverse d'entraînement centrale (bandes de fer)
    for band_y in (165, 390):
        d.rectangle(
            [92, band_y - 8, 420, band_y + 8],
            fill=(71, 85, 105, 255),
            outline=INK,
            width=4,
        )

    # Garde-corps latéraux en rondins de bois et ferrures
    for x0, x1 in [(34, 106), (406, 478)]:
        d.rounded_rectangle(
            [x0, 20, x1, 540],
            radius=18,
            fill=(112, 62, 26, 255),
            outline=INK,
            width=10,
        )
        d.rounded_rectangle(
            [x0 + 10, 32, x0 + 28, 528],
            radius=8,
            fill=(164, 98, 44, 255),
        )
        # Poteaux carrés en bois cloutés aux extrémités et au milieu
        for py in (22, 185, 345, 488):
            ph = 52 if py in (22, 488) else 44
            d.rounded_rectangle(
                [x0 - 4, py, x1 + 4, py + ph],
                radius=10,
                fill=(146, 82, 34, 255),
                outline=INK,
                width=7,
            )
            d.rounded_rectangle(
                [x0 + 6, py + 7, x1 - 12, py + 17],
                radius=4,
                fill=(217, 144, 72, 255),
            )

    im = im.resize((256, 280), Image.Resampling.LANCZOS)
    im.save(out_path)


def make_training_tower(out_path: str) -> None:
    """Bastion d'entraînement renforcé bois & pierre avec cible d'archerie (320x340)."""
    w, h = 640, 680
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    # Corps du bastion en pierre taillée + renforts bois
    d.rounded_rectangle(
        [116, 294, 524, 638],
        radius=36,
        fill=(146, 138, 124, 255),
        outline=INK,
        width=12,
    )
    # Ombre cel-shading à droite
    d.polygon(
        [(390, 298), (518, 298), (518, 620), (390, 632)],
        fill=(108, 100, 88, 255),
    )
    d.rounded_rectangle([116, 294, 524, 638], radius=36, outline=INK, width=12)

    # Assises de maçonnerie
    for row_y in [374, 456, 540]:
        d.line([122, row_y, 518, row_y], fill=INK, width=6)
    for vx, vy0, vy1 in [
        (225, 298, 374),
        (415, 298, 374),
        (180, 374, 456),
        (460, 374, 456),
        (190, 456, 540),
        (450, 456, 540),
        (235, 540, 632),
        (405, 540, 632),
    ]:
        d.line([vx, vy0, vx, vy1], fill=INK, width=6)

    # Poutres latérales en chêne cloutées de fer (look camp d'entraînement)
    for px0, px1 in [(118, 152), (488, 522)]:
        d.rounded_rectangle(
            [px0, 310, px1, 622],
            radius=10,
            fill=(152, 86, 36, 255),
            outline=INK,
            width=7,
        )
        for ry in (348, 436, 524, 594):
            cx = (px0 + px1) // 2
            d.ellipse(
                [cx - 6, ry - 6, cx + 6, ry + 6],
                fill=(71, 85, 105, 255),
                outline=INK,
                width=4,
            )

    # Grande cible d'archerie peinte / fixée au centre de la façade
    tcx, tcy = 320, 488
    target_rings = [
        (86, (120, 62, 24, 255)),  # cadre bois
        (76, (250, 240, 215, 255)),  # blanc parchemin
        (56, (220, 38, 38, 255)),  # rouge vif
        (36, (250, 240, 215, 255)),  # blanc parchemin
        (18, (234, 179, 8, 255)),  # cœur or
    ]
    for rad, col in target_rings:
        d.ellipse(
            [tcx - rad, tcy - rad, tcx + rad, tcy + rad],
            fill=col,
            outline=INK,
            width=6 if rad >= 76 else 4,
        )

    # Collier en chêne cerclé de fer sous les créneaux
    d.rounded_rectangle(
        [90, 272, 550, 326],
        radius=16,
        fill=(180, 104, 42, 255),
        outline=INK,
        width=10,
    )
    for bx in [130, 225, 320, 415, 510]:
        d.rectangle(
            [bx - 12, 280, bx + 12, 318],
            fill=(71, 85, 105, 255),
            outline=INK,
            width=5,
        )

    # Créneaux renforcés bois & pierre
    for mx in [100, 208, 320, 432]:
        mw = 86
        d.rounded_rectangle(
            [mx, 226, mx + mw, 280],
            radius=14,
            fill=(196, 188, 174, 255),
            outline=INK,
            width=10,
        )
        d.rounded_rectangle(
            [mx + 10, 234, mx + mw - 18, 248],
            radius=6,
            fill=(245, 240, 230, 255),
        )

    # Toit pavillon orange/cuivre d'entraînement
    roof_dark = (180, 83, 9, 255)
    roof_mid = (234, 88, 12, 255)
    roof_hi = (251, 146, 60, 255)
    d.polygon(
        [(320, 74), (512, 242), (128, 242)],
        fill=roof_mid,
        outline=INK,
        width=12,
    )
    d.polygon([(320, 82), (320, 236), (140, 236)], fill=roof_hi)
    d.polygon([(320, 82), (500, 236), (320, 236)], fill=roof_dark)
    d.polygon([(320, 74), (512, 242), (128, 242)], outline=INK, width=12)
    for ry in [134, 172, 208]:
        span = int((ry - 74) * 1.07)
        d.line([320 - span, ry, 320 + span, ry], fill=INK, width=5)

    # Cimier cible dorée au sommet
    d.rectangle([312, 42, 328, 82], fill=(120, 62, 24, 255), outline=INK, width=6)
    d.ellipse([284, 14, 356, 86], fill=(250, 204, 21, 255), outline=INK, width=9)
    d.ellipse([298, 28, 342, 72], fill=(220, 38, 38, 255), outline=INK, width=5)
    d.ellipse([311, 41, 329, 59], fill=(254, 249, 195, 255), outline=INK, width=4)

    im = im.resize((320, 340), Image.Resampling.LANCZOS)
    im.save(out_path)


def main() -> None:
    os.makedirs(BASE, exist_ok=True)
    make_training_bridge(os.path.join(BASE, "bridge-training.png"))
    make_training_tower(os.path.join(BASE, "tower-training.png"))
    print("Generated bridge-training.png and tower-training.png")


if __name__ == "__main__":
    main()
