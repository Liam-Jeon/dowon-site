import * as React from "react"
import { useEffect, useMemo, useRef, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { addPropertyControls, ControlType, RenderTarget } from "framer"

/*
 * STOSA Kitchen Configurator
 * Photo-based material simulation: the original studio photograph is kept,
 * and only the doors, tall units and stone are re-materialised in linear light
 * using precomputed region masks and shading maps (no 3D, no rotation).
 */

const FONT = `"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif`
const IMG_W = 2000
const IMG_H = 1283

type Swatch = { name: string; hex: string; hex2?: string }
type Material = { id: number; key: string; name: string; sub: string; swatches: Swatch[] }
type Stone = { name: string; type: number; base: string; vein: string; accent: string; amt: number; scale: number; polish: number }

const MATERIALS: Material[] = [
    {
        id: 0, key: "fluted", name: "골골이", sub: "플루티드 도장",
        swatches: [
            { name: "퓨어 화이트", hex: "#E9E8E3" },
            { name: "크림", hex: "#E6DECD" },
            { name: "실크 그레이", hex: "#BDBAB3" },
            { name: "샌드", hex: "#CDBCA2" },
            { name: "모카", hex: "#8E7765" },
            { name: "세이지", hex: "#A3AD98" },
            { name: "올리브", hex: "#6F7258" },
            { name: "테라코타", hex: "#A8644A" },
            { name: "더스티 블루", hex: "#8796A3" },
            { name: "차콜", hex: "#4A4A4A" },
            { name: "네이비", hex: "#2C3442" },
            { name: "블랙", hex: "#1E1E1E" },
        ],
    },
    {
        id: 1, key: "matt", name: "무광 도장", sub: "매트 래커",
        swatches: [
            { name: "퓨어 화이트", hex: "#ECEBE6" },
            { name: "아이보리", hex: "#E4DCCB" },
            { name: "라이트 그레이", hex: "#C9C8C4" },
            { name: "그레이지", hex: "#B5ADA2" },
            { name: "캐시미어", hex: "#CFC3B3" },
            { name: "클레이", hex: "#9C7E6A" },
            { name: "러스트", hex: "#8A4E37" },
            { name: "올리브", hex: "#6E7056" },
            { name: "포레스트", hex: "#33443A" },
            { name: "페트롤", hex: "#2F4B53" },
            { name: "미드나잇", hex: "#252B36" },
            { name: "블랙", hex: "#1C1C1C" },
        ],
    },
    {
        id: 2, key: "gloss", name: "유광 도장", sub: "하이글로스 래커",
        swatches: [
            { name: "화이트", hex: "#EEEEEB" },
            { name: "크림", hex: "#E8DFCC" },
            { name: "샴페인 베이지", hex: "#D2C1A6" },
            { name: "펄 그레이", hex: "#A9A9A6" },
            { name: "스모크 블루", hex: "#5D6E7C" },
            { name: "버건디", hex: "#5E1F27" },
            { name: "테라 레드", hex: "#8B3A2B" },
            { name: "보틀 그린", hex: "#1F3A30" },
            { name: "페트롤", hex: "#22414A" },
            { name: "네이비", hex: "#1C2738" },
            { name: "앤트러사이트", hex: "#33363A" },
            { name: "블랙", hex: "#151515" },
        ],
    },
    {
        id: 3, key: "pet", name: "PET", sub: "슈퍼매트 PET",
        swatches: [
            { name: "스노우", hex: "#EDEDEA" },
            { name: "밀크", hex: "#E7E2D7" },
            { name: "캐시미어", hex: "#D8CFC1" },
            { name: "라이트 그레이", hex: "#C3C3C0" },
            { name: "스톤", hex: "#A6A099" },
            { name: "토프", hex: "#8F8378" },
            { name: "세이지", hex: "#9AA391" },
            { name: "더스티 블루", hex: "#7D8C98" },
            { name: "모스", hex: "#4F5644" },
            { name: "그래파이트", hex: "#46484B" },
            { name: "딥 브라운", hex: "#3D312A" },
            { name: "블랙", hex: "#202020" },
        ],
    },
    {
        id: 4, key: "wood", name: "무늬목", sub: "천연 베니어",
        swatches: [
            { name: "애쉬 화이트", hex: "#D8C6A8", hex2: "#B9A482" },
            { name: "화이트 오크", hex: "#CDB48F", hex2: "#A88D68" },
            { name: "내추럴 오크", hex: "#B8925F", hex2: "#8A6639" },
            { name: "허니 오크", hex: "#C08A4E", hex2: "#93622F" },
            { name: "스모크 오크", hex: "#8A7257", hex2: "#5B4733" },
            { name: "티크", hex: "#9A6A3E", hex2: "#6C4424" },
            { name: "엘름", hex: "#8C6A4C", hex2: "#634631" },
            { name: "월넛", hex: "#6E4E36", hex2: "#45301F" },
            { name: "다크 월넛", hex: "#4A3426", hex2: "#2A1C13" },
            { name: "에보니", hex: "#3A3430", hex2: "#1B1816" },
        ],
    },
    {
        id: 5, key: "glass", name: "유리", sub: "래커드 글라스",
        swatches: [
            { name: "엑스트라 화이트", hex: "#E6E8E6" },
            { name: "크림", hex: "#DDD5C4" },
            { name: "샴페인", hex: "#C9B79A" },
            { name: "로즈 골드", hex: "#B8907E" },
            { name: "브론즈", hex: "#6B5848" },
            { name: "스모크 그레이", hex: "#55585A" },
            { name: "세이지", hex: "#7E8B7B" },
            { name: "딥 그린", hex: "#24372F" },
            { name: "블랙", hex: "#121212" },
        ],
    },
]

// stone types: 0 marble, 1 quartz speckle, 2 concrete/ceramic, 3 granite, 4 terrazzo, 5 wood top
const STONE_GROUPS: { name: string; items: Stone[] }[] = [
    {
        name: "천연 대리석",
        items: [
            { name: "비앙코 카라라", type: 0, base: "#E6E5E2", vein: "#8E9296", accent: "#B9BCBE", amt: 0.55, scale: 1.2, polish: 0.5 },
            { name: "칼라카타 골드", type: 0, base: "#EEEBE5", vein: "#8C7C63", accent: "#C8B999", amt: 0.85, scale: 0.7, polish: 0.5 },
            { name: "스타투아리오", type: 0, base: "#F0F0EE", vein: "#5E6266", accent: "#A6A9AC", amt: 0.9, scale: 0.6, polish: 0.5 },
            { name: "아라베스카토", type: 0, base: "#ECEBE8", vein: "#4F5256", accent: "#8E9194", amt: 1.0, scale: 1.0, polish: 0.5 },
            { name: "엠페라도르 다크", type: 0, base: "#4A3527", vein: "#B99C7E", accent: "#2E2017", amt: 0.8, scale: 1.4, polish: 0.5 },
            { name: "네로 마르퀴나", type: 0, base: "#1C1C1D", vein: "#E2E2E0", accent: "#3A3A3B", amt: 0.6, scale: 0.9, polish: 0.55 },
        ],
    },
    {
        name: "세라믹",
        items: [
            { name: "시멘트 그레이", type: 2, base: "#8D8A86", vein: "#7A7773", accent: "#A19E99", amt: 0.5, scale: 1.0, polish: 0.0 },
            { name: "퓨어 화이트", type: 2, base: "#E8E7E3", vein: "#DCDAD5", accent: "#F2F1EE", amt: 0.25, scale: 1.0, polish: 0.15 },
            { name: "칼라카타 세라믹", type: 0, base: "#ECEAE6", vein: "#7E776C", accent: "#BDB6AA", amt: 0.75, scale: 0.8, polish: 0.15 },
            { name: "트래버틴", type: 2, base: "#CDBBA0", vein: "#A99271", accent: "#DDCFB9", amt: 0.8, scale: 2.2, polish: 0.0 },
            { name: "오닉스 블랙", type: 0, base: "#232322", vein: "#6E6A64", accent: "#3B3936", amt: 0.5, scale: 1.1, polish: 0.15 },
            { name: "코르텐 메탈", type: 2, base: "#6E4430", vein: "#4B2A1C", accent: "#8E5A3B", amt: 1.0, scale: 1.6, polish: 0.0 },
        ],
    },
    {
        name: "엔지니어드 스톤",
        items: [
            { name: "퓨어 화이트", type: 1, base: "#EEEDEA", vein: "#D7D5D0", accent: "#FFFFFF", amt: 0.2, scale: 1.0, polish: 0.35 },
            { name: "클라우드 화이트", type: 1, base: "#E3E1DC", vein: "#BDBAB3", accent: "#F6F5F2", amt: 0.5, scale: 1.0, polish: 0.35 },
            { name: "콘크리트 그레이", type: 1, base: "#A3A19C", vein: "#7E7C78", accent: "#C3C1BC", amt: 0.6, scale: 1.0, polish: 0.2 },
            { name: "샌드 베이지", type: 1, base: "#CFC2AE", vein: "#A89A84", accent: "#E5DCCD", amt: 0.6, scale: 1.0, polish: 0.3 },
            { name: "칼라카타 쿼츠", type: 0, base: "#F1F0EC", vein: "#9A938A", accent: "#CFC9C0", amt: 0.6, scale: 0.75, polish: 0.35 },
            { name: "스타라이트 블랙", type: 1, base: "#1D1D1E", vein: "#3A3A3C", accent: "#C9C9C9", amt: 0.8, scale: 1.0, polish: 0.4 },
        ],
    },
    {
        name: "화강석 · 기타",
        items: [
            { name: "앱솔루트 블랙", type: 3, base: "#1A1A1B", vein: "#2A2A2B", accent: "#3C3C3E", amt: 0.4, scale: 1.0, polish: 0.5 },
            { name: "스틸 그레이", type: 3, base: "#5C5C5E", vein: "#2A2A2C", accent: "#A9A9AA", amt: 1.0, scale: 1.0, polish: 0.45 },
            { name: "비앙코 화강석", type: 3, base: "#C9C7C3", vein: "#3E3D3D", accent: "#8F8D8A", amt: 1.0, scale: 1.0, polish: 0.4 },
            { name: "테라조", type: 4, base: "#E2DDD5", vein: "#8E8A84", accent: "#B88E73", amt: 1.0, scale: 1.0, polish: 0.15 },
            { name: "솔리드 화이트", type: 2, base: "#EFEEEB", vein: "#E6E5E1", accent: "#F7F6F4", amt: 0.1, scale: 1.0, polish: 0.1 },
            { name: "오크 원목", type: 5, base: "#B48C5C", vein: "#7E5B35", accent: "#C9A273", amt: 1.0, scale: 1.0, polish: 0.05 },
        ],
    },
]

// sw / i = -1 keeps the original photographed finish
const ORIGINAL = {
    door: { mat: 0, sw: -1 },
    up: { mat: 0, sw: -1 },
    tall: { mat: 1, sw: -1 },
    stone: { g: 1, i: -1 },
}
const ORIGINAL_NAMES = { up: "기본 · 화이트 골골이", door: "기본 · 화이트 골골이", tall: "기본 · 콘크리트 그레이", stone: "기본 · 시멘트 그레이" }

/* ---------------- WebGL ---------------- */

const VS = `#version 300 es
in vec2 p; out vec2 vUv;
void main(){ vUv = vec2(p.x*0.5+0.5, 0.5-p.y*0.5); gl_Position = vec4(p,0.,1.); }`

const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uPhoto, uMask, uShade;
uniform int uDoorMat, uTallMat, uUpMat; uniform vec3 uDoorA, uDoorB, uTallA, uTallB, uUpA, uUpB; uniform float uKeepUp;
uniform int uStoneType; uniform vec3 uSB, uSV, uSA; uniform vec3 uSP; // amt, scale, polish
uniform mat3 uHTop, uHFall, uHBack, uHFront, uHUp, uHTall; uniform vec4 uView; uniform float uZoom;
uniform float uMix; uniform vec3 uKeep; uniform vec3 uEnvTop, uEnvBot;
const vec2 RES = vec2(${IMG_W}.0, ${IMG_H}.0);
const vec3 LW = vec3(0.2126,0.7152,0.0722);
vec3 toLin(vec3 c){ return mix(c/12.92, pow((c+0.055)/1.055, vec3(2.4)), step(0.04045,c)); }
vec3 toSrgb(vec3 c){ c=max(c,0.); return mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-0.055, step(0.0031308,c)); }
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<6;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.3); a*=.5; } return s; }
vec2 hom(mat3 H, vec2 px){ vec3 q = H*vec3(px,1.); return q.xy/q.z; }
float lum(vec3 c){ return dot(c,LW); }

