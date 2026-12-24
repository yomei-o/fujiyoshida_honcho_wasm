// Scanline rasterizer: perspective-correct varyings, 1/w depth, mipmapped bilinear textures,
// a static + per-frame (moving parts) sun shadow map, the sea shader, the salt-mist
// atmosphere and the body-cam post chain. Core from yomei-o/tokyo_platform_wasm.
#include "kc.h"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstring>
#include <cstdio>
#include <cstdlib>
#include <array>
#include <memory>
#include <atomic>
#include <condition_variable>
#include <functional>
#include <mutex>
#include <thread>

namespace kc {

void Frame::resize(int W,int H) {
  if(W==w&&H==h)return;
  w=W;h=H;
  color.assign((size_t)w*h*3,0);
  history.clear();prev.valid=false;
  depth.assign((size_t)w*h,0);
  amb.assign((size_t)w*h*3,0);nrm.assign((size_t)w*h,0);
  ao.assign((size_t)w*h,1);aoTmp.assign((size_t)w*h,1);
  rgba.assign((size_t)w*h,0);
  bw=std::max(1,w/4);bh=std::max(1,h/4);
  bloomA.assign((size_t)bw*bh*3,0);bloomB.assign((size_t)bw*bh*3,0);
}

namespace {

bool g_noshadow=getenv("KC_NOSHADOW")!=nullptr;
// The mirror: the scene rendered first from the camera reflected in the water plane (same
// pixel grid, so pixel (x, y) of it is what the water at pixel (x, y) reflects).
bool g_mirrorPass=false;
const Frame* g_mirror=nullptr;
bool g_weather=getenv("KC_NOWEATHER")==nullptr;
float g_lut[256];
struct LutInit{LutInit(){for(int i=0;i<256;i++){float c=i/255.f;g_lut[i]=c<=.04045f?c/12.92f:std::pow((c+.055f)/1.055f,2.4f);}}} g_lutInit;
float g_lin[256];
struct LinInit{LinInit(){for(int i=0;i<256;i++)g_lin[i]=i/255.f;}} g_linInit;

inline float fastLog2(float x) {
  uint32_t b;memcpy(&b,&x,4);
  float e=(float)(int)((b>>23)&255)-128;
  b=(b&0x7fffff)|0x3f800000;
  float m;memcpy(&m,&b,4);
  return e+(-0.34484843f*m+2.02466578f)*m-0.67487759f;
}
inline float fract(float x){return x-std::floor(x);}

struct Sample{float r,g,b,a;};

inline Sample sampleTex(const Texture& t,float u,float v,float lod) {
  int L=std::clamp((int)(lod+.5f),0,(int)t.mips.size()-1);
  int w=t.mw[L],h=t.mh[L];
  const uint32_t* px=t.mips[L].data();
  if(t.repeatS)u-=std::floor(u);else u=std::clamp(u,0.f,1.f);
  if(t.repeatT)v-=std::floor(v);else v=std::clamp(v,0.f,1.f);
  float fy=(t.flipY?1-v:v)*h-.5f,fx=u*w-.5f;
  int x0=(int)std::floor(fx),y0=(int)std::floor(fy);
  float ax=fx-x0,ay=fy-y0;
  int x1=x0+1,y1=y0+1;
  if(t.repeatS){if(x0<0)x0+=w;if(x1>=w)x1-=w;}else{x0=std::max(x0,0);x1=std::min(x1,w-1);}
  if(t.repeatT){if(y0<0)y0+=h;if(y1>=h)y1-=h;}else{y0=std::max(y0,0);y1=std::min(y1,h-1);}
  if(x0>=w)x0=w-1;if(y0>=h)y0=h-1;
  uint32_t p00=px[y0*w+x0],p10=px[y0*w+x1],p01=px[y1*w+x0],p11=px[y1*w+x1];
  const float* lut=t.srgb?g_lut:g_lin;
  float w00=(1-ax)*(1-ay),w10=ax*(1-ay),w01=(1-ax)*ay,w11=ax*ay;
  Sample s;
  s.r=lut[p00&255]*w00+lut[p10&255]*w10+lut[p01&255]*w01+lut[p11&255]*w11;
  s.g=lut[(p00>>8)&255]*w00+lut[(p10>>8)&255]*w10+lut[(p01>>8)&255]*w01+lut[(p11>>8)&255]*w11;
  s.b=lut[(p00>>16)&255]*w00+lut[(p10>>16)&255]*w10+lut[(p01>>16)&255]*w01+lut[(p11>>16)&255]*w11;
  s.a=((p00>>24)*w00+(p10>>24)*w10+(p01>>24)*w01+(p11>>24)*w11)*(1/255.f);
  return s;
}

// ---- the sea (port of the three.js version's sea.js fragment shader)
inline float hash2(float x,float y){return fract(std::sin(x*127.1f+y*311.7f)*43758.5453f);}
inline float noise2(float x,float y){
  float ix=std::floor(x),iy=std::floor(y),fx=x-ix,fy=y-iy;
  float ux=fx*fx*(3-2*fx),uy=fy*fy*(3-2*fy);
  float a=hash2(ix,iy),b=hash2(ix+1,iy),c=hash2(ix,iy+1),d=hash2(ix+1,iy+1);
  return (a+(b-a)*ux)+((c+(d-c)*ux)-(a+(b-a)*ux))*uy;
}
struct WaveTrain{float dx,dz,k,w,amp,ph,len;};
struct Waves{
  WaveTrain tr[9];
  Waves(){
    float amp=.11f,len=21,ang=.35f;
    for(int i=0;i<9;i++){
      tr[i].dx=std::sin(ang);tr[i].dz=std::cos(ang);
      tr[i].k=6.2831853f/len;tr[i].w=std::sqrt(9.81f*tr[i].k);
      tr[i].amp=amp;tr[i].ph=i*1.7f;tr[i].len=len;
      amp*=.62f;len*=.62f;ang+=1.9f;
    }
  }
} g_waves;

// The rainy-season salt flat: a few centimetres of still water over white salt crust. Seen at
// a low angle it mirrors the sky (and, through the reflection pass, everything standing on
// it); looking down near the feet the salt and its hexagon ridges show through. A faint wind
// ripple breaks the mirror up a little close by.
Vec3 seaColor(const Scene& s,float wx,float wz,Vec3 cam,float t,float px,float py){
  const Light& L=s.light;
  Vec3 V=cam-Vec3(wx,L.seaLevel,wz);
  float dist=length(V);
  V=V*(1/dist);
  float sx=0,sz=0;
  float nf=1-smoothstep(8,80,dist);
  if(nf>0){
    float px=wx*2.1f+t*.25f,pz=wz*2.1f+t*.18f;
    float n1=noise2(px,pz),n2=noise2(px+.37f,pz),n3=noise2(px,pz+.37f);
    sx=(n2-n1)*.012f*nf;sz=(n3-n1)*.012f*nf;
  }
  Vec3 N=normalize({-sx,1,-sz});
  float NdV=std::max(dot(N,V),1e-3f);
  float F=.02f+.98f*std::pow(1-NdV,5.f);
  Vec3 R=N*(2*dot(N,V))-V;
  R.y=std::fabs(R.y);
  Vec3 refl=s.sky.at(R);
  if(g_mirror){
    // Ripples shift the reflected image a little (more for nearby water, which fills more
    // pixels per unit of slope).
    const Frame& M=*g_mirror;
    float k=M.h*1.2f;
    int ix=std::clamp((int)(px+sx*k),0,M.w-1),iy=std::clamp((int)(py+sz*k),0,M.h-1);
    const float* m=&M.color[((size_t)iy*M.w+ix)*3];
    refl={m[0],m[1],m[2]};
  }
  // Salt under the water: bright, with darker ridges along a hexagon pattern.
  float hx=wx*.55f,hz=wz*.55f;
  float qx=hx*1.1547f,qz=hz+qx*.5f;            // axial coordinates of a hexagonal grid
  float fx=qx-std::floor(qx),fz=qz-std::floor(qz);
  float edge=std::min({fx,1-fx,fz,1-fz,std::fabs(fx-fz)});
  float ridge=1-smoothstep(.0f,.06f,edge);
  Vec3 salt=Vec3(.86f,.85f,.83f)*(1-.18f*ridge)*(.92f+.08f*noise2(wx*.3f,wz*.3f));
  Vec3 zen=s.sky.ambient({0,1,0});
  Vec3 lit=salt*(L.sunRadiance*(std::max(L.sunDir.y,0.f)/3.14159f)+zen);
  // Thin water: the mirror is stronger than bare Fresnel (the bright salt floor sits right under
  // a dark-ish water film), weaker straight down.
  float mirror=.35f+.65f*smoothstep(.0f,.9f,1-NdV)+F;
  mirror=std::min(mirror,1.f);
  Vec3 water=mixv(lit*.85f,refl,mirror);
  Vec3 H=normalize(V+L.sunDir);
  float NdH=std::max(dot(N,H),0.f),NdL=std::max(dot(N,L.sunDir),0.f);
  const float a2=.0004f;
  float dd=NdH*NdH*(a2-1)+1;
  float D=a2/(3.14159f*dd*dd);
  water=water+L.sunRadiance*std::min(D*F/(4*NdV+1e-3f)*NdL,60.f);
  return water;
}

// ---- weathering (the three.js version's world-space patina): grime low down and in patches,
// moss at the foot of vertical faces, rain streaks down walls, rust blooms, salt bloom, wear.
inline float hash3(int x,int y,int z){
  uint32_t h=(uint32_t)x*374761393u+(uint32_t)y*668265263u+(uint32_t)z*2147483647u;
  h=(h^(h>>13))*1274126177u;h^=h>>16;
  return (h&0xffffff)/16777216.f;
}
inline float vnoise(float x,float y,float z){
  float fx=std::floor(x),fy=std::floor(y),fz=std::floor(z);
  int ix=(int)fx,iy=(int)fy,iz=(int)fz;
  float tx=x-fx,ty=y-fy,tz=z-fz;
  tx=tx*tx*(3-2*tx);ty=ty*ty*(3-2*ty);tz=tz*tz*(3-2*tz);
  auto L=[](float a,float b,float t){return a+(b-a)*t;};
  return L(L(L(hash3(ix,iy,iz),hash3(ix+1,iy,iz),tx),L(hash3(ix,iy+1,iz),hash3(ix+1,iy+1,iz),tx),ty),
           L(L(hash3(ix,iy,iz+1),hash3(ix+1,iy,iz+1),tx),L(hash3(ix,iy+1,iz+1),hash3(ix+1,iy+1,iz+1),tx),ty),tz);
}
inline float fbm2(float x,float y,float z){return vnoise(x,y,z)*.65f+vnoise(x*2.3f+17,y*2.3f,z*2.3f)*.35f;}
// Ground under a point (scene/world.js streetY).
inline float groundAt(float,float z){return -z*.04f;}
inline void weather(const Material& m,Vec3 P,Vec3 N,float& r,float& g,float& b){
  float h=P.y-groundAt(P.x,P.z);
  float vert=1-std::fabs(N.y);                    // 1 on walls
  float k=1;                                      // darkening
  Vec3 tint{r,g,b};
  if(m.grime>0){
    float n=fbm2(P.x*.9f,P.y*.9f,P.z*.9f);
    float low=std::exp(-std::max(h,0.f)/.6f);
    k*=1-m.grime*(.55f*low+.3f*smoothstep(.4f,.75f,n));
  }
  if(m.streaks>0&&vert>.5f){
    // Along the face: horizontal coordinate in the wall plane.
    float t=P.x*-N.z+P.z*N.x;
    float n=vnoise(t*5.f,P.y*.3f,0)*.6f+vnoise(t*16.f,P.y*.7f,3)*.4f;
    float top=smoothstep(0.f,.8f,h);
    k*=1-m.streaks*.6f*smoothstep(.45f,.8f,n)*top*vert;
  }
  if(m.moss>0){
    float n=fbm2(P.x*2.1f,P.y*2.1f,P.z*2.1f);
    float low=std::exp(-std::max(h,0.f)/.45f);
    float a=m.moss*1.8f*smoothstep(.3f,.65f,n*(.6f+.8f*low))*(.35f+.65f*vert)*std::min(1.f,low*1.6f+.08f);
    tint=mixv(tint,Vec3(.07f,.09f,.035f)*(.7f+.6f*n),std::min(.85f,a));
  }
  if(m.rust>0){
    float n=fbm2(P.x*3.3f+5,P.y*3.3f,P.z*3.3f);
    float a=m.rust*smoothstep(.55f,.8f,n);
    tint=mixv(tint,Vec3(.22f,.085f,.03f),std::min(.8f,a*1.4f));
  }
  if(m.salt>0){
    float n=fbm2(P.x*1.7f+9,P.y*2.6f,P.z*1.7f);
    float a=m.salt*smoothstep(.5f,.85f,n)*(.4f+.6f*std::max(N.y,0.f)+.3f*vert);
    tint=mixv(tint,Vec3(.72f,.72f,.68f),std::min(.45f,a*.6f));
  }
  if(m.wear>0){
    float n=fbm2(P.x*.6f,0,P.z*.25f);
    float a=m.wear*smoothstep(.5f,.8f,n)*std::max(N.y,0.f);
    tint=tint*(1+.25f*a);
  }
  r=tint.x*k;g=tint.y*k;b=tint.z*k;
}

// Varyings, all divided by w before interpolation.
enum { A_U,A_V,A_AR,A_AG,A_AB,A_DR,A_DG,A_DB,A_EM,A_LX,A_LY,A_LZ,A_WX,A_WY,A_WZ,A_NX,A_NY,A_NZ,NA };

struct SV { float x,y,q; const Vtx* v; };

const int TILE=16;

struct DrawCtx {
  Frame* f;
  const Scene* s;
  const Texture* tex;
  const Texture* etex;
  const Shadow* shadow;
  const Mover* mover;   // null = static
  const Material* mat;  // weathering, or null
  Vec3 emissive,cam;
  float time;
  bool blend,additive,cutout,depthWrite,basic,useShadow,sea,spec;
  float alpha2;   // GGX roughness^4
  float rough;
  Vec3 f0;
  float alphaTest,opacity;
  float shadowPerDepth;
  float lodBias=0;
  float texelM;
  uint8_t dynamic;
  int y0,y1;
  uint8_t* tileDirty;
  int tilesW;
  long long* counters;
};

inline Vec3 worldOf(const Mover* m,const Vtx& v){return m?m->apply(v.x,v.y,v.z):Vec3(v.x,v.y,v.z);}

// Set when a car's moving shadow (Shadow::dyn) darkened the last lookup: the TAA must not keep
// such a pixel's history as if nothing had changed there.
static thread_local bool g_dynShadowHit=false;
inline float shadowTap(const Shadow& s,float lx,float ly,float z) {
  float fx=lx-.5f,fy=ly-.5f;
  int x0=(int)std::floor(fx),y0=(int)std::floor(fy);
  if(x0<0||y0<0||x0+1>=s.w||y0+1>=s.h)return 1;
  float ax=fx-x0,ay=fy-y0;
  size_t i=(size_t)y0*s.w+x0;
  const float* d=&s.depth[i];
  float l00,l10,l01,l11;
  if(!s.dyn.empty()&&x0+1>=s.dx0&&x0<s.dx1&&y0+1>=s.dy0&&y0<s.dy1){
    const float* e=&s.dyn[i];
    l00=z<=std::min(d[0],e[0]);l10=z<=std::min(d[1],e[1]);l01=z<=std::min(d[s.w],e[s.w]);l11=z<=std::min(d[s.w+1],e[s.w+1]);
    if(z>e[0]||z>e[1]||z>e[s.w]||z>e[s.w+1])g_dynShadowHit=true;
  }else{l00=z<=d[0];l10=z<=d[1];l01=z<=d[s.w];l11=z<=d[s.w+1];}
  return (l00*(1-ax)+l10*ax)*(1-ay)+(l01*(1-ax)+l11*ax)*ay;
}
inline float shadowAt(const Shadow& s,float lx,float ly,float lz,float spread) {
  float z=lz-.035f;
  float r=std::max(.8f,spread);
  return .25f*(shadowTap(s,lx-r,ly-r,z)+shadowTap(s,lx+r,ly-r,z)+shadowTap(s,lx-r,ly+r,z)+shadowTap(s,lx+r,ly+r,z));
}

inline void vertexAttrs(const DrawCtx& c,const Vtx& v,float q,float* a) {
  const float k=q*(1/2048.f);
  a[A_U]=v.u*q;a[A_V]=v.v*q;
  a[A_AR]=v.amb[0]*k;a[A_AG]=v.amb[1]*k;a[A_AB]=v.amb[2]*k;
  a[A_DR]=v.dir[0]*k;a[A_DG]=v.dir[1]*k;a[A_DB]=v.dir[2]*k;
  a[A_EM]=v.em*k;
  const float* m=c.shadow->m;
  Vec3 n=octDecode(v.nrm);
  if(c.mover){const float* r=c.mover->m;n={r[0]*n.x+r[1]*n.y+r[2]*n.z,r[4]*n.x+r[5]*n.y+r[6]*n.z,r[8]*n.x+r[9]*n.y+r[10]*n.z};}
  float off=(1.2f+std::max(.8f,c.shadowPerDepth/q))*c.texelM;
  Vec3 w=worldOf(c.mover,v);
  float x=w.x+n.x*off,y=w.y+n.y*off,z=w.z+n.z*off;
  a[A_LX]=(m[0]*x+m[1]*y+m[2]*z+m[3])*q;
  a[A_LY]=(m[4]*x+m[5]*y+m[6]*z+m[7])*q;
  a[A_LZ]=(m[8]*x+m[9]*y+m[10]*z+m[11])*q;
  a[A_WX]=w.x*q;a[A_WY]=w.y*q;a[A_WZ]=w.z*q;
  a[A_NX]=n.x*q;a[A_NY]=n.y*q;a[A_NZ]=n.z*q;
}

void rasterTri(DrawCtx& c,const SV& v0,const SV& v1,const SV& v2) {
  Frame& f=*c.f;
  const int W=f.w;
  // Plane set-up in double, anchored inside the screen: a triangle cut by the near plane can
  // have a vertex tens of thousands of pixels away, and a long thin one (a span of overhead
  // wire, a kerb) has an area that is a small difference of huge products. In float its depth
  // plane came out wrong in places and stray pixels of it showed through nearer surfaces.
  const double x0=v0.x,y0=v0.y,x1=v1.x,y1=v1.y,x2=v2.x,y2=v2.y;
  const double area=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0);
  if(std::fabs(area)<1e-8)return;
  const SV* s[3]={&v0,&v1,&v2};
  if(s[0]->y>s[1]->y)std::swap(s[0],s[1]);
  if(s[1]->y>s[2]->y)std::swap(s[1],s[2]);
  if(s[0]->y>s[1]->y)std::swap(s[0],s[1]);
  int yStart=std::max(c.y0,(int)std::ceil(s[0]->y-.5f));
  int yEnd=std::min(c.y1,(int)std::ceil(s[2]->y-.5f));
  if(yStart>=yEnd)return;
  const double ia=1/area;
  // Reference point for the plane equations, near the pixels being drawn. Values are taken at
  // the start of each row span (in double) and stepped across it, so nothing cancels.
  const double xr=W*.5,yr=(yStart+yEnd)*.5;
  auto grad=[&](double a0,double a1,double a2,double& gx,double& gy,double& ar){
    gx=((a1-a0)*(y2-y0)-(a2-a0)*(y1-y0))*ia;
    gy=((a2-a0)*(x1-x0)-(a1-a0)*(x2-x0))*ia;
    ar=a0+gx*(xr-x0)+gy*(yr-y0);
  };
  double gqx,gqy,qr;grad(v0.q,v1.q,v2.q,gqx,gqy,qr);
  const float qdx=(float)gqx,qdy=(float)gqy;
  double gax[NA],gay[NA],gar[NA];
  float adx[NA],ady[NA],aRow[NA];   // aRow: attributes at the first pixel of this row's span
  bool setup=false;
  int rowSet=-1;
  const Texture* tex=c.tex;
  const Texture* etex=c.etex;
  float tw=tex?(float)tex->w:0,th=tex?(float)tex->h:0;
  bool hasEm=c.emissive.x>0||c.emissive.y>0||c.emissive.z>0;
  float* depth=f.depth.data();
  long long tested=0,shaded=0;
  for(int y=yStart;y<yEnd;y++){
    float py=y+.5f;
    auto xAt=[&](const SV* a,const SV* b){
      float t=(py-a->y)/(b->y-a->y);
      return a->x+(b->x-a->x)*t;
    };
    float xa=xAt(s[0],s[2]);
    float xb=py<s[1]->y?xAt(s[0],s[1]):xAt(s[1],s[2]);
    if(xa>xb)std::swap(xa,xb);
    int xs=std::max(0,(int)std::ceil(xa-.5f)),xe=std::min(W,(int)std::ceil(xb-.5f));
    if(xs>=xe)continue;
    const float pxs=xs+.5f;
    const float qs=(float)(qr+gqx*(pxs-xr)+gqy*(py-yr));
    size_t row=(size_t)y*W;
    uint8_t* dirtyRow=c.tileDirty+(size_t)(y/TILE)*c.tilesW;
    tested+=xe-xs;
    for(int x=xs;x<xe;x++){
      size_t i=row+x;
      float px=x+.5f;
      float q=qs+qdx*(px-pxs);
      if(!(q>depth[i]&&q>0))continue;
      shaded++;
      if(!setup){
        float A[3][NA];
        vertexAttrs(c,*v0.v,v0.q,A[0]);vertexAttrs(c,*v1.v,v1.q,A[1]);vertexAttrs(c,*v2.v,v2.q,A[2]);
        for(int k=0;k<NA;k++){grad(A[0][k],A[1][k],A[2][k],gax[k],gay[k],gar[k]);adx[k]=(float)gax[k];ady[k]=(float)gay[k];}
        setup=true;
        c.counters[2]++;
      }
      if(rowSet!=y){
        for(int k=0;k<NA;k++)aRow[k]=(float)(gar[k]+gax[k]*(pxs-xr)+gay[k]*(py-yr));
        rowSet=y;
      }
      float a[NA];
      for(int k=0;k<NA;k++)a[k]=aRow[k]+adx[k]*(px-pxs);
      float w=1/q;
      float cr,cg,cb,al=1;
      float ar=0,ag=0,ab=0;   // indirect part of cr,cg,cb (for the AO pass)
      if(c.sea){
        Vec3 col=seaColor(*c.s,a[A_WX]*w,a[A_WZ]*w,c.cam,c.time,px,py);
        cr=col.x;cg=col.y;cb=col.z;
      }else{
        float r=1,g=1,b=1;
        float er=1,eg=1,eb=1;
        if(tex){
          float u=a[A_U]*w,v=a[A_V]*w;
          float w2=w*w;
          float dudx=(adx[A_U]*q-a[A_U]*qdx)*w2*tw,dvdx=(adx[A_V]*q-a[A_V]*qdx)*w2*th;
          float dudy=(ady[A_U]*q-a[A_U]*qdy)*w2*tw,dvdy=(ady[A_V]*q-a[A_V]*qdy)*w2*th;
          float rho=std::max(dudx*dudx+dvdx*dvdx,dudy*dudy+dvdy*dvdy);
          float lod=std::max(0.f,(rho>1?.5f*fastLog2(rho):0)+c.lodBias);
          Sample t=sampleTex(*tex,u,v,lod);
          r=t.r;g=t.g;b=t.b;al=t.a;
          if(etex==tex){er=r;eg=g;eb=b;}
          else if(etex){Sample e=sampleTex(*etex,u,v,lod);er=e.r;eg=e.g;eb=e.b;}
        }
        if(c.cutout&&al<c.alphaTest)continue;
        if(c.mat&&g_weather){
          Vec3 P{a[A_WX]*w,a[A_WY]*w,a[A_WZ]*w};
          Vec3 N=normalize({a[A_NX],a[A_NY],a[A_NZ]});
          weather(*c.mat,P,N,r,g,b);
        }
        if(c.basic){cr=r*a[A_AR]*w;cg=g*a[A_AG]*w;cb=b*a[A_AB]*w;}
        else{
          g_dynShadowHit=false;
          float sh=c.useShadow&&!g_noshadow?shadowAt(*c.shadow,a[A_LX]*w,a[A_LY]*w,a[A_LZ]*w,w*c.shadowPerDepth):1;
          ar=r*a[A_AR]*w;ag=g*a[A_AG]*w;ab=b*a[A_AB]*w;
          cr=ar+r*a[A_DR]*sh*w;
          cg=ag+g*a[A_DG]*sh*w;
          cb=ab+b*a[A_DB]*sh*w;
          if(c.spec){
            const Light& Lt=c.s->light;
            Vec3 N=normalize({a[A_NX],a[A_NY],a[A_NZ]});
            Vec3 Vv=normalize(c.cam-Vec3(a[A_WX]*w,a[A_WY]*w,a[A_WZ]*w));
            float NdV=dot(N,Vv);
            if(NdV<0&&c.blend){N=N*-1;NdV=-NdV;}
            // Rough surfaces already carry an ambient specular term in their vertex light.
            float rw=std::clamp((.7f-c.rough)*2.f,0.f,1.f);
            if(NdV>0&&rw>0){
              // Sky reflection: the sharp sky for smooth surfaces, the ambient cube for rough
              // ones; Fresnel toward grazing angles fades with roughness. It counts as
              // indirect light, so the AO pass darkens it in corners and under things.
              Vec3 R=N*(2*NdV)-Vv;
              float rr=c.rough;
              Vec3 env=rr<.6f?mixv(c.s->sky.at(R),c.s->sky.ambient(R),rr/.6f):c.s->sky.ambient(R);
              if(R.y<0)env=env*std::max(.25f,1+R.y*3);   // below the horizon: the ground, darker
              float fw=std::pow(1-NdV,5.f)*(1-rr)*(1-rr);
              env=env*rw;
              float er=env.x*(c.f0.x+(1-c.f0.x)*fw),eg=env.y*(c.f0.y+(1-c.f0.y)*fw),eb=env.z*(c.f0.z+(1-c.f0.z)*fw);
              cr+=er;cg+=eg;cb+=eb;ar+=er;ag+=eg;ab+=eb;
            }
            if(sh>0){
            // Sun specular (GGX, Smith height-correlated, Schlick): the glare of the low sun
            // on asphalt, rails and paint, which the per-vertex terms cannot carry.
            float NdL=dot(N,Lt.sunDir);
            if(NdL>0&&NdV>0){
              Vec3 Hh=normalize(Vv+Lt.sunDir);
              float NdH=std::max(0.f,dot(N,Hh)),VdH=std::max(0.f,dot(Vv,Hh));
              float a2=c.alpha2;
              float dd=NdH*NdH*(a2-1)+1;
              float D=a2/(3.14159265f*dd*dd);
              float vis=.5f/(NdL*std::sqrt(NdV*NdV*(1-a2)+a2)+NdV*std::sqrt(NdL*NdL*(1-a2)+a2)+1e-5f);
              float fw=std::pow(1-VdH,5.f);
              // Cap the peak: on smooth glass and paint the sun's highlight is far smaller than a
              // pixel and would flicker under the TAA jitter (specular aliasing).
              float k=std::min(D*vis*NdL,6.f)*sh;
              float fr=c.f0.x+(1-c.f0.x)*fw,fg=c.f0.y+(1-c.f0.y)*fw,fb=c.f0.z+(1-c.f0.z)*fw;
              cr+=Lt.sunRadiance.x*k*fr;cg+=Lt.sunRadiance.y*k*fg;cb+=Lt.sunRadiance.z*k*fb;
            }
            }
          }
        }
        if(hasEm){
          float em=a[A_EM]*w;
          cr+=c.emissive.x*er*em;cg+=c.emissive.y*eg*em;cb+=c.emissive.z*eb*em;
        }
      }
      float* o=&f.color[i*3];
      if(c.blend){
        float op=c.opacity*al;
        if(c.additive){o[0]+=cr*op;o[1]+=cg*op;o[2]+=cb*op;}
        else{o[0]+=(cr-o[0])*op;o[1]+=(cg-o[1])*op;o[2]+=(cb-o[2])*op;}
        if(c.depthWrite&&op>.5f){depth[i]=q;dirtyRow[x/TILE]=1;}
        if(c.dynamic)f.dyn[i]|=1;
        if(!c.additive){float* am=&f.amb[i*3];float k=1-op;am[0]*=k;am[1]*=k;am[2]*=k;}
      }else{
        o[0]=cr;o[1]=cg;o[2]=cb;
        depth[i]=q;dirtyRow[x/TILE]=1;
        f.dyn[i]=c.dynamic|(!c.basic&&g_dynShadowHit?2:0);
        float* am=&f.amb[i*3];am[0]=ar;am[1]=ag;am[2]=ab;
        if(ar+ag+ab>0){
          float nx=a[A_NX],ny=a[A_NY],nz=a[A_NZ];
          // Face the camera (double-sided leaves and walls).
          float vx=c.cam.x-a[A_WX]*w,vy=c.cam.y-a[A_WY]*w,vz=c.cam.z-a[A_WZ]*w;
          if(nx*vx+ny*vy+nz*vz<0){nx=-nx;ny=-ny;nz=-nz;}
          uint16_t e=octEncode(normalize({nx,ny,nz}));
          f.nrm[i]=e?e:1;
        }else f.nrm[i]=0;
      }
    }
  }
  c.counters[0]+=tested;c.counters[1]+=shaded;
}

// Rasterize one cluster into a shadow depth buffer (orthographic from the sun).
void shadowCluster(const Scene& s,const Cluster& cl,const Mover* mv,std::vector<float>& depth,int W,int H,const float* M,
                   int& rx0,int& ry0,int& rx1,int& ry1){
  const Material& m=s.materials[cl.material];
  const Texture* tex=(m.cutout()&&m.map>=0)?&s.textures[m.map]:nullptr;
  size_t nv=cl.v.size();
  std::vector<float> P(nv*3);
  for(size_t i=0;i<nv;i++){
    Vec3 v=worldOf(mv,cl.v[i]);
    P[i*3]=M[0]*v.x+M[1]*v.y+M[2]*v.z+M[3];
    P[i*3+1]=M[4]*v.x+M[5]*v.y+M[6]*v.z+M[7];
    P[i*3+2]=M[8]*v.x+M[9]*v.y+M[10]*v.z+M[11];
  }
  for(size_t t=0;t+2<cl.idx.size();t+=3){
    uint32_t id[3]={cl.idx[t],cl.idx[t+1],cl.idx[t+2]};
    const float* p[3]={&P[id[0]*3],&P[id[1]*3],&P[id[2]*3]};
    float area=(p[1][0]-p[0][0])*(p[2][1]-p[0][1])-(p[2][0]-p[0][0])*(p[1][1]-p[0][1]);
    if(std::fabs(area)<1e-9f)continue;
    float ia=1/area;
    auto grad=[&](float a0,float a1,float a2,float& dx,float& dy){
      dx=((a1-a0)*(p[2][1]-p[0][1])-(a2-a0)*(p[1][1]-p[0][1]))*ia;
      dy=((a2-a0)*(p[1][0]-p[0][0])-(a1-a0)*(p[2][0]-p[0][0]))*ia;
    };
    float zdx,zdy,udx=0,udy=0,vdx=0,vdy=0;
    grad(p[0][2],p[1][2],p[2][2],zdx,zdy);
    if(tex){grad(cl.v[id[0]].u,cl.v[id[1]].u,cl.v[id[2]].u,udx,udy);grad(cl.v[id[0]].v,cl.v[id[1]].v,cl.v[id[2]].v,vdx,vdy);}
    const float* sp[3]={p[0],p[1],p[2]};
    if(sp[0][1]>sp[1][1])std::swap(sp[0],sp[1]);
    if(sp[1][1]>sp[2][1])std::swap(sp[1],sp[2]);
    if(sp[0][1]>sp[1][1])std::swap(sp[0],sp[1]);
    int y0=std::max(0,(int)std::ceil(sp[0][1]-.5f)),y1=std::min(H,(int)std::ceil(sp[2][1]-.5f));
    for(int y=y0;y<y1;y++){
      float py=y+.5f;
      auto xAt=[&](const float* a,const float* b){return a[0]+(b[0]-a[0])*((py-a[1])/(b[1]-a[1]));};
      float xa=xAt(sp[0],sp[2]);
      float xb=py<sp[1][1]?xAt(sp[0],sp[1]):xAt(sp[1],sp[2]);
      if(xa>xb)std::swap(xa,xb);
      int x0=std::max(0,(int)std::ceil(xa-.5f)),x1=std::min(W,(int)std::ceil(xb-.5f));
      if(x0>=x1){x0=std::max(0,std::min(W-1,(int)std::floor(xa)));x1=x0+1;}
      float dy=py-p[0][1];
      float* row=&depth[(size_t)y*W];
      bool wrote=false;
      for(int x=x0;x<x1;x++){
        float dx=x+.5f-p[0][0];
        float z=p[0][2]+zdx*dx+zdy*dy;
        if(z>=row[x])continue;
        if(tex){
          float u=cl.v[id[0]].u+udx*dx+udy*dy,v=cl.v[id[0]].v+vdx*dx+vdy*dy;
          if(sampleTex(*tex,u,v,2).a<m.alphaTest)continue;
        }
        row[x]=z;wrote=true;
      }
      if(wrote){rx0=std::min(rx0,x0);rx1=std::max(rx1,x1);ry0=std::min(ry0,y);ry1=std::max(ry1,y+1);}
    }
  }
}

bool castsShadow(const Scene& s,const Cluster& cl){
  const Material& m=s.materials[cl.material];
  return !m.blend()&&!(m.flags&(M_SEA|M_MARKING|M_BASIC));
}

} // namespace

