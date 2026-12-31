# 撮影した画像を README 用にまとめる: python3 tools/encode.py <撮影フォルダ>
import glob, os, sys
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
SRC = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'docs', 'images')
IDS = ['snow', 'leaves', 'moss', 'mud', 'shallow', 'stone', 'sand']
def load(n):  # 透けている所は、画面と同じ藍色の上に置く
    i = Image.open(f'{SRC}/{n}').convert('RGBA'); return Image.alpha_composite(Image.new('RGBA', i.size, (22, 32, 58, 255)), i).convert('RGB')
def save(im, name, q=86): im.save(f'{OUT}/{name}', quality=q, **({'method': 5} if name.endswith('webp') else {'optimize': True, 'progressive': True}))
def fit(im, w): return im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
def grid(ims, cols, w, gap=6, bg=(22, 32, 58)):
    ims = [fit(i, w) for i in ims]; h = max(i.height for i in ims); rows = -(-len(ims) // cols)
    m = Image.new('RGB', (cols * w + (cols - 1) * gap, rows * h + (rows - 1) * gap), bg)
    for k, i in enumerate(ims): m.paste(i, (k % cols * (w + gap), k // cols * (h + gap)))
    return m
def split(names, w=1600):  # 同じ場面を斜めの帯に分けて、途中の絵を並べる
    ims = [fit(load(n), w) for n in names]; h = ims[0].height; out = ims[0].copy(); n = len(ims); slant = 90
    px = Image.new('L', (w, h)); from PIL import ImageDraw
    for k in range(1, n):
        x = w * k / n; px.paste(0, (0, 0, w, h)); ImageDraw.Draw(px).polygon([(x + slant / 2, 0), (w + slant, 0), (w + slant, h), (x - slant / 2, h)], fill=255); out.paste(ims[k], (0, 0), px)
        ImageDraw.Draw(out).line([(x + slant / 2, 0), (x - slant / 2, h)], fill=(255, 255, 255), width=4)
    return out
def clip(id_):
    f = [fit(Image.open(p).convert('RGB'), 520) for p in sorted(glob.glob(f'{SRC}/clip-{id_}/*.jpg'))]
    if f: f[0].save(f'{OUT}/walk-{id_}.webp', save_all=True, append_images=f[1:], duration=[83] * (len(f) - 1) + [900], loop=0, quality=58, method=4)
def stills(_):
    save(load('hero.png'), 'hero.jpg', 88); save(load('og.png'), 'og.jpg', 85)
    for n in ['play-leaves', 'play-stone', 'end', 'lab-ja', 'lab-en']: save(fit(load(n + '.png'), 1280), n + '.jpg')
    save(load('map.png'), 'map.jpg', 82)
    save(split([f'view-{i}.png' for i in (1, 2, 3, 4, 5, 0)]), 'split.jpg')
    for i in range(7): save(fit(load(f'view-{i}.png'), 640), f'view-{i}.jpg')
    c = load('pipe-comp.png'); c = c.resize((960, 600)); save(grid([c, load('view-3.png'), load('pipe-shade.png'), load('pipe-refl.png'), load('pipe-ground.png'), load('view-0.png')], 3, 530), 'pipeline.jpg')
    save(fit(load('tiles.png'), 1680), 'tiles.jpg'); save(fit(load('art.png'), 1600), 'art.jpg'); save(fit(load('actors.png'), 1600), 'actors.jpg')
    s = load('stamps.png'); save(s.crop((round(s.width * .2), round(s.height * .2), round(s.width * .81), round(s.height * .8))), 'stamps.jpg'); save(grid([load(f'light-{i}.png') for i in range(4)], 4, 400), 'light.jpg')
    for l in ('ja', 'en'): save(grid([load(f'section-{n}-{k}-{l}.png') for n in ('snow', 'mud', 'sand') for k in (0, 1)], 2, 790), f'section-{l}.jpg', 90)
    for i in IDS:
        if os.path.exists(f'{SRC}/time-{i}-60.png'): save(grid([load(f'time-{i}-{t}.png') for t in (0, 10, 30, 60)], 4, 400), f'time-{i}.jpg')
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    with ProcessPoolExecutor(4) as ex: jobs = [ex.submit(stills, 0)] + [ex.submit(clip, i) for i in IDS]; [j.result() for j in jobs]
    for f in sorted(os.listdir(OUT)): print(f, os.path.getsize(f'{OUT}/{f}') // 1024, 'KB')