// --- stone patterns in metres ---
vec3 stone(vec2 p){
  float sc = uSP.y; vec3 col = uSB;
  if(uStoneType==0){ // marble: domain-warped veins
    vec2 q = p*1.6/sc;
    float w = fbm(q*1.3 + vec2(fbm(q*2.1), fbm(q*2.1+5.2))*1.6);
    float band = abs(sin((q.x*0.9 + q.y*1.9 + w*4.2)*1.7));
    float vein = 1.0-smoothstep(0.0, 0.035+0.03*fbm(q*6.), band);
    float halo = 1.0-smoothstep(0.0, 0.32, band);
    float w2 = fbm(q*3.7+11.);
    float band2 = abs(sin((q.x*2.3 - q.y*1.2 + w2*5.)*2.1));
    float fine = (1.0-smoothstep(0.0,0.02,band2))*smoothstep(0.55,0.75,fbm(q*1.1+3.));
    col = mix(col, uSA, halo*0.35*uSP.x);
    col = mix(col, uSV, clamp(vein*uSP.x + fine*0.55*uSP.x, 0., 1.));
    col *= 0.97 + 0.06*fbm(p*40.);
  } else if(uStoneType==1){ // quartz: fine speckle + soft cloud
    float cl = fbm(p*2.2);
    col = mix(uSB, uSV, smoothstep(0.35,0.8,cl)*0.35*uSP.x);
    float s1 = vn(p*520.), s2 = vn(p*260.+7.);
    col = mix(col, uSV, step(0.86, s1)*0.6*uSP.x);
    col = mix(col, uSA, step(0.9, s2)*0.7*uSP.x);
  } else if(uStoneType==2){ // ceramic / concrete / travertine
    float cl = fbm(p*1.4/uSP.y);
    float st = fbm(vec2(p.x*0.6, p.y*9.)/uSP.y);
    col = mix(uSB, uSV, smoothstep(0.3,0.85,cl)*0.6*uSP.x);
    col = mix(col, uSA, smoothstep(0.55,0.8,st)*0.35*uSP.x);
    col *= 0.96 + 0.08*vn(p*300.);
  } else if(uStoneType==3){ // granite: multi-tone crystals
    float a = vn(p*180.), b = vn(p*95.+3.1), c = vn(p*240.+8.);
    col = uSB;
    col = mix(col, uSV, smoothstep(0.58,0.7,b)*uSP.x);
    col = mix(col, uSA, smoothstep(0.62,0.74,a)*0.9*uSP.x);
    col *= 0.9 + 0.2*c;
  } else if(uStoneType==4){ // terrazzo: chips
    vec2 g = p*22.; vec2 i = floor(g); float md = 9.; float id = 0.;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 n=vec2(x,y); vec2 r=n+vec2(h21(i+n),h21(i+n+3.1))-fract(g);
      float d=dot(r,r); if(d<md){ md=d; id=h21(i+n+9.7);} }
    float chip = 1.0-smoothstep(0.06,0.09,md*(0.6+id));
    vec3 cc = id<0.45 ? uSV : (id<0.7 ? uSA : vec3(0.85,0.84,0.8));
    col = mix(uSB*(0.97+0.06*vn(p*200.)), cc, chip*step(0.25,id));
  } else { // oak worktop
    float n = fbm(vec2(p.x*1.5, p.y*18.));
    float r = sin((p.y*60. + n*9.)*1.);
    col = mix(uSB, uSV, (0.5+0.5*r)*0.5 + fbm(vec2(p.x*20., p.y*300.))*0.25);
  }
  return col;
}