// Static sun shadow map over the walkable area and its surroundings.
void buildShadow(Scene& s) {
  Shadow& sh=s.shadow;
  const Light& L=s.light;
  Vec3 fwd=L.sunDir*-1;
  Vec3 eye=L.sunDir*300;
  Vec3 rx=normalize(cross(fwd,{0,1,0}));
  Vec3 ry=cross(rx,fwd);
  // Fit the light-space rectangle to the region that matters: the whole modelled street
  // (|x| < 40, z -660..630, scene/world.js STREET) up its 4 % grade, buildings included.
  float left=1e9f,right=-1e9f,bottom=1e9f,top=-1e9f;
  for(int k=0;k<8;k++){
    float pz=k&4?630.f:-660.f,gy=-pz*.04f;
    Vec3 p{k&1?40.f:-40.f,gy+(k&2?36.f:-6.f),pz};
    Vec3 d=p-eye;
    left=std::min(left,dot(d,rx));right=std::max(right,dot(d,rx));
    bottom=std::min(bottom,dot(d,ry));top=std::max(top,dot(d,ry));
  }
  sh.w=8192;sh.h=std::clamp((int)std::lround(8192*(top-bottom)/(right-left)),768,4096);
  sh.depth.assign((size_t)sh.w*sh.h,1e9f);
  sh.dyn.clear();
  float sx=sh.w/(right-left),sy=sh.h/(top-bottom);
  sh.m[0]=rx.x*sx;sh.m[1]=rx.y*sx;sh.m[2]=rx.z*sx;sh.m[3]=(-dot(eye,rx)-left)*sx;
  sh.m[4]=-ry.x*sy;sh.m[5]=-ry.y*sy;sh.m[6]=-ry.z*sy;sh.m[7]=(top+dot(eye,ry))*sy;
  sh.m[8]=fwd.x;sh.m[9]=fwd.y;sh.m[10]=fwd.z;sh.m[11]=-dot(eye,fwd);
  int a=0,b=0,c=0,d=0;
  for(const Cluster& cl:s.clusters){
    if(cl.mover>=0||!castsShadow(s,cl))continue;
    if(cl.bmax.x-cl.bmin.x>1000)continue;   // the sea, distant land
    shadowCluster(s,cl,nullptr,sh.depth,sh.w,sh.h,sh.m,a,b,c,d);
  }
}

