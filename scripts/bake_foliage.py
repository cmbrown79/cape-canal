"""Bake the original Eureka cutout atlas. Run with Python and Pillow from any cwd."""
from math import cos, sin, pi, sqrt
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw, ImageFilter


SIZE = 256
atlas = Image.new("RGBA", (4 * SIZE, 4 * SIZE))


def tint(color, scale):
    return tuple(min(255, max(0, round(c * scale))) for c in color)


def leaf(d, x, y, dx, dy, width, color):
    length = max(1, (dx * dx + dy * dy) ** .5)
    nx, ny = -dy * width / length, dx * width / length
    mid = (x + dx * .48, y + dy * .48)
    end = (x + dx, y + dy)
    d.polygon([(x, y), (mid[0] + nx, mid[1] + ny), end,
               (mid[0] - nx, mid[1] - ny)], fill=color)
    d.polygon([(x, y), (mid[0] - nx, mid[1] - ny), end], fill=tint(color, 1.18))


def spray(d, r, tile):
    # A woody spray viewed along its leader. Lower laterals carry shade and
    # the newest leaves catch the sky. Keep air between the terminal clusters
    # at the 16- and 32-texel mips, including on the fitted crossing crowns.
    base = [(94, 127, 63), (115, 132, 62), (79, 119, 72)][tile]
    stem = [(124, 246), (133, 184), (124, 125), (138, 66), (133, 24)]
    d.line(stem, fill=(89, 81, 52), width=8)
    d.line(stem[1:], fill=(124, 123, 73), width=2)
    for k, (y, spread) in enumerate([(197, 88), (171, 104), (144, 84),
                                       (114, 74), (87, 60), (60, 45), (39, 19)]):
        for side in (-1, 1):
            x = 129 + 5*sin(k*2.4)
            y0 = y + side*r.uniform(0, 12)
            reach = spread*r.uniform(.78, 1.04)
            end_y = y0 - r.uniform(20, 34)
            nodes = [(x, y0), (x+side*reach*.48, y0-9), (x+side*reach, end_y)]
            d.line(nodes, fill=tint((107, 104, 63), .71+.06*k), width=3)
            for tier in range(3):
                t = .32 + .28*tier
                cx = x + side*reach*t
                cy = y0 + (end_y-y0)*t
                light = .65 + .046*k + .12*tier + .10*side
                for m in range(6):
                    a = -.98 + .43*m + r.uniform(-.19, .19)
                    length = r.uniform(11, 24)*(1.18 if tile == 2 else 1)
                    leaf(d, cx+side*r.uniform(-4, 4), cy+r.uniform(-4, 4),
                         side*cos(a)*length, sin(a)*length-5,
                         r.uniform(2.5, 5.3), tint(base, light+r.uniform(-.20,.23)))


def bough(d, r):
    # Interior live-oak and shrub foliage. Each fork carries a substantial
    # tuft with a porous rim and its own shade, on a transparent backing.
    for j,(x,y,rx,ry) in enumerate([(112,180,36,31),(77,154,45,32),(166,146,54,38),
                                     (108,95,52,38),(183,83,39,36),(125,54,36,30)]):
        d.line([(126,248),(121,181),(x,y)],fill=(86,77,48),width=6)
        for k in range(94):
            a = r.random()*2*pi
            rad = sqrt(r.random())
            px,py = x+rx*rad*cos(a), y+ry*rad*sin(a)
            angle = a + r.uniform(-.65,.65)
            length = r.uniform(7,21)
            light = .77+.049*j-.23*rad*sin(a)+r.uniform(-.19,.19)
            leaf(d,px,py,cos(angle)*length,sin(angle)*length-3,r.uniform(3,6),
                 tint((88,117,60), light))


def fan(d, r, dry):
    origin = (125, 235)
    hub = (128, 172)
    d.line([origin, hub], fill=(125, 119, 65), width=4)
    for i in range(36):
        a = -1.40 + i * 2.8/35 + r.uniform(-.018, .018)
        length = (104 + 58*cos(a)) * r.uniform(.87, 1)
        c = tint((151, 120, 73) if dry else (101, 134, 54), r.uniform(.68, 1.18))
        def pt(t, angle):
            return (hub[0] + sin(angle)*length*t, hub[1] - cos(angle)*length*t + 12*t*t)
        left, right = pt(.61, a-.064), pt(.61, a+.064)
        end = pt(1, a + .045*sin(a))
        d.polygon([hub, left, end, right], c)
        d.polygon([hub, left, end], tint(c, .65))
        d.line([hub, end], tint(c, 1.13))


