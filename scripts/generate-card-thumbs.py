from pathlib import Path
from PIL import Image, ImageFilter

CARDS_DIR = Path(__file__).resolve().parent.parent / "packages" / "client" / "public" / "assets" / "cards"
TARGET_SIZES = (96, 160, 240)
BASE_CARDS = (
    "card-al.png",
    "card-al-homeland-bastion.png",
    "card-aleix.png",
    "card-aleix-dark-arc.png",
    "card-antonn.png",
    "card-batys.png",
    "card-drogon.png",
    "card-eeve.png",
    "card-elza.png",
    "card-elza-silver-frost.png",
    "card-lantoin.png",
    "card-leoy.png",
    "card-pauwl.png",
    "card-pauwl-abyssal-pirate.png",
    "card-saasha.png",
    "card-saasha-scarlet.png",
    "card-samael.png",
    "card-tagi.png",
    "card-viktor.png",
    "card-viktor-unhooded.png",
    "card-yso.png",
    "card-yso-shadow-panther.png",
)


def main() -> None:
    for filename in BASE_CARDS:
        src_path = CARDS_DIR / filename
        if not src_path.exists():
            raise FileNotFoundError(f"Missing base card image: {src_path}")

        stem = src_path.stem
        with Image.open(src_path) as img:
            rgba = img.convert("RGBA")
            for size in TARGET_SIZES:
                resized = rgba.resize((size, size), Image.Resampling.LANCZOS)
                sharpened = resized.filter(
                    ImageFilter.UnsharpMask(radius=0.8, percent=45, threshold=2)
                )
                out_path = CARDS_DIR / f"{stem}-{size}.png"
                sharpened.save(out_path, format="PNG", optimize=True)
                print(f"Generated {out_path.name} ({size}x{size})")


if __name__ == "__main__":
    main()
