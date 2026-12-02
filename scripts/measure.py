"""Measure a specified normalized water ROI on a capture. Manually select body vs reflection."""
import sys,colorsys,statistics
from PIL import Image
im=Image.open(sys.argv[1]).convert('RGB')
x,y,r,b=map(float,sys.argv[2:6]);w,h=im.size
pixels=list(im.crop((int(w*x),int(h*y),int(w*r),int(h*b))).getdata())
hsv=[colorsys.rgb_to_hsv(*(c/255 for c in p)) for p in pixels]
print('n=%s H=%.1f S=%.3f V=%.3f (component medians)'%(len(pixels),statistics.median(p[0] for p in hsv)*360,statistics.median(p[1] for p in hsv),statistics.median(p[2] for p in hsv)))