def feather(d, r):
    # The three narrow pinnae in each group share a midrib; the opening to
    # the next group is wider. Fine slits and broad notches survive at
    # different distances. The continuous rachis meets a solid petiole.
    d.line([(128,255),(128,159),(128,77),(128,6)], (154,153,85), width=6)
    for k in range(10):
        t = k/10
        y = 237-214*t
        reach = (38+76*sin(pi*(.12+.88*t)))*(1-.40*t)
        for side in (-1, 1):
            yy = y + (3 if side==1 else -2)
            for n in range(3):
                span = reach*(.82+.09*n)*r.uniform(.95,1.04)
                sweep = 16+16*t+4*n+5*sin(k*.9)
                bend = (128+side*span*.56, yy-n*3-sweep*.64)
                end = (128+side*span, yy-n*3-sweep+r.uniform(-3,3))
                root = (128, yy-n*3)
                w = 3.3+.9*(1-t)
                color = tint((94,132,63), (.78+.25*t+.13*side+.09*n)*r.uniform(.87,1.13))
                d.polygon([root,(bend[0],bend[1]+w),end,(bend[0],bend[1]-w)], color)
                d.polygon([root,(bend[0],bend[1]-w),end,bend], tint(color,1.18))
    leaf(d,128,29,1,-25,3,(140,156,77))


def skirt(d, r):
    # Attached dead fan bases overlap above the ragged free ends. Dark space
    # between lower strips reveals the boot and the shaded side of the trunk.
    for j in range(5):
        x = 15 + j*53 + r.uniform(-5, 5)
        y = r.uniform(8, 33)
        length = r.uniform(132, 195)
        sheath = tint((126,103,66), r.uniform(.72,1.10))
        d.polygon([(x-12,0),(x+8,0),(x+16,y+58),(x+2,y+96),(x-10,y+51)], sheath)
        for k in range(7):
            lean = (k-3)*8+r.uniform(-5,5)
            fall = length*r.uniform(.72,1.10)
            bend = (x+lean*.62, y+fall*.56)
            end = (x+lean*1.19+4*sin(k), y+fall)
            w = r.uniform(6.0,9.5)
            c = tint((153,125,81), r.uniform(.58,1.17))
            d.polygon([(x,y),(bend[0]-w,bend[1]),end,(bend[0]+w,bend[1])], c)
            d.line([(x,y),bend,end], fill=tint(c,1.26), width=2)


def grass(d, r, tile):
    for i in range(87 if tile != 10 else 48):
        x = r.gauss(128, 23)
        y = r.uniform(233, 249)
        side = r.uniform(-1, 1)
        lean = side * r.uniform(33, 106) + 8
        height = r.uniform(83, 222)*(1-.27*abs(side))
        width = r.uniform(1.25, 3.0)
        curve = [(x+lean*t**1.55, y-height*t+abs(lean)*.31*t*t) for t in (0,.36,.69,1)]
        green = [(87, 103, 48), (137, 126, 72), (74, 94, 49)][tile-8]
        c = tint(green, r.uniform(.61,1.37))
        for j in range(3):
            a, b = curve[j:j+2]
            w1, w2 = width*(1-j/3), width*(1-(j+1)/3)
            d.polygon([(a[0]-w1,a[1]),(a[0]+w1,a[1]),(b[0]+w2,b[1]),(b[0]-w2,b[1])],
                      tint(c, .73+.22*j))
        bx, by = curve[-1]
        if tile == 10 and i % 6 == 0:
            d.line([(bx,by), (bx+lean*.065,by-17)], (98,65,40), width=5)
        elif i % 4 == 0:
            for k in range(5):
                leaf(d,bx+lean*k*.009,by-2*k,(-1)**k*3+lean*.035,-6,1.4,(198,177,110))


