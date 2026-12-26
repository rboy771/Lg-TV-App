# Python 2.7 on ARM webOS. UI plane only. No file output.
from __future__ import print_function
import ctypes as c,os,time,re,sys
U=c.c_uint32
P=c.c_void_p
class Surface(c.Structure):
    _fields_=[('unused',U),('buffer',P),('pad',U*261),('sid',U),('reserve',U*34)]
def grab():
    if c.sizeof(P)!=4:raise ValueError()
    g=c.CDLL('libgm.so.1')
    w,h=c.c_uint16(),c.c_uint16()
    if g.GM_GetGraphicResolution(c.byref(w),c.byref(h)) or (w.value,h.value)!=(1920,1080):raise ValueError()
    s=Surface()
    if g.GM_CreateSurface(1920,1080,0,c.byref(s)):raise ValueError()
    try:
        x,y=U(1920),U(1080)
        if not s.buffer:raise ValueError()
        if g.GM_CaptureGraphicScreen(s.sid,c.byref(x),c.byref(y)):raise ValueError()
        if (x.value,y.value)!=(1920,1080):raise ValueError()
        # Read only luminance proxy, skipping the centre of the UI.
        def strip(a,b):
            return ''.join(c.string_at(s.buffer+7680*i,7680)[1::4] for i in range(a,b))
        return [(0,strip(0,420)),(620,strip(620,1080))]
    finally:g.GM_DestroySurface(s.sid)
def lines(mask):
    start=None
    for i in range(len(mask)//1920+1):
        n=mask[i*1920:i*1920+1920].count(chr(0))
        if 6<=n<=1200:
            if start is None:start=i
        elif start is not None:
            if 13<=i-start<=95:yield start,i
            start=None
def scan(panels):
    table=''.join(chr(0 if n>=184 else 255) for n in range(256))
    boxes=[]
    for base,raw in panels:
        m=raw.translate(table)
        for a,b in lines(m):
            stripe=m[1920*a:1920*b]
            if stripe.count(chr(0))>0.40*len(stripe):continue
            # Split widely separated labels, including opposite ends of the timeline.
            spans=[]
            for col in range(0,1920,12):
                if not any(chr(0) in stripe[i:i+12] for i in range(col,len(stripe),1920)):continue
                if not spans or col-spans[-1][1]>max(65,(b-a)*2):spans.append([col,col+12])
                else:spans[-1][1]=col+12
            for x,z in spans:
                if z-x<36 or z-x>1548:continue
                part=''.join(chr(255)*10+stripe[i+x:i+z]+chr(255)*10 for i in range(0,len(stripe),1920))
                boxes.append((base+a,b-a,x,z-x+20,part))
    if not boxes or len(boxes)>28:return
    lib=c.CDLL('libtesseract.so.3')
    api=lib.TessBaseAPICreate()
    if not api:return
    try:
        if lib.TessBaseAPIInit2(api,'/usr/share/','eng',0):return
        lib.TessBaseAPISetPageSegMode(api,7)
        # Include large headings and compact timestamp labels first.
        boxes.sort(key=lambda b:(b[1]<25 and b[3]>320,-b[1]))
        for y,h,x,w,part in boxes[:12]:
            border=chr(255)*(w*10)
            pixels=border+part+border
            lib.TessBaseAPISetImage(api,pixels,w,h+20,1,w)
            p=lib.TessBaseAPIGetUTF8Text(api)
            if not p:continue
            try:t=c.string_at(p).strip()
            finally:lib.TessDeleteText(p)
            score=lib.TessBaseAPIMeanTextConf(api)
            if score<46 or len(t)>120 or not t or any(ord(k)<32 for k in t):continue
            print('%s\t%s\t%s\t%s\t%s'%(y,h,x,score,t))
    finally:
        lib.TessBaseAPIEnd(api)
        lib.TessBaseAPIDelete(api)
if __name__=='__main__':
    if sys.argv[1:]==['--synthetic']:
        # Test input is two raw monochrome strips generated from invented text.
        scan([(0,sys.stdin.read(1920*420)),(620,sys.stdin.read(1920*460))])
    elif sys.argv[1:]==['--paused'] and sys.stdin.readline()=='PAUSE\n':
        scan(grab())