// fade a procedural detail out as it approaches the pixel size (prevents shimmer, keeps it crisp when zoomed)
float aa(float f){ return 1.0 - smoothstep(0.35, 0.9, f); }

// fluted: half-round ribs lit from the window (left) and the skylight, with occlusion in the grooves
float flute(float u, float pitch){
  float x = u/pitch; float s = fract(x);
  float w = fwidth(x);
  float th = (s-0.5)*3.14159;
  vec3 n = vec3(sin(th), 0.0, cos(th));
  float dif = max(dot(n, normalize(vec3(-0.55, 0.0, 0.84))), 0.0);
  float sky = 0.5 + 0.5*n.z;
  float occ = 1.0 - 0.38*exp(-min(s, 1.0-s)*26.0);
  float prof = (0.42 + 0.46*dif + 0.18*sky)*occ;
  return mix(prof/0.86, 1.0, smoothstep(0.25, 0.8, w));
}

// wood veneer in panel metres: irregular streaky grain from stretched multi-scale noise (as sliced veneer
// reads at room distance), occasional dark grain lines, fine pores; each door is its own leaf
vec3 wood(vec2 m, vec3 a, vec3 b){
  float leaf = floor(m.x/0.6);
  vec2 q = vec2(m.x + leaf*0.173, m.y + leaf*1.37);
  float bend = fbm(vec2(q.x*0.9, q.y*0.18) + leaf*3.3)*0.35;
  float x = q.x + bend*0.12;
  float g1 = fbm(vec2(x*16.0, q.y*0.32));
  float mx = x*64.0 + g1*5.0;
  float g2 = (vn(vec2(mx, q.y*1.1)) - 0.5) * aa(fwidth(mx));
  float fx = x*240.0 + g1*14.0;
  float g3 = (vn(vec2(fx, q.y*3.5)) - 0.5) * aa(fwidth(fx));
  float lx = x*38.0 + g1*7.0;
  float ln = smoothstep(0.74, 0.86, vn(vec2(lx, q.y*0.45))) * aa(fwidth(lx)*3.0);
  float px2 = x*700.0;
  float pores = (vn(vec2(px2, q.y*40.0)) - 0.5) * aa(fwidth(px2));
  float t = clamp(0.56 + (g1-0.5)*1.05 + g2*0.42 + g3*0.22 + pores*0.10 - ln*0.22, 0.0, 1.0);
  return mix(b, a, t) * (0.97 + 0.05*fbm(vec2(q.x*0.8, q.y*0.2) + leaf*7.0));
}