namespace {

struct Item { int c; float d; const Mover* mv; Vec3 bmin,bmax; int slot; };
struct CV { float x,y,w,sx,sy,q; };

struct View {
  const Scene* s;
  Camera cam;
  Vec3 right,up,back,fwd;
  float fx,fy,jx=0,jy=0;
  int W,H;
  float time;
  std::vector<Item> opaque,blended;
  std::vector<size_t> base;
  CV* cv=nullptr;
  std::unique_ptr<std::atomic<int>[]> state;
};

// Sky, sun disc and atmosphere for rows [y0,y1), after the opaque pass.
void skyAndAir(const View& V,Frame& f,int y0,int y1){
  const Scene& s=*V.s;
  const Light& L=s.light;
  const int W=V.W,H=V.H,G=4;
  int gw=W/G+2,gy0=y0/G,gy1=(y1-1)/G+1;
  struct GP{Vec3 sky,horizon,mist;};
  std::vector<GP> grid((size_t)gw*(gy1-gy0+1));
  const float g=.72f;
  for(int gy=gy0;gy<=gy1;gy++)for(int gx=0;gx<gw;gx++){
    float nx=2*(gx*G+.5f-V.jx)/W-1,ny=1-2*(gy*G+.5f-V.jy)/H;
    Vec3 v=normalize(V.right*(nx/V.fx)+V.up*(ny/V.fy)-V.back);
    GP& p=grid[(size_t)(gy-gy0)*gw+gx];
    p.sky=s.sky.at(v);
    p.horizon=s.sky.at({v.x,std::max(std::fabs(v.y)*.25f,.012f),v.z});
    float mu=dot(v,L.sunDir);
    float hg=(1-g*g)/(12.566f*std::pow(1+g*g-2*g*mu,1.5f));
    p.mist=L.sunRadiance*(hg*.16f+.004f)+p.horizon*.3f;
  }
  const float sunR=.0062f;
  for(int y=y0;y<y1;y++){
    int gy=y/G-gy0;float ty=(y%G+.5f)/G;
    float ny=1-2*(y+.5f-V.jy)/H;
    for(int x=0;x<W;x++){
      size_t i=(size_t)y*W+x;
      int gx=x/G;float tx=(x%G+.5f)/G;
      const GP &A=grid[(size_t)gy*gw+gx],&B=grid[(size_t)gy*gw+gx+1],&C=grid[(size_t)(gy+1)*gw+gx],&D=grid[(size_t)(gy+1)*gw+gx+1];
      float w00=(1-tx)*(1-ty),w10=tx*(1-ty),w01=(1-tx)*ty,w11=tx*ty;
      float* o=&f.color[i*3];
      float nx=2*(x+.5f-V.jx)/W-1;
      Vec3 Dd=V.right*(nx/V.fx)+V.up*(ny/V.fy)-V.back;
      float q=f.depth[i];
      if(q<=0){
        Vec3 c=A.sky*w00+B.sky*w10+C.sky*w01+D.sky*w11;
        Vec3 v=normalize(Dd);
        Vec3 dv=v-L.sunDir;
        float d=length(dv);
        if(d<sunR)c=c+Vec3(1,.78f,.5f)*(smoothstep(.0062f,.0048f,d)*900);
        o[0]=c.x;o[1]=c.y;o[2]=c.z;
        continue;
      }
      float w=1/q;
      float dl=length(Dd);
      float dist=w*dl;
      float wy=V.cam.pos.y+Dd.y*w;
      Vec3 horizon=A.horizon*w00+B.horizon*w10+C.horizon*w01+D.horizon*w11;
      Vec3 mist=A.mist*w00+B.mist*w10+C.mist*w01+D.mist*w11;
      float th=1-std::exp(-L.hazeDensity*dist);
      float ya=V.cam.pos.y-L.seaLevel,yb=wy-L.seaLevel,dy=yb-ya,Hh=L.mistHeight;
      float od=std::fabs(dy)>.01f
        ?L.mistDensity*dist*Hh*(std::exp(-std::max(ya,0.f)/Hh)-std::exp(-std::max(yb,0.f)/Hh))/dy
        :L.mistDensity*dist*std::exp(-std::max(ya,0.f)/Hh);
      float tm=1-std::exp(-od);
      {float* am=&f.amb[i*3];float T=(1-th)*(1-tm);am[0]*=T;am[1]*=T;am[2]*=T;}
      Vec3 c{o[0],o[1],o[2]};
      c=mixv(c,{horizon.x*L.hazeTint.x,horizon.y*L.hazeTint.y,horizon.z*L.hazeTint.z},th);
      c=mixv(c,mist,tm);
      o[0]=c.x;o[1]=c.y;o[2]=c.z;
    }
  }
}

void drawBand(const View& V,Frame& f,int y0,int y1,DrawStats& st,long long* counters) {
  const Scene& s=*V.s;
  const int W=V.W,H=V.H;
  const Camera& cam=V.cam;
  for(int y=y0;y<y1;y++)std::fill(f.depth.begin()+(size_t)y*W,f.depth.begin()+(size_t)(y+1)*W,0.f);
  std::fill(f.dyn.begin()+(size_t)y0*W,f.dyn.begin()+(size_t)y1*W,(uint8_t)0);
  std::fill(f.amb.begin()+(size_t)y0*W*3,f.amb.begin()+(size_t)y1*W*3,0.f);
  std::fill(f.nrm.begin()+(size_t)y0*W,f.nrm.begin()+(size_t)y1*W,(uint16_t)0);
  int tilesW=(W+TILE-1)/TILE,tilesH=(H+TILE-1)/TILE;
  std::vector<uint8_t> dirty((size_t)tilesW*tilesH,0);
  std::vector<float> tileMin((size_t)tilesW*tilesH,0);
  auto tileFar=[&](int tx,int ty)->float{
    size_t t=(size_t)ty*tilesW+tx;
    if(dirty[t]){
      float m=1e30f;
      int ya=std::max(y0,ty*TILE),yb=std::min(y1,ty*TILE+TILE),xa=tx*TILE,xb=std::min(W,xa+TILE);
      for(int y=ya;y<yb&&m>0;y++)for(int x=xa;x<xb;x++)m=std::min(m,f.depth[(size_t)y*W+x]);
      tileMin[t]=m;dirty[t]=0;
    }
    return tileMin[t];
  };
  const float nearZ=cam.nearZ;
  std::vector<Vtx> extra;
  extra.reserve(8);
  auto toCam=[&](Vec3 p,CV& o){
    float dx=p.x-cam.pos.x,dy=p.y-cam.pos.y,dz=p.z-cam.pos.z;
    o.x=(dx*V.right.x+dy*V.right.y+dz*V.right.z)*V.fx;
    o.y=(dx*V.up.x+dy*V.up.y+dz*V.up.z)*V.fy;
    o.w=-(dx*V.back.x+dy*V.back.y+dz*V.back.z);
  };
  auto drawItem=[&](const Item& it){
    const Cluster& cl=s.clusters[it.c];
    const Material& m=s.materials[cl.material];
    {
      float minx=1e30f,maxx=-1e30f,miny=1e30f,maxy=-1e30f,qmax=0;
      bool crosses=false;
      for(int k=0;k<8;k++){
        CV p;
        toCam({k&1?it.bmax.x:it.bmin.x,k&2?it.bmax.y:it.bmin.y,k&4?it.bmax.z:it.bmin.z},p);
        if(p.w<=nearZ){crosses=true;break;}
        float q=1/p.w;
        float sx=(p.x*q*.5f+.5f)*W+V.jx,sy=(.5f-p.y*q*.5f)*H+V.jy;
        minx=std::min(minx,sx);maxx=std::max(maxx,sx);miny=std::min(miny,sy);maxy=std::max(maxy,sy);
        qmax=std::max(qmax,q);
      }
      if(!crosses){
        int xa=std::max(0,(int)minx),xb=std::min(W-1,(int)maxx);
        int ya=std::max(y0,(int)miny),yb=std::min(y1-1,(int)maxy);
        if(xa>xb||ya>yb)return;
        if(!m.blend()){
          bool hidden=true;
          for(int ty=ya/TILE;ty<=yb/TILE&&hidden;ty++)
            for(int tx=xa/TILE;tx<=xb/TILE;tx++)
              if(qmax>=tileFar(tx,ty)){hidden=false;break;}
          if(hidden){st.occluded++;return;}
        }
      }
    }
    DrawCtx c;
    c.f=&f;c.s=&s;
    c.tex=m.map>=0?&s.textures[m.map]:nullptr;
    c.etex=m.emap>=0?&s.textures[m.emap]:nullptr;
    c.lodBias=m.lodBias;
    if(c.etex&&!c.tex)c.tex=c.etex;
    c.shadow=&s.shadow;
    c.mover=it.mv;
    c.mat=m.weathered()&&!(m.flags&(M_SEA|M_BASIC))?&m:nullptr;
    c.emissive=m.emissive*((m.flags&M_ANIM)?m.emScale:1.f);
    c.cam=cam.pos;c.time=V.time;
    c.blend=m.blend();c.additive=(m.flags&M_ADDITIVE)!=0;
    c.sea=(m.flags&M_SEA)!=0;
    c.cutout=m.cutout()||(c.tex&&c.tex->hasAlpha&&!c.blend&&(m.flags&M_FOLIAGE));
    c.alphaTest=m.alphaTest>0?m.alphaTest:.5f;
    c.depthWrite=!(m.flags&M_NODEPTHWRITE);
    c.basic=(m.flags&M_BASIC)!=0;
    c.useShadow=!s.shadow.depth.empty();
    {
      // Tiled surfaces had a roughness map in the three.js version (mean ~0.75 of the value).
      bool tiled=c.tex&&c.tex->repeatS&&c.tex->repeatT;
      float rough=std::clamp(m.rough*(tiled?.78f:1.f),.08f,1.f);
      c.alpha2=rough*rough*rough*rough;
      c.rough=rough;
      c.spec=!c.basic&&!c.sea&&!(m.flags&(M_FOLIAGE|M_MARKING))&&rough<.97f;
      Vec3 alb=m.color;
      if(c.tex)alb=alb*c.tex->average;
      c.f0=mixv({.04f,.04f,.04f},alb,m.metal);
    }
    c.opacity=m.opacity;
    {
      const float* M=s.shadow.m;
      float texPerM=std::sqrt(M[0]*M[0]+M[1]*M[1]+M[2]*M[2]);
      c.shadowPerDepth=texPerM*2/(V.fy*H)*.5f;
      c.texelM=1/texPerM;
    }
    c.dynamic=it.mv?1:0;
    c.y0=y0;c.y1=y1;c.tileDirty=dirty.data();c.tilesW=tilesW;c.counters=counters;
    bool cullBack=!(m.flags&M_DOUBLE);
    size_t nv=cl.v.size();
    CV* cv=V.cv+V.base[it.slot];
    {
      std::atomic<int>& stt=V.state[it.slot];
      int expect=0;
      if(stt.load(std::memory_order_acquire)!=2){
        if(stt.compare_exchange_strong(expect,1)){
          // Wires: push the tube surface out along its normal by half a pixel at that depth,
          // so a thin cable stays a continuous ~1px line instead of breaking into dots.
          bool wire=(m.flags&M_WIRE)!=0;
          float halfPx=1.f/(V.fy*H);
          for(size_t i=0;i<nv;i++){
            CV& o=cv[i];
            Vec3 wp=worldOf(it.mv,cl.v[i]);
            toCam(wp,o);
            if(wire&&o.w>nearZ){toCam(wp+octDecode(cl.v[i].nrm)*(o.w*halfPx*.45f),o);}   // ~0.5 px: the TAA jitter turns it into coverage
            if(o.w>nearZ){o.q=1/o.w;o.sx=(o.x*o.q*.5f+.5f)*W+V.jx;o.sy=(.5f-o.y*o.q*.5f)*H+V.jy;}
          }
          counters[3]+=nv;
          stt.store(2,std::memory_order_release);
        }else while(stt.load(std::memory_order_acquire)!=2)std::this_thread::yield();
      }
    }
    size_t nIdx=cl.idx.size();
    auto toScreen=[&](const CV& p,const Vtx* v,SV& o){
      float q=1/p.w;
      o.x=(p.x*q*.5f+.5f)*W+V.jx;o.y=(.5f-p.y*q*.5f)*H+V.jy;o.q=q;o.v=v;
    };
    for(size_t t=0;t+2<nIdx;t+=3){
      uint32_t i0=cl.idx[t],i1=cl.idx[t+1],i2=cl.idx[t+2];
      const CV &p0=cv[i0],&p1=cv[i1],&p2=cv[i2];
      int inside=(p0.w>nearZ)+(p1.w>nearZ)+(p2.w>nearZ);
      if(!inside)continue;
      if(p0.x>p0.w&&p1.x>p1.w&&p2.x>p2.w)continue;
      if(p0.x<-p0.w&&p1.x<-p1.w&&p2.x<-p2.w)continue;
      if(p0.y>p0.w&&p1.y>p1.w&&p2.y>p2.w)continue;
      if(p0.y<-p0.w&&p1.y<-p1.w&&p2.y<-p2.w)continue;
      SV sv[4];int n=0;
      if(inside==3){
        if(std::max({p0.sy,p1.sy,p2.sy})<y0-.5f||std::min({p0.sy,p1.sy,p2.sy})>y1+.5f)continue;
        sv[0]={p0.sx,p0.sy,p0.q,&cl.v[i0]};sv[1]={p1.sx,p1.sy,p1.q,&cl.v[i1]};sv[2]={p2.sx,p2.sy,p2.q,&cl.v[i2]};n=3;
      }else{
        extra.clear();
        const CV* P[3]={&p0,&p1,&p2};
        const Vtx* S[3]={&cl.v[i0],&cl.v[i1],&cl.v[i2]};
        CV pc[4];const Vtx* vc[4];
        for(int k=0;k<3;k++){
          int j=(k+1)%3;
          bool ain=P[k]->w>nearZ,bin=P[j]->w>nearZ;
          if(ain){pc[n]=*P[k];vc[n]=S[k];n++;}
          if(ain!=bin){
            float u=(nearZ-P[k]->w)/(P[j]->w-P[k]->w);
            pc[n]={P[k]->x+(P[j]->x-P[k]->x)*u,P[k]->y+(P[j]->y-P[k]->y)*u,nearZ};
            const Vtx &a=*S[k],&b=*S[j];
            Vtx r;
            r.x=a.x+(b.x-a.x)*u;r.y=a.y+(b.y-a.y)*u;r.z=a.z+(b.z-a.z)*u;
            r.u=a.u+(b.u-a.u)*u;r.v=a.v+(b.v-a.v)*u;
            for(int q=0;q<3;q++){r.amb[q]=(uint16_t)(a.amb[q]+(b.amb[q]-a.amb[q])*u+.5f);r.dir[q]=(uint16_t)(a.dir[q]+(b.dir[q]-a.dir[q])*u+.5f);}
            r.em=(uint16_t)(a.em+(b.em-a.em)*u+.5f);r.nrm=a.nrm;
            extra.push_back(r);
            vc[n]=&extra.back();n++;
          }
        }
        for(int k=0;k<n;k++)toScreen(pc[k],vc[k],sv[k]);
      }
      float area=(sv[1].x-sv[0].x)*(sv[2].y-sv[0].y)-(sv[2].x-sv[0].x)*(sv[1].y-sv[0].y);
      if(cullBack&&(g_mirrorPass?area<=0:area>=0))continue;   // the mirror view flips winding
      st.triangles++;
      rasterTri(c,sv[0],sv[1],sv[2]);
      if(n==4)rasterTri(c,sv[0],sv[2],sv[3]);
    }
    st.clusters++;
  };
  for(auto& it:V.opaque)drawItem(it);
  skyAndAir(V,f,y0,y1);
  for(auto& it:V.blended)drawItem(it);
}

} // namespace

