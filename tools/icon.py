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


# Windows and Linux: no background
scaled(full, 1024).save(path('desktop', 'build', 'icon.png'))
sizes = [scaled(head if n <= 24 else full, n) for n in (256, 128, 64, 48, 32, 24, 16)]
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

# Home screen widget: no background, but an outline of four dots instead of one, and no empty edge around it
thick = Image.new('RGBA', (68, 68))
for y in range(-3, 4):
    for x in range(-3, 4):
        if x * x + y * y <= 10:
            thick.paste((11, 9, 20, 255), (x + 2, y + 2), full.getchannel('A'))
thick.alpha_composite(full, (2, 2))
thick.resize((544, 544), Image.NEAREST).save(os.path.join(res, 'widget.png'))
