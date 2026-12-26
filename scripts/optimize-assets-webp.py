"""Generate crisp WebP UI thumbnails and full-resolution WebP combat assets.

Guarantees:
- Never upscales any source image (prevents blur).
- Keeps original PNGs untouched as fallbacks.
- Full-resolution WebP (quality=92, method=6, exact=True; lossless for small PNGs < 45 KB)
  for every PNG in assets/arena and assets/units so PixiJS renders identically crisp textures
  at a fraction of the byte size.
"""

from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_ASSETS = ROOT / "packages" / "client" / "public" / "assets"
CARDS_DIR = PUBLIC_ASSETS / "cards"
ARENA_DIR = PUBLIC_ASSETS / "arena"
UNITS_DIR = PUBLIC_ASSETS / "units"
UNIT_THUMBS_DIR = UNITS_DIR / "thumbs"

CARD_WEBP_SIZES = (96, 160, 240, 320, 512)
CARD_PNG_SIZES = (96, 160, 240)

SKIN_PREVIEW_UNITS = (
    "unit-al-homeland-bastion-front.png",
    "unit-aleix-dark-arc-front.png",
    "unit-elza-silver-frost-front.png",
    "unit-pauwl-abyssal-pirate-front.png",
    "unit-saasha-scarlet-front.png",
    "unit-viktor-unhooded-front.png",
    "unit-yso-shadow-panther-front.png",
)

SMALL_LOSSLESS_THRESHOLD_BYTES = 45 * 1024


def save_sharp_webp(img: Image.Image, out_path: Path, lossless: bool = False) -> int:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if lossless:
        img.save(out_path, format="WEBP", lossless=True, quality=100, method=6, exact=True)
    else:
        img.save(out_path, format="WEBP", quality=92, method=6, exact=True)
    return out_path.stat().st_size


def generate_card_webps() -> tuple[int, int]:
    total_src = 0
    total_out = 0
    base_cards = sorted(
        p
        for p in CARDS_DIR.glob("card-*.png")
        if not any(p.stem.endswith(f"-{s}") for s in CARD_PNG_SIZES)
    )

    for src_path in base_cards:
        total_src += src_path.stat().st_size
        stem = src_path.stem
        with Image.open(src_path) as img:
            rgba = img.convert("RGBA")
            src_w, src_h = rgba.size
            for size in CARD_WEBP_SIZES:
                if size > src_w:
                    continue
                if size == src_w and src_w == src_h:
                    processed = rgba
                else:
                    resized = rgba.resize((size, size), Image.Resampling.LANCZOS)
                    processed = resized.filter(
                        ImageFilter.UnsharpMask(radius=0.7, percent=40, threshold=2)
                    )
                out_path = CARDS_DIR / f"{stem}-{size}.webp"
                total_out += save_sharp_webp(processed, out_path, lossless=False)

    print(
        f"[cards] Processed {len(base_cards)} base portraits -> WebP thumbs total {total_out / 1024:.1f} KB"
    )
    return total_src, total_out


def generate_unit_ui_thumbs() -> int:
    UNIT_THUMBS_DIR.mkdir(parents=True, exist_ok=True)
    total_out = 0

    for filename in SKIN_PREVIEW_UNITS:
        src_path = UNITS_DIR / filename
        if not src_path.exists():
            print(f"[unit-thumbs] SKIP missing {filename}")
            continue
        with Image.open(src_path) as img:
            rgba = img.convert("RGBA")
            copy = rgba.copy()
            copy.thumbnail((128, 128), Image.Resampling.LANCZOS)
            copy = copy.filter(
                ImageFilter.UnsharpMask(radius=0.6, percent=35, threshold=2)
            )
            out_path = UNIT_THUMBS_DIR / f"{src_path.stem}-128.webp"
            total_out += save_sharp_webp(copy, out_path, lossless=False)

    # Crisp Tagi portrait for TagiGuideOverlay (displayed at 128-144px CSS -> 384px for 3x DPR)
    tagi_src = UNITS_DIR / "unit-tagi-front.png"
    if tagi_src.exists():
        with Image.open(tagi_src) as img:
            rgba = img.convert("RGBA")
            copy = rgba.copy()
            copy.thumbnail((384, 384), Image.Resampling.LANCZOS)
            if copy.size != rgba.size:
                copy = copy.filter(
                    ImageFilter.UnsharpMask(radius=0.6, percent=30, threshold=2)
                )
            out_path = UNIT_THUMBS_DIR / "unit-tagi-front-384.webp"
            total_out += save_sharp_webp(copy, out_path, lossless=False)

    print(f"[unit-thumbs] Generated UI preview thumbnails -> {total_out / 1024:.1f} KB")
    return total_out


def convert_combat_dir_to_webp(directory: Path, label: str) -> tuple[int, int, int]:
    pngs = sorted(directory.glob("*.png"))
    total_src = 0
    total_out = 0
    for src_path in pngs:
        src_size = src_path.stat().st_size
        total_src += src_size
        out_path = src_path.with_suffix(".webp")
        use_lossless = src_size < SMALL_LOSSLESS_THRESHOLD_BYTES
        with Image.open(src_path) as img:
            rgba = img.convert("RGBA")
            out_size = save_sharp_webp(rgba, out_path, lossless=use_lossless)
            # If lossless somehow grew larger than PNG, retry q=95 high-fidelity WebP
            if use_lossless and out_size > src_size:
                rgba.save(out_path, format="WEBP", quality=95, method=6, exact=True)
                out_size = out_path.stat().st_size
            total_out += out_size

    ratio = (1 - total_out / max(1, total_src)) * 100
    print(
        f"[{label}] {len(pngs)} files: {total_src / (1024 * 1024):.2f} MB PNG -> "
        f"{total_out / (1024 * 1024):.2f} MB WebP (-{ratio:.1f}%)"
    )
    return len(pngs), total_src, total_out


def main() -> None:
    generate_card_webps()
    generate_unit_ui_thumbs()
    convert_combat_dir_to_webp(ARENA_DIR, "arena")
    convert_combat_dir_to_webp(UNITS_DIR, "units")


if __name__ == "__main__":
    main()
