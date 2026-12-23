# Draws the app icons from one frame of the hero: python3 tools/icon.py <Kamarkos.png>
import sys
from PIL import Image, ImageDraw
f = Image.open(sys.argv[1]).convert('RGBA').crop((0, 0, 58, 46))
f = f.crop(f.getbbox())
def icon(size, pad, bg=True, round_=0):
    n = 48
    im = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    if bg:
        px = im.load()
        for y in range(n):
            for x in range(n):
                d = (((x - 23.5) ** 2 + (y - 25) ** 2) ** .5) / 29
                k = max(0, 1 - int(d * 7) / 7)
                px[x, y] = (int(13 + 95 * k), int(10 + 4 * k), int(26 + 8 * k), 255)
        if round_:
            m = Image.new('L', (n, n), 0)
            ImageDraw.Draw(m).rounded_rectangle((0, 0, n - 1, n - 1), round_, fill=255)
            im.putalpha(m)
    h = f if pad else f.resize((f.width, f.height))
    im.alpha_composite(h, ((n - h.width) // 2, (n - h.height) // 2))
    return im.resize((size, size), Image.NEAREST if size % n == 0 else Image.LANCZOS)
icon(768, 0, True, 8).save('desktop/build/icon.png')
b = icon(256, 0, True, 8)
b.save('desktop/build/icon.ico', sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
# adaptive icon: the middle two thirds are always visible
fg = Image.new('RGBA', (72, 72), (0, 0, 0, 0))
fg.alpha_composite(f, ((72 - f.width) // 2, (72 - f.height) // 2))
fg.resize((432, 432), Image.NEAREST).save('android/app/src/main/res/drawable/icon_front.png')
print(f.size)