// t = 0 at the top of the panel, 1 at the bottom; m = position on the panel in metres
vec3 finish(int mat, vec3 A, vec3 B, vec2 m, float E, float gap, vec3 env, float t){
  vec3 alb = A; float d = gap;
  if(mat==0){ d = gap*flute(m.x, 0.0105); }
  else if(mat==4){ alb = wood(m, A, B); }
  else if(mat==1 || mat==3){ float f = fwidth(m.x*420.0); alb *= 1.0 + (vn(m*420.0)-0.5)*0.025*aa(f); }
  vec3 c = alb*E*d;
  if(mat==1){ c += env*0.012; }
  else if(mat==3){ c *= 0.985; }
  else if(mat==4){ c += env*0.018; }
  else if(mat==2 || mat==5){
    // lacquer / glass: the room mirrored in the panel (ceiling at the top, floor at the bottom),
    // soft window reflections as vertical bands, Fresnel-weighted so pale colours stay pale
    float dark = 1.0 - 0.8*clamp(lum(alb)*1.5, 0., 1.);
    float k = (mat==5 ? 1.0 : 0.78) * dark;
    c *= mix(1.0, 0.84, k);
    vec3 room = mix(uEnvTop, uEnvBot, smoothstep(0.15, 0.95, t));
    room = mix(room, env, 0.45);
    float ph = fract(m.x*0.55 + 0.12);
    float band = smoothstep(0.0, 0.1, ph) * (1.0 - smoothstep(0.12, 0.34, ph));
    float win = band * (0.55 + 0.45*(1.0 - t));
    float fres = mix(0.035, 0.09, k);
    c += (room*fres + vec3(win)*0.11*k) * smoothstep(0.4, 0.9, gap);
    c += vec3(pow(1.0-clamp(t,0.,1.), 6.0)*0.05*k) * smoothstep(0.4, 0.9, gap);
  }
  return c;
}

