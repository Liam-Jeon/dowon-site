import numpy as np
from PIL import Image, ImageDraw, ImageFilter
src='/home/user/dowon-site/framer-components/assets/kitchen-base.jpg'
im=Image.open(src).convert('RGB'); W,H=im.size
a=np.asarray(im).astype(np.float32)/255
lin=np.where(a<=0.04045,a/12.92,((a+0.055)/1.055)**2.4)
L=(lin*[0.2126,0.7152,0.0722]).sum(2)
mx=a.max(2); mn=a.min(2); sat=(mx-mn)/(mx+1e-4)
Y=(a*[0.2126,0.7152,0.0722]).sum(2)*255
def poly(pts):
    m=Image.new('L',(W,H),0); ImageDraw.Draw(m).polygon(pts,fill=255); return np.asarray(m)/255.
doorP=np.clip(poly([(145,703),(690,743),(690,1139),(145,985)])
 +poly([(689,687),(1086,684),(1086,897),(1016,902),(1016,717),(689,704)])
 +poly([(432,278),(1036,317),(1036,511),(432,506)]),0,1)
doors=doorP*(Y>150)*(sat<0.12)
tall=poly([(1037,318),(1092,309),(1521,252),(1521,978),(1092,901),(1088,901),(1088,681),(1037,682)])
tall=tall*(1-poly([(1092,503),(1363,503),(1363,691),(1092,691)]))*(Y>75)*(sat<0.12)
stoneP=np.clip(poly([(139,684),(1016,712),(1016,722),(690,742),(139,701)])
 +poly([(690,741),(1016,719),(1016,1090),(690,1142)])
 +poly([(137,506),(1036,511),(1036,686),(137,684)]),0,1)
stoneP=stoneP*(1-poly([(370,585),(690,590),(690,722),(370,705)]))
stone=stoneP*(Y>48)*(Y<205)*(sat<0.13)
# cleanup: open/close via filters
def clean(m,k=5):
    p=Image.fromarray((m*255).astype(np.uint8))
    p=p.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3))  # close
    p=p.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))  # open
    p=p.filter(ImageFilter.GaussianBlur(0.8))
    return np.asarray(p)/255.
doors=clean(doors)*doorP; tall=clean(tall); stone=clean(stone)*stoneP
mask=np.stack([doors,tall,stone],2)
Image.fromarray((mask*255).astype(np.uint8)).save('/home/user/dowon-site/framer-components/assets/kitchen-mask.png',optimize=True)
# masked blur shading maps
def mblur(m,s):
    r=int(s*3); k=np.exp(-np.arange(-r,r+1)**2/(2*s*s)); k/=k.sum()
    def g(x):
        x=np.apply_along_axis(lambda v: np.convolve(v,k,'same'),1,x)
        return np.apply_along_axis(lambda v: np.convolve(v,k,'same'),0,x)
    return g(L*m)/(g(m)+1e-5)
out=[]
for m,s in ((doors,4),(tall,6),(stone,10)):
    b=mblur(m,s); b=np.where(m>0.01,b,0)
    mean=(L*m).sum()/m.sum(); print('mean',mean)
    out.append(np.clip(b/mean*0.5,0,1))
sh=np.stack(out,2)
Image.fromarray((sh*255).astype(np.uint8)).save('/home/user/dowon-site/framer-components/assets/kitchen-shade.png',optimize=True)
ov=(a*0.4+mask*0.6)
Image.fromarray((np.clip(ov,0,1)*255).astype(np.uint8)).resize((1000,641)).save('ov.png')