// ---- a small pool: run(n, f) calls f(0..n-1) on the workers and the caller.
namespace {
class Pool {
 public:
  void setThreads(int n){
    stop();
    for(int i=0;i<n-1;i++)workers.emplace_back([this]{loop();});
  }
  int threads() const { return (int)workers.size()+1; }
  void run(int n,const std::function<void(int)>& f){
    if(workers.empty()||n<=1){for(int i=0;i<n;i++)f(i);return;}
    // Each run has its own batch (job, counter, pending), held by every worker that takes
    // part. With one shared counter a worker still leaving the last run could take an index
    // of this one against the old count, run an item twice and bring pending to 0 early:
    // run() returned while items were still running on the caller's dead stack frame.
    auto bt=std::make_shared<Batch>();
    bt->job=&f;bt->count=n;bt->pending=n;
    {
      std::lock_guard<std::mutex> l(m);
      cur=bt;gen++;
    }
    wake.notify_all();
    work(*bt);
    std::unique_lock<std::mutex> l(m);
    done.wait(l,[&]{return bt->pending==0;});
    cur.reset();
  }
  ~Pool(){stop();}
 private:
  struct Batch{
    const std::function<void(int)>* job=nullptr;
    int count=0,pending=0;          // pending: under m
    std::atomic<int> next{0};
  };
  void work(Batch& bt){
    for(;;){
      int i=bt.next.fetch_add(1);
      if(i>=bt.count)break;
      (*bt.job)(i);
      std::lock_guard<std::mutex> l(m);
      if(--bt.pending==0)done.notify_all();
    }
  }
  void loop(){
    int seen=0;
    for(;;){
      std::shared_ptr<Batch> bt;
      {
        std::unique_lock<std::mutex> l(m);
        wake.wait(l,[&]{return quit||gen!=seen;});
        if(quit)return;
        seen=gen;bt=cur;
      }
      if(bt)work(*bt);
    }
  }
  void stop(){
    {std::lock_guard<std::mutex> l(m);quit=true;}
    wake.notify_all();
    for(auto& t:workers)t.join();
    workers.clear();
    quit=false;
  }
  std::vector<std::thread> workers;
  std::mutex m;
  std::condition_variable wake,done;
  std::shared_ptr<Batch> cur;
  int gen=0;
  bool quit=false;
};
Pool g_pool;
}