void main(){
  vec2 uv = uView.xy + vUv*uView.zw;
  vec2 px = uv*RES;
  vec3 ph = toLin(texture(uPhoto, uv).rgb);
  if(uZoom > 1.01){ vec3 bl = toLin(textureLod(uPhoto, uv, 1.0).rgb); ph = max(ph + (ph-bl)*0.45*min(uZoom-1.0,1.0), 0.0); }
  vec3 m = texture(uMask, uv).rgb;
  vec3 sh = texture(uShade, uv).rgb*2.0;
  float L = lum(ph);
  vec3 refl = toLin(textureLod(uPhoto, uv, 5.5).rgb);
  vec3 c = ph;
  // doors (peninsula + upper + back run, already fluted in the photo)
  bool upper = px.y < 515. && px.x < 1040.;
  if(m.r>0.003 && ((upper && uKeepUp<0.5) || (!upper && uKeep.x<0.5))){
    float base = max(sh.r*0.6189, 1e-3); float det = L/base;
    float gap = mix(det, 1.0, smoothstep(0.62, 0.88, det));
    float t;
    if(upper) t = (px.y-278.)/233.;
    else if(px.x > 1015.) t = (px.y-690.)/210.;
    else { float y0 = 703. + (px.x-145.)*0.0734; float y1 = 985. + (px.x-145.)*0.2826; t = (px.y-y0)/(y1-y0); }
    vec2 pm = upper ? hom(uHUp, px) : (px.x > 1015. ? px*0.0042 : hom(uHFront, px));
    vec3 v = upper ? finish(uUpMat, uUpA, uUpB, pm, base/0.72, gap, refl, t)
                   : finish(uDoorMat, uDoorA, uDoorB, pm, base/0.72, gap, refl, t);
    c = mix(c, v, m.r);
  }
  if(m.g>0.003 && uKeep.y<0.5){
    float base = max(sh.g*0.2134, 1e-3); float det = L/base;
    float gap = mix(det, 1.0, smoothstep(0.55, 0.85, det));
    float t = (px.y-280.)/660.;
    vec3 v = finish(uTallMat, uTallA, uTallB, hom(uHTall, px), base/0.25, gap, refl, t);
    c = mix(c, v, m.g);
  }
  if(m.b>0.003 && uKeep.z<0.5){
    float base = max(sh.b*0.1574, 1e-3); float det = L/base;
    float gap = mix(det, 1.0, smoothstep(0.5, 0.8, det));
    vec2 sp; float topY = 686. + (px.x-139.)*(714.-686.)/(1016.-139.);
    if(px.x>689. && px.y > 742. + (px.x-690.)*(718.-742.)/(326.)) { vec2 f = hom(uHFall, px); sp = vec2(2.8 + f.y, f.x); }
    else if(px.y > topY) { sp = hom(uHTop, px); }
    else { sp = hom(uHBack, px) + vec2(5.3, 2.1); }
    vec3 alb = stone(sp);
    vec3 v = alb*(base/0.2)*gap + refl*uSP.z*0.07;
    c = mix(c, v, m.b);
  }
  c = mix(ph, c, uMix);
  o = vec4(toSrgb(c), 1.0);
}`

function hexLin(h: string): [number, number, number] {
    const n = parseInt(h.replace("#", ""), 16)
    const f = (v: number) => {
        v /= 255
        return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
    }
    return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)]
}

// homography mapping 4 image points to 4 plane points (column-major mat3 for GLSL)
function homography(src: number[][], dst: number[][]): number[] {
    const A: number[][] = []
    for (let i = 0; i < 4; i++) {
        const [x, y] = src[i], [u, v] = dst[i]
        A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u])
        A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v])
    }
    for (let c = 0; c < 8; c++) {
        let p = c
        for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
        ;[A[c], A[p]] = [A[p], A[c]]
        for (let r = 0; r < 8; r++) {
            if (r === c) continue
            const k = A[r][c] / A[c][c]
            for (let j = c; j < 9; j++) A[r][j] -= k * A[c][j]
        }
    }
    const h = A.map((r, i) => r[8] / r[i])
    const [a, b, cc, d, e, f, g, hh] = h
    return [a, d, g, b, e, hh, cc, f, 1]
}

const H_TOP = homography([[139, 701], [690, 742], [1016, 716], [465, 675]], [[0, 0], [2.8, 0], [2.8, 1.0], [0, 1.0]])
const H_FALL = homography([[690, 742], [1016, 718], [1016, 1090], [690, 1139]], [[0, 0], [1.0, 0], [1.0, 0.9], [0, 0.9]])
const H_FRONT = homography([[145, 703], [690, 743], [690, 1139], [145, 985]], [[0, 0], [2.6, 0], [2.6, 0.9], [0, 0.9]])
const H_UP = homography([[432, 278], [1036, 317], [1036, 511], [432, 506]], [[0, 0], [2.4, 0], [2.4, 0.72], [0, 0.72]])
const H_TALL = homography([[1092, 309], [1521, 252], [1521, 978], [1092, 901]], [[0, 0], [1.8, 0], [1.8, 2.4], [0, 2.4]])
const H_BACK = homography([[137, 506], [1036, 511], [1036, 686], [137, 684]], [[0, 0], [3.3, 0], [3.3, 0.62], [0, 0.62]])

// what a glossy door "sees" in this room: the bright ceiling/skylight above, the grey floor below
const ENV_TOP = hexLin("#DCD9D4")
const ENV_BOT = hexLin("#55524F")

type Sel = { door: { mat: number; sw: number }; up: { mat: number; sw: number }; tall: { mat: number; sw: number }; stone: { g: number; i: number } }

type View = { z: number; x: number; y: number }
function useGL(canvas: React.RefObject<HTMLCanvasElement>, urls: string[], sel: Sel, mix: number, view: View, size: number) {
    const st = useRef<any>(null)
    const [ready, setReady] = useState(false)
    const [failed, setFailed] = useState(false)

    useEffect(() => {
        const cv = canvas.current
        if (!cv) return
        const gl = cv.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false }) as WebGL2RenderingContext
        if (!gl) { setFailed(true); return }
        const sh = (t: number, s: string) => {
            const o = gl.createShader(t)!
            gl.shaderSource(o, s); gl.compileShader(o)
            if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(o))
            return o
        }
        const pr = gl.createProgram()!
        gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS))
        gl.bindAttribLocation(pr, 0, "p"); gl.linkProgram(pr)
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(pr)); setFailed(true); return }
        const buf = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, buf)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
        let alive = true
        const load = (u: string) => new Promise<HTMLImageElement>((res, rej) => {
            const im = new Image(); im.crossOrigin = "anonymous"
            im.onload = () => res(im); im.onerror = rej; im.src = u
        })
        Promise.all(urls.map(load)).then((ims) => {
            if (!alive) return
            gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
            const tex = ims.map((im, i) => {
                const t = gl.createTexture()
                gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t)
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
                if (i === 0) {
                    gl.generateMipmap(gl.TEXTURE_2D)
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
                } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
                return t
            })
            gl.useProgram(pr)
            ;["uPhoto", "uMask", "uShade"].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(pr, n), i))
            gl.uniformMatrix3fv(gl.getUniformLocation(pr, "uHTop"), false, H_TOP)
            gl.uniformMatrix3fv(gl.getUniformLocation(pr, "uHFall"), false, H_FALL)
            gl.uniformMatrix3fv(gl.getUniformLocation(pr, "uHBack"), false, H_BACK)
            gl.uniformMatrix3fv(gl.getUniformLocation(pr, "uHFront"), false, H_FRONT)
            gl.uniformMatrix3fv(gl.getUniformLocation(pr, "uHUp"), false, H_UP)
            gl.uniformMatrix3fv(gl.getUniformLocation(pr, "uHTall"), false, H_TALL)
            gl.uniform3fv(gl.getUniformLocation(pr, "uEnvTop"), ENV_TOP); gl.uniform3fv(gl.getUniformLocation(pr, "uEnvBot"), ENV_BOT)
            st.current = { gl, pr, tex }
            setReady(true)
        }).catch(() => alive && setFailed(true))
        return () => { alive = false }
    }, [urls.join("|")])

    useEffect(() => {
        const s = st.current
        if (!s || !ready) return
        const { gl, pr } = s
        const cv = canvas.current!
        gl.viewport(0, 0, cv.width, cv.height)
        gl.useProgram(pr)
        const U = (n: string) => gl.getUniformLocation(pr, n)
        const dm = MATERIALS[sel.door.mat], ds = dm.swatches[Math.max(0, sel.door.sw)]
        const tm = MATERIALS[sel.tall.mat], ts = tm.swatches[Math.max(0, sel.tall.sw)]
        gl.uniform3fv(U("uKeep"), [sel.door.sw < 0 ? 1 : 0, sel.tall.sw < 0 ? 1 : 0, sel.stone.i < 0 ? 1 : 0])
        const um = MATERIALS[sel.up.mat], us = um.swatches[Math.max(0, sel.up.sw)]
        gl.uniform1f(U("uKeepUp"), sel.up.sw < 0 ? 1 : 0)
        gl.uniform1i(U("uUpMat"), um.id); gl.uniform3fv(U("uUpA"), hexLin(us.hex)); gl.uniform3fv(U("uUpB"), hexLin(us.hex2 || us.hex))
        gl.uniform1i(U("uDoorMat"), dm.id); gl.uniform3fv(U("uDoorA"), hexLin(ds.hex)); gl.uniform3fv(U("uDoorB"), hexLin(ds.hex2 || ds.hex))
        gl.uniform1i(U("uTallMat"), tm.id); gl.uniform3fv(U("uTallA"), hexLin(ts.hex)); gl.uniform3fv(U("uTallB"), hexLin(ts.hex2 || ts.hex))
        const sn = STONE_GROUPS[sel.stone.g].items[Math.max(0, sel.stone.i)]
        gl.uniform1i(U("uStoneType"), sn.type)
        gl.uniform3fv(U("uSB"), hexLin(sn.base)); gl.uniform3fv(U("uSV"), hexLin(sn.vein)); gl.uniform3fv(U("uSA"), hexLin(sn.accent))
        gl.uniform3fv(U("uSP"), [sn.amt, sn.scale, sn.polish])
        gl.uniform1f(U("uMix"), mix)
        const vw = 1 / view.z
        gl.uniform4f(U("uView"), view.x - vw / 2, view.y - vw / 2, vw, vw)
        gl.uniform1f(U("uZoom"), view.z)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }, [ready, sel, mix, view, size])

    return { ready, failed }
}

/* ---------------- UI ---------------- */

const ease = [0.22, 1, 0.36, 1] as any

function Dot({ hex, hex2, on, onClick, label, size = 34 }) {
    return (
        <button
            aria-label={label}
            title={label}
            onClick={onClick}
            style={{
                width: size, height: size, borderRadius: "50%", padding: 0, cursor: "pointer",
                border: "none", outline: "none", position: "relative",
                background: hex2 ? `linear-gradient(135deg, ${hex} 0%, ${hex} 45%, ${hex2} 100%)` : hex,
                boxShadow: on ? `0 0 0 2px #fff, 0 0 0 3px #111` : "inset 0 0 0 1px rgba(0,0,0,0.12)",
                transition: "box-shadow .25s ease, transform .25s ease",
                transform: on ? "scale(1.04)" : "scale(1)",
            }}
        />
    )
}

