"""Generate a crisp multi-resolution Windows app icon (desktop/app.ico)."""
import os
from PIL import Image, ImageDraw

OUT_PATH = os.path.join(os.path.dirname(__file__), "app.ico")


def make_icon() -> None:
    size = 512
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Deep cobalt rounded square background
    draw.rounded_rectangle([16, 16, size - 16, size - 16], radius=108, fill=(29, 78, 216, 255))
    # Subtle emerald bottom accent arc/band
    draw.rounded_rectangle([40, 40, size - 40, size - 40], radius=90, outline=(147, 197, 253, 180), width=10)

    # Stylized open book glyph (crisp white left/right pages + golden spine)
    draw.polygon([(112, 186), (244, 152), (244, 358), (112, 386)], fill=(255, 255, 255, 255))
    draw.polygon([(400, 186), (268, 152), (268, 358), (400, 386)], fill=(239, 246, 255, 255))
    draw.rectangle([244, 152, 268, 366], fill=(245, 158, 11, 255))

    # Subtle page lines
    for y_off in (210, 250, 290, 330):
        draw.line([(140, y_off + 12), (220, y_off - 6)], fill=(191, 219, 254, 255), width=9)
        draw.line([(292, y_off - 6), (372, y_off + 12)], fill=(147, 197, 253, 255), width=9)

    img.save(OUT_PATH, format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print(f"Generated {OUT_PATH} ({os.path.getsize(OUT_PATH)} bytes)")


if __name__ == "__main__":
    make_icon()