void setThreads(int n){ g_pool.setThreads(std::max(1,n)); }
int threadCount(){ return g_pool.threads(); }

// ---- ambient occlusion: GTAO (Jimenez et al. 2016) on the depth buffer, two slices per pixel
// with a per-pixel, per-frame rotation (TAA averages it), a depth-aware blur, then the occluded
// share of each pixel's indirect light is taken away. Only the indirect term is touched: the sun
// already has its shadow map. See also norio/three-gtvbao (MIT) for the same idea on the GPU.
static inline float fastAcos(float x){
  float a=std::fabs(x);
  float r=((-.0187293f*a+.0742610f)*a-.2121144f)*a+1.5707288f;
  r*=std::sqrt(std::max(0.f,1-a));
  return x<0?3.14159265f-r:r;
}
static void ambientOcclusion(const View& V,Frame& f) {
  const int W=f.w,H=f.h;
  if(f.aoStrength<=0)return;
  // Half resolution: one pixel of each 2x2 block, a different one every frame.
  const int hw=(W+1)/2,hh=(H+1)/2;
  const int ox=f.frameNo&1,oy=(f.frameNo>>1)&1;
  const float R=f.aoRadius,R2=R*R,invR2=1/R2;
  const float pxPerM=V.fx*W*.5f;     // pixels per metre at depth 1
  const float PI=3.14159265f;
  const int STEPS=6,SL=2;
  const float fr=(f.frameNo%64)*.618034f;
  const float kx=2/(W*V.fx),ky=2/(H*V.fy);
  const float bx=(.5f-V.jx)*kx-1/V.fx,by=1/V.fy-(.5f-V.jy)*ky;
  f.aoTmp.resize((size_t)hw*hh*2);   // [ao, depth of the pixel it was taken at]
  int nb=std::min(hh,g_pool.threads()*4);
  g_pool.run(nb,[&](int b){
    for(int hy=hh*b/nb;hy<hh*(b+1)/nb;hy++)for(int hx=0;hx<hw;hx++){
      float* out=&f.aoTmp[((size_t)hy*hw+hx)*2];
      int x=std::min(W-1,hx*2+ox),y=std::min(H-1,hy*2+oy);
      size_t i=(size_t)y*W+x;
      float q=f.depth[i];
      uint16_t ne=f.nrm[i];
      out[1]=ne?q:0;
      if(q<=0||!ne){out[0]=1;continue;}
      float rPx=R*pxPerM*q;
      if(rPx<2){out[0]=1;continue;}
      rPx=std::min(rPx,90.f);
      float w=1/q;
      Vec3 P{(x*kx+bx)*w,(by-y*ky)*w,-w};
      float il=1/length(P);
      Vec3 Vd=P*-il;
      Vec3 Nw=octDecode(ne);
      Vec3 N{dot(Nw,V.right),dot(Nw,V.up),dot(Nw,V.back)};
      float ign=fract(52.9829189f*fract(.06711056f*x+.00583715f*y));
      float rot=fract(ign+fr),jit=fract(ign*7.13f+fr*1.71f);
      float vis=0;
      for(int sl=0;sl<SL;sl++){
        float ang=(sl+rot)*PI/SL;
        float dx=std::cos(ang),dy=std::sin(ang);
        Vec3 dir{dx,-dy,0};
        Vec3 ortho=dir-Vd*dot(dir,Vd);
        Vec3 axis=normalize(cross(dir,Vd));
        Vec3 pn=N-axis*dot(N,axis);
        float pl=length(pn);
        if(pl<1e-4f){vis+=1;continue;}
        float cosN=std::clamp(dot(pn,Vd)/pl,-1.f,1.f);
        float n=(dot(pn,ortho)<0?-1.f:1.f)*fastAcos(cosN);
        float hc[2];
        for(int side=0;side<2;side++){
          float sgn=side?1.f:-1.f;
          float best=-1;
          for(int k=0;k<STEPS;k++){
            float t=(k+jit)/STEPS;t=t*t*rPx+1.5f;
            int sx=(int)(x+.5f+dx*t*sgn),sy=(int)(y+.5f+dy*t*sgn);
            if(sx<0||sy<0||sx>=W||sy>=H)break;
            float qs=f.depth[(size_t)sy*W+sx];
            if(qs<=0)continue;
            float ws=1/qs;
            Vec3 d{(sx*kx+bx)*ws-P.x,(by-sy*ky)*ws-P.y,-ws-P.z};
            float l2=dot(d,d);
            if(l2<1e-8f||l2>=R2)continue;
            float c=dot(d,Vd)/std::sqrt(l2);
            float fall=1-l2*invR2;
            best=std::max(best,-1+(c+1)*fall);
          }
          hc[side]=best;
        }
        float h0=-fastAcos(hc[0]),h1=fastAcos(hc[1]);
        h0=n+std::max(h0-n,-PI*.5f);h1=n+std::min(h1-n,PI*.5f);
        float sn=std::sin(n);
        float a=.25f*(-std::cos(2*h0-n)+cosN+2*h0*sn)+.25f*(-std::cos(2*h1-n)+cosN+2*h1*sn);
        vis+=pl*a;
      }
      out[0]=std::clamp(vis/SL,0.f,1.f);
    }
  });
  // Depth-aware upsample and blur (the 4x4 half-res neighbourhood), then take the occluded
  // share of the indirect light away.
  const float st=f.aoStrength;
  int nf=std::min(H,g_pool.threads()*4);
  g_pool.run(nf,[&](int b){
    for(int y=H*b/nf;y<H*(b+1)/nf;y++)for(int x=0;x<W;x++){
      size_t i=(size_t)y*W+x;
      float q=f.depth[i];
      if(q<=0||!f.nrm[i]){f.ao[i]=1;continue;}
      int cx=(x-ox)>>1,cy=(y-oy)>>1;
      float sum=0,ws=0;
      for(int j=-1;j<=2;j++){
        int yy=cy+j;if(yy<0||yy>=hh)continue;
        for(int k=-1;k<=2;k++){
          int xx=cx+k;if(xx<0||xx>=hw)continue;
          const float* h=&f.aoTmp[((size_t)yy*hw+xx)*2];
          if(h[1]<=0)continue;
          float dz=(q-h[1])/q;                // relative depth difference
          float wd=1/(1+dz*dz*4000.f);
          float ddx=(xx*2+ox)-x,ddy=(yy*2+oy)-y;
          float wgt=wd/(1+.15f*(ddx*ddx+ddy*ddy));
          sum+=h[0]*wgt;ws+=wgt;
        }
      }
      float a=ws>1e-4f?sum/ws:1;
      f.ao[i]=a;
      if(a>=1)continue;
      float kk=(1-a)*st;
      float* o=&f.color[i*3];const float* am=&f.amb[i*3];
      o[0]=std::max(0.f,o[0]-am[0]*kk);o[1]=std::max(0.f,o[1]-am[1]*kk);o[2]=std::max(0.f,o[2]-am[2]*kk);
    }
  });
}