function StoneDot({ s, on, onClick, size = 34 }: { s: Stone; on: boolean; onClick: () => void; size?: number }) {
    let bg = s.base
    if (s.type === 0) bg = `linear-gradient(125deg, ${s.base} 0%, ${s.base} 38%, ${s.vein} 42%, ${s.base} 47%, ${s.accent} 70%, ${s.base} 100%)`
    else if (s.type === 1 || s.type === 3) bg = `radial-gradient(circle at 30% 30%, ${s.accent} 0 6%, transparent 7%), radial-gradient(circle at 70% 60%, ${s.vein} 0 7%, transparent 8%), radial-gradient(circle at 45% 75%, ${s.accent} 0 5%, transparent 6%), ${s.base}`
    else if (s.type === 4) bg = `radial-gradient(circle at 30% 35%, ${s.vein} 0 9%, transparent 10%), radial-gradient(circle at 68% 62%, ${s.accent} 0 10%, transparent 11%), ${s.base}`
    else if (s.type === 5) bg = `repeating-linear-gradient(0deg, ${s.base} 0 3px, ${s.vein} 3px 4px)`
    else bg = `linear-gradient(135deg, ${s.accent}, ${s.base} 55%, ${s.vein})`
    return (
        <button
            aria-label={s.name}
            title={s.name}
            onClick={onClick}
            style={{
                width: size, height: size, borderRadius: "50%", padding: 0, cursor: "pointer", border: "none", background: bg,
                boxShadow: on ? `0 0 0 2px #fff, 0 0 0 3px #111` : "inset 0 0 0 1px rgba(0,0,0,0.12)",
                transition: "box-shadow .25s ease",
            }}
        />
    )
}

/**
 * @framerSupportedLayoutWidth fixed
 * @framerSupportedLayoutHeight auto
 */
