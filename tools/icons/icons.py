# The web app's icons from the game's logo (needs Pillow): python3 tools/icons/icons.py
# Run again when logo.webp changes; tools/pwa.ts puts the results next to the built game.
from pathlib import Path

from PIL import Image

HERE = Path(__file__).parent
logo = Image.open(HERE / 'logo.webp').convert('RGB')
CENTER = (1000, 982)  # of the lettering, in the logo's pixels
BACK = logo.getpixel((0, 0))


def icon(name, size, side):
    """A square of the logo, `side` of its pixels wide, on its own background."""
    square = Image.new('RGB', (side, side), BACK)
    square.paste(logo, (side // 2 - CENTER[0], side // 2 - CENTER[1]))
    square.resize((size, size), Image.LANCZOS).save(HERE / f'{name}.png', optimize=True)


# close round the lettering, so that it reads when small
for size in (192, 512):
    icon(f'icon-{size}', size, 1810)
# Android cuts any shape out of this one: everything lies in the middle circle, 80% across
icon('icon-maskable-512', 512, 2180)