// Blend this frame with the previous one, reprojected through the depth buffer.
static void resolveTemporal(Frame& f) {
  const uint8_t FRESH=64;   // histN flag: history restarted where a car uncovered the surface
  const int W=f.w,H=f.h;
  size_t n=(size_t)W*H*3;
  if(f.history.size()!=n||!f.prev.valid||f.histW.size()!=(size_t)W*H){
    f.history=f.color;
    f.histW.resize((size_t)W*H);
    for(size_t i=0;i<(size_t)W*H;i++)f.histW[i]=f.depth[i]>0?1/f.depth[i]:0;
    f.histDyn=f.dyn;
    f.histN.assign((size_t)W*H,1);
    return;
  }
  f.scratch.resize(n);
  std::vector<float> newW((size_t)W*H);
  std::vector<uint8_t> newN((size_t)W*H,1);
  const Frame::View& c=f.cur;const Frame::View& p=f.prev;
  int nb=std::min(H,g_pool.threads()*2);
  g_pool.run(nb,[&](int b){
    for(int y=H*b/nb;y<H*(b+1)/nb;y++)for(int x=0;x<W;x++){
      size_t i=(size_t)y*W+x;
      const float* cc=&f.color[i*3];
      float* out=&f.scratch[i*3];
      float q=f.depth[i];
      newW[i]=q>0?1/q:0;
      auto keep=[&]{out[0]=cc[0];out[1]=cc[1];out[2]=cc[2];};
      // World point (or direction, for the sky) under this pixel's unjittered centre: the history
      // is the average of the jittered samples, centred on the pixel. (Starting from the jittered
      // sample point fetched the history half a pixel off, a different way each frame: the whole
      // picture swam by the jitter and fine detail -- rails, wires, edges, signs -- flickered.)
      float nx=(2*(x+.5f)/W-1)/c.fx,ny=(1-2*(y+.5f)/H)/c.fy;
      Vec3 dir=c.right*nx+c.up*ny-c.back;
      float px,py,pw;
      if(q>0){
        Vec3 d=c.pos+dir*(1/q)-p.pos;
        pw=-dot(d,p.back);
        if(pw<=1e-4f){keep();continue;}
        px=(dot(d,p.right)*p.fx/pw*.5f+.5f)*W-.5f;py=(.5f-dot(d,p.up)*p.fy/pw*.5f)*H-.5f;
      }else{
        float dw=-dot(dir,p.back);
        if(dw<=1e-4f){keep();continue;}
        pw=0;
        px=(dot(dir,p.right)*p.fx/dw*.5f+.5f)*W-.5f;py=(.5f-dot(dir,p.up)*p.fy/dw*.5f)*H-.5f;
      }
      // Half a pixel of slack at the borders: with the camera still, the top row reprojects to
      // py = -1e-6 or so, and dropping its history made the whole row blink.
      if(px<-.5f||py<-.5f||px>W-.5f||py>H-.5f){keep();continue;}
      px=std::clamp(px,0.f,(float)(W-1));py=std::clamp(py,0.f,(float)(H-1));
      int xi=(int)px,yi=(int)py;
      // Did the previous frame see this same surface here?
      // How far the picture moved here since the last frame, in pixels.
      float mx=px-x,my=py-y,motion=std::sqrt(mx*mx+my*my);
      float moving=std::clamp((motion-.25f)*2.f,0.f,1.f);
      bool same=!(f.dyn[i]&1);
      // Under a car's moving shadow (now or in the last frame): keep the history, but bound it by
      // this frame's neighbourhood as when walking, or the shadow would trail.
      const uint8_t hd=f.histDyn[(size_t)std::min(H-1,(int)(py+.5f))*W+std::min(W-1,(int)(px+.5f))];
      bool shadowMoves=((f.dyn[i]|hd)&2)!=0;
      if(shadowMoves)moving=1;
      // Uncovered: a car was here in the last frame and has gone. Its history is the car (and its
      // shadow), not this surface; clamped and kept at .86 it stayed as a striped ghost of the car
      // that the still-camera weights (up to 31/32, no neighbourhood bound) then held for seconds.
      // Start a fresh running average there (FRESH), so a single sample taken on an edge does not
      // linger as it would under the 0.94 floor.
      if(!(f.dyn[i]&1)&&(hd&1)){keep();newN[i]=1|FRESH;continue;}
      if(same){
        // Any of the 3x3 history pixels around the reprojected point: with the sub-pixel jitter a
        // rail or a wire a pixel wide lands on the neighbour as often as on the nearest pixel, and
        // testing only that one threw its history away every other frame (it flickered).
        int xr=std::min(W-1,(int)(px+.5f)),yr=std::min(H-1,(int)(py+.5f));
        bool depthOk=false,train=false;
        for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){
          int xx=std::clamp(xr+dx,0,W-1),yy=std::clamp(yr+dy,0,H-1);
          size_t h=(size_t)yy*W+xx;
          float hw=f.histW[h];
          train|=(f.histDyn[h]&1)!=0;
          depthOk|=!(f.histDyn[h]&1)&&(pw==0?hw==0:(hw>0&&std::fabs(hw-pw)<.02f*pw+.02f));
        }
        // Standing still (the breathing sway moves the picture by a twentieth of a pixel a frame)
        // nothing can be uncovered, so the history here is this same spot whatever depth the
        // last jittered sample happened to hit. Fine structure seen edge-on -- the purlins under
        // the far platform roof, a grazing roof face -- samples a different member at a
        // different depth on every frame, failed the depth test and blinked.
        same=depthOk||(motion<.2f&&!train);
      }
      // History weight. Walking or looking around: a fixed 0.94 as before. Standing still: a
      // running average of the frames seen so far, up to 32 (one whole jitter cycle), so a
      // sub-pixel wire or edge that one sample in many hits settles instead of jumping by a
      // sixteenth of its contrast each time (never below 0.94, so it settles as fast as before).
      float keepW=.86f;
      if(same){
        int xr=std::min(W-1,(int)(px+.5f)),yr=std::min(H-1,(int)(py+.5f));
        const uint8_t hn=f.histN[(size_t)yr*W+xr];
        const bool fresh=(hn&FRESH)!=0;
        int n=std::min(31,hn&(FRESH-1));
        if(motion<.2f&&!shadowMoves){
          keepW=fresh?n/(n+1.f):std::max(.94f,n/(n+1.f));
          newN[i]=(uint8_t)(n+1);
        }else{keepW=fresh?std::min(.94f,n/(n+1.f)):.94f;newN[i]=16;}
        if(fresh&&n+1<16)newN[i]=(uint8_t)((n+1)|FRESH);
      }
      // Catmull-Rom history fetch: bilinear would soften the picture a
      // little more on every frame while walking.
      float tx=px-xi,ty=py-yi;
      auto cr=[](float t,float* w){
        float t2=t*t,t3=t2*t;
        w[0]=-.5f*t3+t2-.5f*t;w[1]=1.5f*t3-2.5f*t2+1;w[2]=-1.5f*t3+2*t2+.5f*t;w[3]=.5f*t3-.5f*t2;
      };
      float wx[4],wy[4];cr(tx,wx);cr(ty,wy);
      float hs[3]={0,0,0};
      float hlo[3]={1e30f,1e30f,1e30f},hhi[3]={-1e30f,-1e30f,-1e30f};   // the 2x2 nearest taps
      for(int j=0;j<4;j++){
        int yy=std::clamp(yi-1+j,0,H-1);
        for(int k2=0;k2<4;k2++){
          int xx=std::clamp(xi-1+k2,0,W-1);
          const float* hv=&f.history[((size_t)yy*W+xx)*3];
          float wgt=wx[k2]*wy[j];
          hs[0]+=hv[0]*wgt;hs[1]+=hv[1]*wgt;hs[2]+=hv[2]*wgt;
          if((j==1||j==2)&&(k2==1||k2==2))
            for(int k=0;k<3;k++){hlo[k]=std::min(hlo[k],hv[k]);hhi[k]=std::max(hhi[k],hv[k]);}
        }
      }
      float lo[3]={1e30f,1e30f,1e30f},hi[3]={-1e30f,-1e30f,-1e30f};
      for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){
        int xx=std::clamp(x+dx,0,W-1),yy=std::clamp(y+dy,0,H-1);
        const float* v=&f.color[((size_t)yy*W+xx)*3];
        for(int k=0;k<3;k++){lo[k]=std::min(lo[k],v[k]);hi[k]=std::max(hi[k],v[k]);}
      }
      for(int k=0;k<3;k++){
        float h=std::max(0.f,hs[k]);
        if(same){
          // Same surface. Bound the history by the four history pixels it was interpolated from
          // (against Catmull-Rom overshoot) and, once the picture moves by more than about half a
          // pixel (walking, looking around), also loosely by this frame's 3x3 neighbourhood so
          // nothing trails. Standing still (the breathing sway is a fraction of a pixel) the
          // neighbourhood bound is left out: the lighting does not depend on the view (baked into
          // the vertices, plus the static sun shadow), so the history stays valid, and the bound
          // threw it away wherever a whole patch changed at once with the jitter -- two faces
          // meeting at almost the same depth, sub-pixel rafters, a grazing roof face. Those
          // patches blinked between the two colours.
          h=std::clamp(h,hlo[k],hhi[k]);
          float r=hi[k]-lo[k];
          if(shadowMoves)r=0;   // a car's shadow moving over a still surface: this frame's bound, no slack
          h+=(std::clamp(h,lo[k]-r,hi[k]+r)-h)*moving;
          out[k]=cc[k]+(h-cc[k])*keepW;
        }else{
          h=std::clamp(h,lo[k],hi[k]);
          out[k]=cc[k]+(h-cc[k])*.86f;
        }
      }
    }
  });
  f.color.swap(f.scratch);
  f.history=f.color;
  f.histW.swap(newW);
  f.histDyn=f.dyn;
  f.histN.swap(newN);
}


// Shadows of the moving parts, redrawn into Shadow::dyn every frame.
static void dynamicShadows(Scene& s,const std::vector<int>& list) {
  Shadow& sh=s.shadow;
  if(sh.depth.empty())return;
  if(sh.dyn.size()!=sh.depth.size()){sh.dyn.assign(sh.depth.size(),1e9f);sh.dx0=sh.dy0=sh.dx1=sh.dy1=0;}
  for(int y=sh.dy0;y<sh.dy1;y++)std::fill(sh.dyn.begin()+(size_t)y*sh.w+sh.dx0,sh.dyn.begin()+(size_t)y*sh.w+sh.dx1,1e9f);
  int x0=sh.w,y0=sh.h,x1=0,y1=0;
  for(int ci:list){
    const Cluster& cl=s.clusters[ci];
    shadowCluster(s,cl,&s.movers[cl.mover],sh.dyn,sh.w,sh.h,sh.m,x0,y0,x1,y1);
  }
  if(x1<=x0){x0=y0=x1=y1=0;}
  // Keep a one-texel margin for the bilinear taps.
  sh.dx0=std::max(0,x0-1);sh.dy0=std::max(0,y0-1);sh.dx1=std::min(sh.w,x1+1);sh.dy1=std::min(sh.h,y1+1);
}