export default function KitchenConfigurator(props) {
    const pick = (v: any, d: string) => (typeof v === "string" && v ? v : v && v.src ? String(v.src).split("?")[0] : d)
    const photo = pick(props.photo, "https://framerusercontent.com/images/YUvfdQdYqevk9MQjlh9jJlFsa0M.jpg")
    const mask = pick(props.mask, "https://framerusercontent.com/images/PP1R6N7Q9mWnKjSXEQBDeuxjnU.png")
    const shade = pick(props.shade, "https://framerusercontent.com/images/7LCjNhnydOY0JIOJdtMvJCWTk.png")
    const {
        ctaLabel = "이 조합으로 상담 받기",
        ctaLink = "/#consult",
        accent = "#111111",
    } = props
    const onCanvas = RenderTarget.current() === RenderTarget.canvas
    useEffect(() => {
        if (typeof document === "undefined" || document.getElementById("pretendard-css")) return
        const l = document.createElement("link")
        l.id = "pretendard-css"; l.rel = "stylesheet"
        l.href = "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        document.head.appendChild(l)
    }, [])
    const wrap = useRef<HTMLDivElement>(null)
    const cv = useRef<HTMLCanvasElement>(null)
    const ghost = useRef<HTMLCanvasElement>(null)
    const [w, setW] = useState(1200)
    const [tab, setTab] = useState<"door" | "stone">("door")
    const [target, setTarget] = useState<"door" | "up" | "tall">("door")
    const [sel, setSel] = useState<Sel>(ORIGINAL)
    const [compare, setCompare] = useState(false)
    const [stoneGroup, setStoneGroup] = useState(1)
    const narrow = w < 900

    useEffect(() => {
        const el = wrap.current
        if (!el) return
        const ro = new ResizeObserver(() => setW(el.clientWidth))
        ro.observe(el)
        setW(el.clientWidth)
        return () => ro.disconnect()
    }, [])

    // shareable state: ?d=mat.sw&t=mat.sw&s=group.item
    useEffect(() => {
        if (typeof window === "undefined") return
        const q = new URLSearchParams(window.location.search)
        const two = (v: string | null) => (v && /^\d+\.\d+$/.test(v) ? v.split(".").map(Number) : null)
        const d = two(q.get("d")), t = two(q.get("t")), st = two(q.get("s")), u = two(q.get("u"))
        if (!d && !t && !st && !u) return
        setSel((x) => ({
            door: d && MATERIALS[d[0]]?.swatches[d[1]] ? { mat: d[0], sw: d[1] } : x.door,
            up: u && MATERIALS[u[0]]?.swatches[u[1]] ? { mat: u[0], sw: u[1] } : x.up,
            tall: t && MATERIALS[t[0]]?.swatches[t[1]] ? { mat: t[0], sw: t[1] } : x.tall,
            stone: st && STONE_GROUPS[st[0]]?.items[st[1]] ? { g: st[0], i: st[1] } : x.stone,
        }))
        if (st) setStoneGroup(st[0])
    }, [])
    // the Color Harmony section below can push a recommended combination into the studio
    useEffect(() => {
        if (typeof window === "undefined") return
        const on = (e: any) => {
            const q = e?.detail || {}
            const two = (v: any) => (typeof v === "string" && /^\d+\.\d+$/.test(v) ? v.split(".").map(Number) : null)
            const d = two(q.d), t = two(q.t), st = two(q.s), u = two(q.u)
            apply((x) => ({
                door: d && MATERIALS[d[0]]?.swatches[d[1]] ? { mat: d[0], sw: d[1] } : x.door,
                up: u && MATERIALS[u[0]]?.swatches[u[1]] ? { mat: u[0], sw: u[1] } : x.up,
                tall: t && MATERIALS[t[0]]?.swatches[t[1]] ? { mat: t[0], sw: t[1] } : x.tall,
                stone: st && STONE_GROUPS[st[0]]?.items[st[1]] ? { g: st[0], i: st[1] } : x.stone,
            }))
            if (st) setStoneGroup(st[0])
            if (d) setTarget("door")
        }
        window.addEventListener("stosa:design", on)
        return () => window.removeEventListener("stosa:design", on)
    })
    useEffect(() => {
        if (typeof window === "undefined" || onCanvas) return
        const q = new URLSearchParams(window.location.search)
        const setp = (k: string, v: string | null) => (v ? q.set(k, v) : q.delete(k))
        setp("d", sel.door.sw >= 0 ? `${sel.door.mat}.${sel.door.sw}` : null)
        setp("u", sel.up.sw >= 0 ? `${sel.up.mat}.${sel.up.sw}` : null)
        setp("t", sel.tall.sw >= 0 ? `${sel.tall.mat}.${sel.tall.sw}` : null)
        setp("s", sel.stone.i >= 0 ? `${sel.stone.g}.${sel.stone.i}` : null)
        const qs = q.toString()
        window.history.replaceState(null, "", window.location.pathname + (qs ? "?" + qs : "") + window.location.hash)
        try { if (qs) localStorage.setItem("stosa-last-design", window.location.pathname + "?" + qs) } catch (e) {}
    }, [sel])

    const urls = useMemo(() => [photo, mask, shade], [photo, mask, shade])
    const [view, setView] = useState<View>({ z: 1, x: 0.5, y: 0.5 })
    const [size, setSize] = useState(0)
    const { ready, failed } = useGL(cv, urls, sel, compare ? 0 : 1, view, size)
    const clampView = (v: View): View => {
        const h = 0.5 / v.z
        return { z: v.z, x: Math.min(1 - h, Math.max(h, v.x)), y: Math.min(1 - h, Math.max(h, v.y)) }
    }
    const zoomTo = (z: number, fx = 0.5, fy = 0.5) =>
        setView((v) => {
            if (z <= 1) return { z: 1, x: 0.5, y: 0.5 }
            const vw = 1 / v.z
            const tx = v.x - vw / 2 + fx * vw, ty = v.y - vw / 2 + fy * vw
            return clampView({ z, x: tx, y: ty })
        })
    const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null)
    const stageRef = useRef<HTMLDivElement>(null)
    const onStageDown = (e: React.PointerEvent) => {
        if (view.z <= 1) return
        ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
        drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }
    }
    const onStageMove = (e: React.PointerEvent) => {
        const d = drag.current, el = stageRef.current
        if (!d || !el) return
        const r = el.getBoundingClientRect()
        const dx = (e.clientX - d.x) / r.width / view.z, dy = (e.clientY - d.y) / r.height / view.z
        if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true
        setView(clampView({ z: view.z, x: d.vx - dx, y: d.vy - dy }))
    }
    const onStageUp = () => { drag.current = null }
    const onStageDbl = (e: React.MouseEvent) => {
        const el = stageRef.current
        if (!el) return
        const r = el.getBoundingClientRect()
        if (view.z > 1) zoomTo(1)
        else zoomTo(2.5, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
    }

    useEffect(() => {
        const c = cv.current
        if (!c) return
        const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1)
        const cw = narrow ? w : w - 380
        const tw = Math.min(3200, Math.round(cw * dpr))
        if (c.width !== tw) {
            c.width = tw
            c.height = Math.round((tw * IMG_H) / IMG_W)
            setSize(tw)
        }
    }, [w, narrow])

    // crossfade: snapshot current frame before applying change
    const apply = (fn: (s: Sel) => Sel) => {
        const g = ghost.current, c = cv.current
        if (g && c && ready) {
            g.width = c.width; g.height = c.height
            const x = g.getContext("2d")
            if (x) {
                x.drawImage(c, 0, 0)
                g.style.transition = "none"; g.style.opacity = "1"
                requestAnimationFrame(() => requestAnimationFrame(() => {
                    g.style.transition = "opacity .6s cubic-bezier(.22,1,.36,1)"; g.style.opacity = "0"
                }))
            }
        }
        setSel(fn)
    }

    const mats = MATERIALS
    const cur = sel[target]
    const curMat = mats[cur.mat]
    const setCur = (mat: number, sw: number) =>
        apply((s) => ({ ...s, [target]: { mat, sw } }))
    const stoneSel = sel.stone.i < 0 ? null : STONE_GROUPS[sel.stone.g].items[sel.stone.i]

    const label = (t: string, sub?: string) => (
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 14 }}>
            <span style={{ fontSize: 12, letterSpacing: "0.16em", textTransform: "uppercase", color: "#8A8A8A" }}>{t}</span>
            {sub && <span style={{ fontSize: 13, color: "#111" }}>{sub}</span>}
        </div>
    )

    const chip = (on: boolean, text: string, onClick: () => void, key?: any) => (
        <button
            key={key}
            onClick={onClick}
            style={{
                flex: "0 0 auto", height: 34, padding: "0 14px", borderRadius: 999, cursor: "pointer",
                fontSize: 13, letterSpacing: "-0.01em", whiteSpace: "nowrap",
                border: on ? `1px solid ${accent}` : "1px solid rgba(0,0,0,0.12)",
                background: on ? accent : "transparent", color: on ? "#fff" : "#222",
                transition: "all .25s ease",
            }}
        >
            {text}
        </button>
    )

    const summary = [
        ["상부장", sel.up.sw < 0 ? ORIGINAL_NAMES.up : `${mats[sel.up.mat].name} · ${mats[sel.up.mat].swatches[sel.up.sw].name}`],
        ["하부장", sel.door.sw < 0 ? ORIGINAL_NAMES.door : `${mats[sel.door.mat].name} · ${mats[sel.door.mat].swatches[sel.door.sw].name}`],
        ["키큰장", sel.tall.sw < 0 ? ORIGINAL_NAMES.tall : `${mats[sel.tall.mat].name} · ${mats[sel.tall.mat].swatches[sel.tall.sw].name}`],
        ["상판", stoneSel ? stoneSel.name : ORIGINAL_NAMES.stone],
    ]
    const query = encodeURIComponent(summary.map((s) => `${s[0]}: ${s[1]}`).join(" / "))

    const panel = (
        <div style={{ display: "flex", flexDirection: "column", gap: 26, padding: narrow ? "24px 20px 28px" : "36px 32px", boxSizing: "border-box", width: narrow ? "100%" : 380, fontFamily: FONT }}>
            <div style={{ display: "flex", borderBottom: "1px solid rgba(0,0,0,0.1)" }}>
                {[["door", "도어"], ["stone", "상판"]].map(([k, t]) => (
                    <button key={k} onClick={() => setTab(k as any)} style={{
                        flex: 1, height: 46, background: "none", border: "none", cursor: "pointer", fontSize: 15,
                        color: tab === k ? "#111" : "#9A9A9A", fontWeight: tab === k ? 600 : 400, position: "relative",
                    }}>
                        {t}
                        {tab === k && <motion.div layoutId="kc-tab" style={{ position: "absolute", left: 0, right: 0, bottom: -1, height: 2, background: "#111" }} />}
                    </button>
                ))}
            </div>

            <AnimatePresence mode="wait">
                {tab === "door" ? (
                    <motion.div key="door" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease }} style={{ display: "flex", flexDirection: "column", gap: 26 }}>
                        <div>
                            {label("적용 위치")}
                            <div style={{ display: "flex", background: "#F2F1EF", borderRadius: 999, padding: 3 }}>
                                {[["up", "상부장"], ["door", "하부장"], ["tall", "키큰장"]].map(([k, t]) => (
                                    <button key={k} onClick={() => setTarget(k as any)} style={{
                                        flex: 1, height: 34, borderRadius: 999, border: "none", cursor: "pointer", fontSize: 13,
                                        background: target === k ? "#fff" : "transparent", color: target === k ? "#111" : "#777",
                                        boxShadow: target === k ? "0 1px 4px rgba(0,0,0,0.08)" : "none", transition: "all .25s ease",
                                    }}>{t}</button>
                                ))}
                            </div>
                        </div>
                        <div>
                            {label("마감", cur.sw < 0 ? "" : curMat.sub)}
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                {mats.map((m, i) => chip(cur.sw >= 0 && cur.mat === i, m.name, () => setCur(i, Math.max(0, Math.min(cur.sw, m.swatches.length - 1))), m.key))}
                            </div>
                        </div>
                        <div>
                            {label("컬러", cur.sw < 0 ? "기본 (사진 마감)" : curMat.swatches[cur.sw].name)}
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
                                {curMat.swatches.map((s, i) => (
                                    <Dot key={s.name} hex={s.hex} hex2={s.hex2} label={s.name} on={cur.sw === i} onClick={() => setCur(cur.mat, i)} />
                                ))}
                            </div>
                        </div>
                    </motion.div>
                ) : (
                    <motion.div key="stone" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease }} style={{ display: "flex", flexDirection: "column", gap: 26 }}>
                        <div>
                            {label("소재")}
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                {STONE_GROUPS.map((g, i) => chip(stoneGroup === i, g.name, () => setStoneGroup(i), g.name))}
                            </div>
                        </div>
                        <div>
                            {label("컬러", stoneSel && sel.stone.g === stoneGroup ? stoneSel.name : stoneSel ? "" : "기본 (사진 마감)")}
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
                                {STONE_GROUPS[stoneGroup].items.map((s, i) => (
                                    <StoneDot key={s.name} s={s} on={sel.stone.g === stoneGroup && sel.stone.i === i} onClick={() => apply((x) => ({ ...x, stone: { g: stoneGroup, i } }))} />
                                ))}
                            </div>
                            <div style={{ marginTop: 14, fontSize: 12, color: "#9A9A9A", lineHeight: 1.6 }}>상판과 백스플래시에 함께 적용됩니다.</div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            <div style={{ borderTop: "1px solid rgba(0,0,0,0.08)", paddingTop: 20, display: "flex", flexDirection: "column", gap: 8 }}>
                {summary.map(([k, v]) => (
                    <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                        <span style={{ color: "#8A8A8A" }}>{k}</span>
                        <span style={{ color: "#111" }}>{v}</span>
                    </div>
                ))}
            </div>

            <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => apply(() => ORIGINAL)} style={{ height: 50, padding: "0 18px", borderRadius: 999, border: "1px solid rgba(0,0,0,0.14)", background: "transparent", cursor: "pointer", fontSize: 13, color: "#333" }}>초기화</button>
                <a href={`${ctaLink}${ctaLink.includes("?") ? "&" : "?"}combo=${query}`} style={{ flex: 1, height: 50, borderRadius: 999, background: accent, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, textDecoration: "none", letterSpacing: "-0.01em" }}>
                    {ctaLabel}
                </a>
            </div>
        </div>
    )

    return (
        <div ref={wrap} className="stosa-kc" style={{ width: "100%", display: "flex", flexDirection: narrow ? "column" : "row", background: "#fff", fontFamily: FONT, color: "#111" }}>
            <div style={{ position: "relative", flex: narrow ? "none" : 1, width: narrow ? "100%" : "auto", aspectRatio: `${IMG_W} / ${IMG_H}`, background: "#E9E7E4", overflow: "hidden", alignSelf: "flex-start" }}>
                <img src={photo} alt="STOSA 키친" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: ready ? 0 : 1, transition: "opacity .6s ease" }} />
                <canvas ref={cv} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: failed ? "none" : "block" }} />
                <canvas ref={ghost} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", opacity: 0 }} />
                <div
                    ref={stageRef}
                    onPointerDown={onStageDown}
                    onPointerMove={onStageMove}
                    onPointerUp={onStageUp}
                    onPointerCancel={onStageUp}
                    onDoubleClick={onStageDbl}
                    style={{ position: "absolute", inset: 0, cursor: view.z > 1 ? (drag.current ? "grabbing" : "grab") : "zoom-in", touchAction: view.z > 1 ? "none" : "auto" }}
                />
                <div style={{ position: "absolute", right: narrow ? 12 : 20, bottom: narrow ? 12 : 20, display: "flex", alignItems: "center", gap: 2, background: "rgba(255,255,255,0.86)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)", borderRadius: 999, padding: 3 }}>
                    {[["−", () => zoomTo(view.z <= 2 ? 1 : 2), view.z > 1], ["+", () => zoomTo(view.z < 2 ? 2 : 4), view.z < 4]].map(([t, f, on]: any) => (
                        <button key={t} aria-label={t === "+" ? "확대" : "축소"} onClick={f} disabled={!on} style={{ width: 30, height: 30, borderRadius: 999, border: "none", background: "transparent", fontSize: 18, lineHeight: "30px", color: on ? "#111" : "#BBB", cursor: on ? "pointer" : "default", padding: 0 }}>{t}</button>
                    ))}
                    <span style={{ fontSize: 12, color: "#555", padding: "0 8px 0 2px", minWidth: 26, textAlign: "center", fontVariantNumeric: "tabular-nums" }}>{view.z === 1 ? "1×" : view.z + "×"}</span>
                </div>
                <button
                    onPointerDown={() => setCompare(true)}
                    onPointerUp={() => setCompare(false)}
                    onPointerLeave={() => setCompare(false)}
                    onClick={(e) => e.preventDefault()}
                    style={{
                        position: "absolute", left: narrow ? 12 : 20, bottom: narrow ? 12 : 20, height: 34, padding: "0 14px", borderRadius: 999,
                        border: "none", background: "rgba(255,255,255,0.86)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)",
                        fontSize: 12, color: "#111", cursor: "pointer", letterSpacing: "0.02em", userSelect: "none", touchAction: "none",
                    }}
                >
                    원본
                </button>
                <div style={{ position: "absolute", right: narrow ? 12 : 20, top: narrow ? 12 : 18, fontSize: 12, color: "rgba(255,255,255,0.92)", textShadow: "0 1px 6px rgba(0,0,0,0.35)", letterSpacing: "0.02em", pointerEvents: "none" }}>
                    실제 색상은 샘플로 확인하세요
                </div>
            </div>
            {panel}
            <style>{`.stosa-kc button, .stosa-kc a { font-family: ${FONT}; -webkit-font-smoothing: antialiased; } .stosa-kc ::-webkit-scrollbar { display: none; }`}</style>
        </div>
    )
}

addPropertyControls(KitchenConfigurator, {
    photo: { type: ControlType.Image, title: "Photo" },
    mask: { type: ControlType.Image, title: "Mask" },
    shade: { type: ControlType.Image, title: "Shade" },
    ctaLabel: { type: ControlType.String, title: "CTA", defaultValue: "이 조합으로 상담 받기" },
    ctaLink: { type: ControlType.Link, title: "CTA Link" },
    accent: { type: ControlType.Color, title: "Accent", defaultValue: "#111111" },
})