def moss(d, r):
    for i in range(140):
        x = r.gauss(128, 43)
        y = r.uniform(6, 31)
        length = (1-min(.8, abs(x-128)/133))*r.uniform(52, 226)
        c = tint((123, 133, 101), r.uniform(.60, 1.28))
        curve = [(x+r.uniform(-5,5)+7*sin(j*.8+i), y+j*length/12) for j in range(13)]
        d.line(curve, c, width=r.choice((1,2,3)))
        for j in (2,5,8):
            xx, yy = curve[j]
            d.line([(xx,yy),(xx+5,yy+9),(xx+2,yy+19)],tint(c,.85), width=1)


def bark(d, r):
    d.rectangle((0,0,255,255), fill=(130, 119, 91))
    for _ in range(1500):
        x, y = r.randrange(256), r.randrange(-20,256)
        d.line([(x,y),(x+2,y+8),(x+r.randrange(-2,4),y+r.randrange(12,38))],
               tint((130,119,91),r.uniform(.60,1.33)),width=r.randrange(1,4))


def soil(im, r):
    # A periodic height field from octave grids, then grains and short pieces of litter.
    grids = [[[r.random() for _ in range(n)] for _ in range(n)] for n in (4,11,32)]
    def noise(x,y,g):
        n = len(g)
        u,v = x*n/SIZE,y*n/SIZE
        i,j = int(u),int(v)
        u,v = u-i,v-j
        return ((1-u)*g[j][i]+u*g[j][(i+1)%n])*(1-v) + ((1-u)*g[(j+1)%n][i]+u*g[(j+1)%n][(i+1)%n])*v
    px = im.load()
    for y in range(SIZE):
        for x in range(SIZE):
            shade = .52 + sum(w*noise(x,y,g) for w,g in zip((.43,.37,.26),grids)) + r.uniform(-.13,.13)
            px[x,y] = (*tint((181,173,151),shade),255)
    d = ImageDraw.Draw(im)
    for _ in range(2600):
        x,y = r.randrange(256),r.randrange(256)
        d.line([(x,y),(x+r.randrange(-2,3),y+r.randrange(1,6))],
               tint((148,136,107),r.uniform(.52,1.62)))


for tile in (0,1,2,3,4,5,6,7,8,9,10,11,12,13):
    r = Random(3701+tile)
    im = Image.new("RGBA", (SIZE, SIZE))
    d = ImageDraw.Draw(im)
    if tile < 3: spray(d,r,tile)
    elif tile == 3: moss(d,r)
    elif tile in (4,5): fan(d,r,tile==5)
    elif tile == 6: feather(d,r)
    elif tile == 7: bough(d,r)
    elif tile in (8,9,10): grass(d,r,tile)
    elif tile == 11: bark(d,r)
    elif tile == 13: skirt(d,r)
    else: soil(im,r)
    # Extend pigment into clear texels so mip filtering retains leaf color.
    alpha = im.getchannel("A")
    if tile in (0,1,2,4,6,7,13):
        # WebGL averages RGB even in zero-alpha texels when building mips.
        # Pull local leaf pigment into the gaps from coarser coverage-weighted
        # samples. Leave the alpha test and every painted edge intact.
        pigment = im.resize((1,1),Image.Resampling.BOX).convert("RGB")
        for size in (4,16,64,256):
            samples = im.resize((size,size),Image.Resampling.BOX)
            pigment = pigment.resize(samples.size,Image.Resampling.BILINEAR)
            weight = samples.getchannel("A").point(lambda a: min(255,6*a))
            pigment.paste(samples.convert("RGB"),mask=weight)
        # Coarse precision suffices in transparent space and compresses well.
        pigment = pigment.point(lambda c: min(255,8*round(c/8)))
        pigment.paste(im.convert("RGB"),mask=alpha)
    else:
        pigment = im.convert("RGB").filter(ImageFilter.MaxFilter(5))
        pigment.paste(im.convert("RGB"),mask=alpha)
    pigment.putalpha(alpha)
    atlas.paste(pigment, ((tile%4)*SIZE, (tile//4)*SIZE))

atlas.save(Path(__file__).resolve().parents[1] / "data/procedural-leaves.png", optimize=True)