static DrawStats renderView(Scene& s,const Camera& cam,Frame& f,float time,bool mirror,float mjx,float mjy);
DrawStats render(Scene& s,const Camera& cam,Frame& f,float time) {
  static Frame mf;
  bool hasMirror=false;
  for(const Material& m:s.materials)if(m.flags&M_SEA){hasMirror=true;break;}
  float jx=0,jy=0;
  if(f.taa){
    auto halton=[](unsigned i,unsigned b){float r=0,fr=1;while(i){fr/=b;r+=fr*(i%b);i/=b;}return r;};
    unsigned n=f.frameNo%32+1;
    jx=halton(n,2)-.5f;jy=halton(n,3)-.5f;
  }
  g_mirror=nullptr;
  if(hasMirror){
    if(mf.w!=f.w||mf.h!=f.h)mf.resize(f.w,f.h);
    mf.taa=false;
    g_mirrorPass=true;
    renderView(s,cam,mf,time,true,jx,jy);
    g_mirrorPass=false;
    g_mirror=&mf;
  }
  DrawStats st=renderView(s,cam,f,time,false,jx,jy);
  g_mirror=nullptr;
  return st;
}
static DrawStats renderView(Scene& s,const Camera& cam0,Frame& f,float time,bool mirror,float mjx,float mjy) {
  auto t0=std::chrono::steady_clock::now();
  DrawStats st;
  View V;
  Camera cam=cam0;
  const float wy=s.light.seaLevel;
  if(mirror)cam.pos.y=2*wy-cam.pos.y;
  V.s=&s;V.cam=cam;V.W=f.w;V.H=f.h;V.time=time;
  float cy=std::cos(cam.yaw),sy=std::sin(cam.yaw),cp=std::cos(cam.pitch),sp=std::sin(cam.pitch);
  float cr=std::cos(cam.roll),sr=std::sin(cam.roll);
  auto rx=[&](Vec3 v){return Vec3(v.x,v.y*cp-v.z*sp,v.y*sp+v.z*cp);};
  auto ry=[&](Vec3 v){return Vec3(v.x*cy+v.z*sy,v.y,-v.x*sy+v.z*cy);};
  V.right=ry(rx({cr,sr,0}));V.up=ry(rx({-sr,cr,0}));V.back=ry(rx({0,0,1}));V.fwd=V.back*-1;
  if(mirror){   // reflect the basis in the water plane (a left-handed view: winding flips)
    V.right.y=-V.right.y;V.up.y=-V.up.y;V.back.y=-V.back.y;V.fwd.y=-V.fwd.y;
  }
  V.fy=1/std::tan(cam.fovY*3.14159265f/360);
  V.fx=V.fy/((float)f.w/f.h);
  V.jx=mjx;V.jy=mjy;
  f.cur={cam.pos,V.right,V.up,V.back,V.fx,V.fy,V.jx,V.jy,true};
  f.dyn.resize((size_t)f.w*f.h);
  Vec3 planes[4]={
    normalize(V.fwd*(1/V.fx)+V.right),normalize(V.fwd*(1/V.fx)-V.right),
    normalize(V.fwd*(1/V.fy)+V.up),normalize(V.fwd*(1/V.fy)-V.up)};
  auto visible=[&](Vec3 mn,Vec3 mx)->bool{
    for(const Vec3& n:planes){
      Vec3 pv{n.x>0?mx.x:mn.x,n.y>0?mx.y:mn.y,n.z>0?mx.z:mn.z};
      if(dot(pv-cam.pos,n)<0)return false;
    }
    Vec3 nv{V.fwd.x>0?mn.x:mx.x,V.fwd.y>0?mn.y:mx.y,V.fwd.z>0?mn.z:mx.z};
    return dot(nv-cam.pos,V.fwd)<=cam.farZ;
  };
  size_t total=0;
  std::vector<int> moving;
  for(int ci:s.order){
    const Cluster& cl=s.clusters[ci];
    const Mover* mv=nullptr;
    Vec3 mn=cl.bmin,mx=cl.bmax;
    if(cl.mover>=0){
      const Mover& M=s.movers[cl.mover];
      if(!M.visible)continue;
      if(castsShadow(s,cl))moving.push_back(ci);
      if(!M.identity()){
        mv=&M;
        mn={1e30f,1e30f,1e30f};mx={-1e30f,-1e30f,-1e30f};
        for(int k=0;k<8;k++){
          Vec3 p=M.apply(k&1?cl.bmax.x:cl.bmin.x,k&2?cl.bmax.y:cl.bmin.y,k&4?cl.bmax.z:cl.bmin.z);
          mn={std::min(mn.x,p.x),std::min(mn.y,p.y),std::min(mn.z,p.z)};
          mx={std::max(mx.x,p.x),std::max(mx.y,p.y),std::max(mx.z,p.z)};
        }
      }else mv=&M;
    }
    if(!visible(mn,mx))continue;
    if(mirror&&(s.materials[cl.material].flags&M_SEA))continue;
    Vec3 n{std::clamp(cam.pos.x,mn.x,mx.x),std::clamp(cam.pos.y,mn.y,mx.y),std::clamp(cam.pos.z,mn.z,mx.z)};
    Vec3 c=n-cam.pos;
    float d=dot(c,c);
    int slot=(int)V.base.size();
    V.base.push_back(total);total+=cl.v.size();
    if(s.materials[cl.material].blend()){Vec3 m=(mn+mx)*.5f-cam.pos;V.blended.push_back({ci,dot(m,m),mv,mn,mx,slot});}
    else V.opaque.push_back({ci,d,mv,mn,mx,slot});
  }
  if(!mirror)dynamicShadows(s,moving);
  std::sort(V.opaque.begin(),V.opaque.end(),[](const Item& a,const Item& b){return a.d<b.d;});
  static std::vector<CV> cvStore;
  if(cvStore.size()<total)cvStore.resize(total+total/4);
  V.cv=cvStore.data();
  V.state.reset(new std::atomic<int>[V.base.size()+1]);
  for(size_t i=0;i<V.base.size();i++)V.state[i].store(0);
  std::sort(V.blended.begin(),V.blended.end(),[](const Item& a,const Item& b){return a.d>b.d;});
  int nb=g_pool.threads()==1?1:std::min(g_pool.threads()*3,(f.h+TILE-1)/TILE);
  int rows=((f.h+TILE-1)/TILE+nb-1)/nb*TILE;
  nb=(f.h+rows-1)/rows;
  std::vector<DrawStats> bs(nb);
  std::vector<std::array<long long,4>> bc(nb,{0,0,0,0});
  g_pool.run(nb,[&](int b){
    drawBand(V,f,b*rows,std::min(f.h,(b+1)*rows),bs[b],bc[b].data());
  });
  if(mirror){f.frameNo++;st.ms=std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now()-t0).count();return st;}
  {auto ta=std::chrono::steady_clock::now();
  ambientOcclusion(V,f);
  if(getenv("KC_AOTIME"))fprintf(stderr,"ao %.1f ms\n",std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now()-ta).count());}
  if(f.taa)resolveTemporal(f);
  f.prev=f.cur;f.frameNo++;
  // Sun on screen, for the shafts.
  {
    Vec3 d=s.light.sunDir;
    float w=dot(d,V.fwd);
    f.sunVis=0;
    if(w>0){
      float sxp=dot(d,V.right)*V.fx/w,syp=dot(d,V.up)*V.fy/w;
      f.sunScreen={sxp*.5f+.5f,.5f-syp*.5f,0};
      float off=std::max(std::fabs(sxp),std::fabs(syp));
      f.sunVis=smoothstep(1.6f,.9f,off);
    }
  }
  for(int b=0;b<nb;b++){
    st.clusters+=bs[b].clusters;st.triangles+=bs[b].triangles;st.occluded+=bs[b].occluded;
    st.tested+=bc[b][0];st.pixels+=bc[b][1];st.setup+=(int)bc[b][2];st.vertices+=bc[b][3];
  }
  st.ms=std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now()-t0).count();
  return st;
}

// ---- post (the three.js version's post.js): sun shafts, bloom, auto exposure, then the lens
// (barrel distortion, chromatic aberration, vignette), the AgX-like curve and grain.
namespace {
inline Vec3 agx(Vec3 c){
  auto mul=[](const float* M,Vec3 v){return Vec3(M[0]*v.x+M[3]*v.y+M[6]*v.z,M[1]*v.x+M[4]*v.y+M[7]*v.z,M[2]*v.x+M[5]*v.y+M[8]*v.z);};
  static const float inM[9]={0.842479062253094f,0.0423282422610123f,0.0423756549057051f,
                             0.0784335999999992f,0.878468636469772f,0.0784336f,
                             0.0792237451477643f,0.0791661274605434f,0.879142973793104f};
  static const float outM[9]={1.19687900512017f,-0.0528968517574562f,-0.0529716355144438f,
                              -0.0980208811401368f,1.15190312990417f,-0.0980434501171241f,
                              -0.0990297440797205f,-0.0989611768448433f,1.15107367264116f};
  c=mul(inM,{std::max(c.x,0.f),std::max(c.y,0.f),std::max(c.z,0.f)});
  float v[3]={c.x,c.y,c.z};
  for(float& x:v){
    x=std::clamp((std::log2(std::max(x,1e-10f))+12.47393f)/16.5f,0.f,1.f);
    float x2=x*x,x4=x2*x2;
    x=15.5f*x4*x2-40.14f*x4*x+31.96f*x4-6.868f*x2*x+.4298f*x2+.1191f*x-.00232f;
    x=std::pow(std::max(x,0.f),1.12f);
  }
  float l=v[0]*.2126f+v[1]*.7152f+v[2]*.0722f;
  Vec3 o{l+(v[0]-l)*1.3f,l+(v[1]-l)*1.3f,l+(v[2]-l)*1.3f};
  o=mul(outM,o);
  return {std::max(o.x,0.f),std::max(o.y,0.f),std::max(o.z,0.f)};
}
inline float hashf(float x,float y){
  float p3x=fract(x*.1031f),p3y=fract(y*.1031f),p3z=fract(x*.1031f);
  float d=p3x*(p3y+33.33f)+p3y*(p3z+33.33f)+p3z*(p3x+33.33f);
  p3x+=d;p3y+=d;p3z+=d;
  return fract((p3x+p3y)*p3z);
}
}

