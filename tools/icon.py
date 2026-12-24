# Draws the icons of both apps from the two 64 x 64 pictures in tools/icon: python3 tools/icon.py
# skull-sword.png is the icon, skull.png stands in for it where 24 pixels or less are left.
import os
from PIL import Image

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
path = lambda *p: os.path.join(root, *p)
full = Image.open(path('tools', 'icon', 'skull-sword.png')).convert('RGBA')
head = Image.open(path('tools', 'icon', 'skull.png')).convert('RGBA')


def scaled(im, n):
    if n % im.width == 0:
        return im.resize((n, n), Image.NEAREST)
    # premultiplied, otherwise the transparent pixels darken the edge
    return im.convert('RGBa').resize((n, n), Image.LANCZOS).convert('RGBA')


def outlined(im, wide=2):
    """No background, but a thick outline in two tones, nearly black around dark violet, cut to a square.
    It is built from blocks of 2 x 2 dots, each tone is as many blocks wide as given."""
    n = 44
    alpha = Image.new('L', (2 * n, 2 * n))
    alpha.paste(im.getchannel('A'), (12, 12))
    solid = [(x, y) for y in range(n) for x in range(n) if alpha.crop((2 * x, 2 * y, 2 * x + 2, 2 * y + 2)).getbbox()]
    blocks = Image.new('RGBA', (n, n))
    for reach, tone in ((2 * wide, (4, 9, 13, 255)), (wide, (19, 13, 27, 255))):
        for x, y in solid:
            for dy in range(-reach, reach + 1):
                for dx in range(-reach, reach + 1):
                    if dx * dx + dy * dy <= (reach + .25) ** 2:
                        blocks.putpixel((x + dx, y + dy), tone)
    out = blocks.resize((2 * n, 2 * n), Image.NEAREST)
    out.alpha_composite(im, (12, 12))
    left, top, right, bottom = out.getbbox()
    side = max(right - left, bottom - top)
    square = Image.new('RGBA', (side, side))
    square.paste(out.crop((left, top, right, bottom)), ((side - right + left) // 2, (side - bottom + top) // 2))
    return square


thick = outlined(full)

# Windows and Linux
scaled(thick, 1024).save(path('desktop', 'build', 'icon.png'))
tiny = outlined(head, 1)  # a thinner outline leaves more dots for the skull
sizes = [scaled(tiny if n <= 24 else thick, n) for n in (256, 128, 64, 48, 32, 24, 16)]
sizes[0].save(path('desktop', 'build', 'icon.ico'), sizes=[i.size for i in sizes], append_images=sizes[1:])

# Android: 108 dp at 4 pixels each. Launchers cut a shape out of the middle 72 dp,
# three pixels per dot keep the tip of the sword and the pommel inside a circle of 66 dp.
res = path('android', 'app', 'src', 'main', 'res', 'drawable-nodpi')
os.makedirs(res, exist_ok=True)
front = Image.new('RGBA', (432, 432))
front.alpha_composite(scaled(full, 192), (120, 120))
front.save(os.path.join(res, 'icon_front.png'))

# Themed icons (Android 13): only the shape counts, dark pixels become holes
mono = Image.new('RGBA', full.size)
mono.putdata([(255, 255, 255, 255 if a and max(r, g, b) > 60 else 0) for r, g, b, a in full.getdata()])
for x in range(17, 40):
    for y in range(29, 41):  # the eyes glow, here they are holes too
        r, g, b, a = full.getpixel((x, y))
        if r > 150 and b < 130:
            mono.putpixel((x, y), (0, 0, 0, 0))
layer = Image.new('RGBA', (432, 432))
layer.alpha_composite(scaled(mono, 192), (120, 120))
layer.save(os.path.join(res, 'icon_mono.png'))

# Home screen widget: the same picture as on Windows
thick.resize((thick.width * 6, thick.height * 6), Image.NEAREST).save(os.path.join(res, 'widget.png'))