void post(const Scene& s,Frame& f,const Post& P,float dt,float time) {
  const int W=f.w,H=f.h,bw=f.bw,bh=f.bh;
  // Quarter-resolution copy (clamped like the HDR clamp pass) for shafts, bloom and metering.
  std::vector<float> q((size_t)bw*bh*3);
  for(int y=0;y<bh;y++)for(int x=0;x<bw;x++){
    float acc[3]={0,0,0};int n=0;
    for(int dy=0;dy<4;dy++)for(int dx=0;dx<4;dx++){
      int sx=std::min(W-1,x*4+dx),sy=std::min(H-1,y*4+dy);
      const float* c=&f.color[((size_t)sy*W+sx)*3];
      for(int k=0;k<3;k++)acc[k]+=std::min(c[k],64.f);
      n++;
    }
    for(int k=0;k<3;k++)q[((size_t)y*bw+x)*3+k]=acc[k]/n;
  }
  float aspect=(float)W/H;
  // Sun shafts: bright pixels near the sun, smeared radially toward it.
  std::vector<float> shafts((size_t)bw*bh*3,0);
  if(P.shafts>0&&f.sunVis>0){
    std::vector<float> mask((size_t)bw*bh*3);
    float su=f.sunScreen.x,sv=f.sunScreen.y;
    for(int y=0;y<bh;y++)for(int x=0;x<bw;x++){
      size_t i=((size_t)y*bw+x)*3;
      float u=(x+.5f)/bw,v=(y+.5f)/bh;
      float dx=(u-su)*aspect,dy=v-sv;
      float nearF=std::exp(-(dx*dx+dy*dy)*30);
      float l=q[i]*.2126f+q[i+1]*.7152f+q[i+2]*.0722f;
      float k=smoothstep(4,14,l)*nearF;
      for(int c=0;c<3;c++)mask[i+c]=std::min(q[i+c],40.f)*k;
    }
    int nb=std::min(bh,threadCount()*2);
    g_pool.run(nb,[&](int b){
      for(int y=bh*b/nb;y<bh*(b+1)/nb;y++)for(int x=0;x<bw;x++){
        float u=(x+.5f)/bw,v=(y+.5f)/bh;
        float du=su-u,dv=sv-v;
        float acc[3]={0,0,0},w=1,ws=0;
        float j=hash2(x*1.0f,y*1.0f);
        for(int i=0;i<32;i++){
          float t=(i+j)/32*.92f;
          int sx=(int)((u+du*t)*bw),sy=(int)((v+dv*t)*bh);
          if(sx>=0&&sy>=0&&sx<bw&&sy<bh){const float* m=&mask[((size_t)sy*bw+sx)*3];acc[0]+=m[0]*w;acc[1]+=m[1]*w;acc[2]+=m[2]*w;}
          ws+=w;w*=.95f;
        }
        float k=.32f*f.sunVis*P.shafts/ws;
        float* o=&shafts[((size_t)y*bw+x)*3];
        o[0]=acc[0]*k;o[1]=acc[1]*k*.82f;o[2]=acc[2]*k*.62f;
      }
    });
  }
  // Bloom: soft threshold at 5, two blur scales.
  std::vector<float>& A=f.bloomA;std::vector<float>& B=f.bloomB;
  A.assign((size_t)bw*bh*3,0);B.assign((size_t)bw*bh*3,0);
  for(size_t i=0;i<(size_t)bw*bh;i++){
    float* c=&q[i*3];
    for(int k=0;k<3;k++)c[k]+=shafts[i*3+k];
    float l=c[0]*.2126f+c[1]*.7152f+c[2]*.0722f;
    float k=smoothstep(P.bloomThr*.8f,P.bloomThr*1.2f,l);
    for(int j=0;j<3;j++)A[i*3+j]=c[j]*k;
  }
  auto blur=[&](std::vector<float>& src,std::vector<float>& tmp,int r){
    // Separable box blur, applied twice (close to a Gaussian).
    for(int pass=0;pass<2;pass++){
      for(int y=0;y<bh;y++){
        float acc[3]={0,0,0};
        for(int x=-r;x<=r;x++){int xx=std::clamp(x,0,bw-1);for(int k=0;k<3;k++)acc[k]+=src[((size_t)y*bw+xx)*3+k];}
        for(int x=0;x<bw;x++){
          for(int k=0;k<3;k++)tmp[((size_t)y*bw+x)*3+k]=acc[k]/(2*r+1);
          int xa=std::clamp(x-r,0,bw-1),xb=std::clamp(x+r+1,0,bw-1);
          for(int k=0;k<3;k++)acc[k]+=src[((size_t)y*bw+xb)*3+k]-src[((size_t)y*bw+xa)*3+k];
        }
      }
      for(int x=0;x<bw;x++){
        float acc[3]={0,0,0};
        for(int y=-r;y<=r;y++){int yy=std::clamp(y,0,bh-1);for(int k=0;k<3;k++)acc[k]+=tmp[((size_t)yy*bw+x)*3+k];}
        for(int y=0;y<bh;y++){
          for(int k=0;k<3;k++)src[((size_t)y*bw+x)*3+k]=acc[k]/(2*r+1);
          int ya=std::clamp(y-r,0,bh-1),yb=std::clamp(y+r+1,0,bh-1);
          for(int k=0;k<3;k++)acc[k]+=tmp[((size_t)yb*bw+x)*3+k]-tmp[((size_t)ya*bw+x)*3+k];
        }
      }
    }
  };
  B=A;
  blur(A,q,std::max(1,bw/160));
  std::vector<float> tmp((size_t)bw*bh*3);
  blur(B,tmp,std::max(2,bw/40));
  // The shafts are marched with a per-pixel jitter: blur it away instead of showing it.
  if(P.shafts>0&&f.sunVis>0)blur(shafts,tmp,std::max(1,bw/120));
  for(size_t i=0;i<A.size();i++)A[i]=(A[i]*.6f+B[i]*.4f)*P.bloom+shafts[i];
  // Auto exposure: centre-weighted log average (on the quarter image incl. bloom), with the
  // weight a little below the centre and the sky counted less, so a low sun behind the scene
  // blows the sky out and keeps the ground readable (like the camera in the reference video).
  if(P.autoExposure){
    double sl=0,sw=0;
    for(int y=0;y<bh;y+=2)for(int x=0;x<bw;x+=2){
      size_t i=((size_t)y*bw+x)*3;
      int fx=std::min(W-1,x*4+2),fy=std::min(H-1,y*4+2);
      const float* c=&f.color[((size_t)fy*W+fx)*3];
      float l=(c[0]+A[i])*.2126f+(c[1]+A[i+1])*.7152f+(c[2]+A[i+2])*.0722f;
      float u=(x+.5f)/bw-.5f,v=(y+.5f)/bh-.62f;
      // the far mountain counts little (like the sky): the street sets the exposure and Fuji
      // keeps its own values (bright snow with gradation, dark rock) instead of being averaged
      float dd=f.depth[(size_t)fy*W+fx];
      float w=std::exp(-(u*u+v*v)*4)*(dd>1.f/3000?1.f:dd>0?.12f:.35f);
      sl+=std::log(std::max(std::min(l,12.f),1e-4f))*w;sw+=w;
    }
    float target=std::clamp((float)(std::log(.18)-sl/sw)+P.bias,std::log(.04f),std::log(4.f));
    if(!f.evValid){f.ev=target;f.evValid=true;}
    else f.ev+=(target-f.ev)*(1-std::exp(-dt*1.6f));
  }
  float gain=std::exp(f.ev);
  // Contrast-adaptive sharpening (after AMD FidelityFX CAS) in a compressed space x/(1+x), so
  // the sun and lamps do not ring: TAA, the half-texel lens resample and the upscale to the
  // canvas all soften the image.
  if(P.sharpen>0){
    const float peak=-1/(8-3*std::min(1.f,P.sharpen));
    f.scratch.resize(f.color.size());
    int nbs=std::min(H,threadCount()*2);
    g_pool.run(nbs,[&](int b){
      for(int y=H*b/nbs;y<H*(b+1)/nbs;y++){
        int ya=std::max(0,y-1),yb=std::min(H-1,y+1);
        for(int x=0;x<W;x++){
          int xa=std::max(0,x-1),xb=std::min(W-1,x+1);
          size_t i=(size_t)y*W+x;
          const float* C=f.color.data();
          const size_t nI[4]={((size_t)ya*W+x)*3,((size_t)yb*W+x)*3,((size_t)y*W+xa)*3,((size_t)y*W+xb)*3};
          for(int ch=0;ch<3;ch++){
            float c=C[i*3+ch];c=c/(1+c);
            float mn=c,mx=c,sum=0;
            for(size_t j:nI){float v=C[j+ch];v=v/(1+v);mn=std::min(mn,v);mx=std::max(mx,v);sum+=v;}
            float amp=mx>0?std::sqrt(std::clamp(std::min(mn,1-mx)/mx,0.f,1.f)):0;
            float w=amp*peak;
            float o=std::clamp((c+w*sum)/(1+4*w),0.f,.9999f);
            f.scratch[i*3+ch]=o/(1-o);
          }
        }
      }
    });
    f.color.swap(f.scratch);
  }
  // Final pass.
  int nb=std::min(H,threadCount()*2);
  float tA=fract(time*13.7f)*571,tB=fract(time*7.3f)*239;
  g_pool.run(nb,[&](int b){
    for(int y=H*b/nb;y<H*(b+1)/nb;y++)for(int x=0;x<W;x++){
      float px=(x+.5f)/W-.5f,py=.5f-(y+.5f)/H;
      px*=aspect;
      float r2=px*px+py*py;
      float k=(1-P.distortion*r2)/(1-P.distortion*.25f);
      float qx=px*k/aspect,qy=py*k;
      float u=qx+.5f,v=qy+.5f;   // v up
      float ca=P.aberration*r2*8;
      auto fetch=[&](float uu,float vv,int ch)->float{
        float fx=uu*W-.5f,fy=(1-vv)*H-.5f;
        int x0=(int)std::floor(fx),y0=(int)std::floor(fy);
        float ax=fx-x0,ay=fy-y0;
        int x1=std::clamp(x0+1,0,W-1),y1=std::clamp(y0+1,0,H-1);
        x0=std::clamp(x0,0,W-1);y0=std::clamp(y0,0,H-1);
        const float* C=f.color.data();
        return (C[((size_t)y0*W+x0)*3+ch]*(1-ax)+C[((size_t)y0*W+x1)*3+ch]*ax)*(1-ay)+
               (C[((size_t)y1*W+x0)*3+ch]*(1-ax)+C[((size_t)y1*W+x1)*3+ch]*ax)*ay;
      };
      auto fetchB=[&](float uu,float vv,int ch)->float{
        float fx=uu*bw-.5f,fy=(1-vv)*bh-.5f;
        int x0=(int)std::floor(fx),y0=(int)std::floor(fy);
        float ax=fx-x0,ay=fy-y0;
        int x1=std::clamp(x0+1,0,bw-1),y1=std::clamp(y0+1,0,bh-1);
        x0=std::clamp(x0,0,bw-1);y0=std::clamp(y0,0,bh-1);
        return (A[((size_t)y0*bw+x0)*3+ch]*(1-ax)+A[((size_t)y0*bw+x1)*3+ch]*ax)*(1-ay)+
               (A[((size_t)y1*bw+x0)*3+ch]*(1-ax)+A[((size_t)y1*bw+x1)*3+ch]*ax)*ay;
      };
      float du=(u-.5f)*ca,dv=(v-.5f)*ca;
      Vec3 c{fetch(u+du,v+dv,0)+fetchB(u,v,0),fetch(u,v,1)+fetchB(u,v,1),fetch(u-du,v-dv,2)+fetchB(u,v,2)};
      c=c*gain;
      c={c.x*P.wbR,c.y*P.wbG,c.z*P.wbB};
      c=c*(1+((1-P.vignette)-1)*smoothstep(.15f,.9f,r2*1.6f));
      c=agx(c);
      {
        // Vivid grade for the salt flat (AgX alone leaves it flat and milky): more saturation,
        // an S-curve for contrast, a touch deeper blacks.
        float l=c.x*.2126f+c.y*.7152f+c.z*.0722f;
        c=Vec3(l+(c.x-l)*P.saturation,l+(c.y-l)*P.saturation,l+(c.z-l)*P.saturation);
        auto sc=[&](float v){v=std::clamp(v,0.f,1.f);float s=v*v*(3-2*v);return v+(s-v)*P.contrast;};
        c=Vec3(sc(c.x),sc(c.y),sc(c.z));
      }
      float n=hashf(x+tA,y+tA)+hashf(x*1.37f+tB,y*1.37f+tB)-1;
      float l=c.x*.2126f+c.y*.7152f+c.z*.0722f;
      float g=n*P.grain*(1-l*.6f);
      uint32_t pxl=0xff000000u;
      float o[3]={c.x+g,c.y+g,c.z+g};
      for(int k2=0;k2<3;k2++)pxl|=(uint32_t)std::clamp((int)(o[k2]*255+.5f),0,255)<<(8*k2);
      f.rgba[(size_t)y*W+x]=pxl;
    }
  });
}

} // namespace kc
