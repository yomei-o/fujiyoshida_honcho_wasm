// Read the KCSN scene, light every vertex once, and cut meshes into clusters.
#include "kc.h"
#include <cstdlib>
#include <algorithm>
#include <cmath>
#include <cstring>
#include <chrono>
#include <cstdio>
#include <map>
#include <tuple>
#include <unordered_map>

namespace kc {

Vec3 normalize(Vec3 v) {
  float l=std::sqrt(dot(v,v));
  return l>0?v*(1/l):Vec3(0,1,0);
}

static inline float srgbToLinear(float c) {
  return c<=.04045f?c/12.92f:std::pow((c+.055f)/1.055f,2.4f);
}

void Texture::buildMips() {
  mw={w};mh={h};
  hasAlpha=false;
  for(uint32_t p:mips[0])if((p>>24)<250){hasAlpha=true;break;}
  // Average in linear light for colour, plain for alpha and data maps.
  float lut[256];
  for(int i=0;i<256;i++)lut[i]=srgb?srgbToLinear(i/255.f):i/255.f;
  while(mw.back()>1||mh.back()>1){
    int pw=mw.back(),ph=mh.back();
    int nw=std::max(1,pw/2),nh=std::max(1,ph/2);
    const std::vector<uint32_t>& src=mips.back();
    std::vector<uint32_t> dst((size_t)nw*nh);
    for(int y=0;y<nh;y++)for(int x=0;x<nw;x++){
      float c[4]={0,0,0,0};
      int n=0;
      for(int dy=0;dy<2;dy++)for(int dx=0;dx<2;dx++){
        int sx=std::min(pw-1,x*2+dx),sy=std::min(ph-1,y*2+dy);
        uint32_t p=src[(size_t)sy*pw+sx];
        for(int k=0;k<3;k++)c[k]+=lut[(p>>(8*k))&255];
        c[3]+=(p>>24)/255.f;n++;
      }
      uint32_t out=0;
      for(int k=0;k<4;k++){
        float v=c[k]/n;
        if(k<3&&srgb)v=v<=.0031308f?v*12.92f:1.055f*std::pow(v,1/2.4f)-.055f;
        int q=(int)std::lround(std::clamp(v,0.f,1.f)*255);
        out|=(uint32_t)q<<(8*k);
      }
      dst[(size_t)y*nw+x]=out;
    }
    mips.push_back(std::move(dst));
    mw.push_back(nw);mh.push_back(nh);
  }
  // Whole-image mean in linear light (alpha-weighted, so leaf cards count their leaves only).
  double acc[3]={0,0,0},wsum=0;
  const std::vector<uint32_t>& m0=mips[0];
  size_t step=std::max<size_t>(1,m0.size()/65536);
  for(size_t i=0;i<m0.size();i+=step){
    uint32_t p=m0[i];float a=(p>>24)/255.f;
    for(int k=0;k<3;k++)acc[k]+=lut[(p>>(8*k))&255]*a;
    wsum+=a;
  }
  if(wsum>0)average={(float)(acc[0]/wsum),(float)(acc[1]/wsum),(float)(acc[2]/wsum)};
  else average={.5f,.5f,.5f};
}

namespace {
struct Reader {
  const uint8_t* p;const uint8_t* end;bool bad=false;
  bool need(size_t n){if((size_t)(end-p)<n){bad=true;return false;}return true;}
  uint32_t u32(){if(!need(4))return 0;uint32_t v;memcpy(&v,p,4);p+=4;return v;}
  int32_t i32(){return (int32_t)u32();}
  float f32(){if(!need(4))return 0;float v;memcpy(&v,p,4);p+=4;return v;}
  std::string str(){uint32_t n=u32();if(!need(n))return "";std::string s((const char*)p,n);p+=n;p+=(4-n%4)%4;return s;}
  template<class T> void arr(std::vector<T>& v,size_t n){if(!need(n*sizeof(T)))return;v.resize(n);memcpy(v.data(),p,n*sizeof(T));p+=n*sizeof(T);}
};

std::string jsonString(const std::string& js,const char* key) {
  std::string k=std::string("\"")+key+"\":\"";
  size_t a=js.find(k);
  if(a==std::string::npos)return "";
  a+=k.size();
  size_t b=js.find('"',a);
  return js.substr(a,b-a);
}
}

bool parseScene(const uint8_t* data,size_t size,Scene& s) {
  Reader r{data,data+size};
  if(size<8||memcmp(data,"KCSN",4)){s.error="not a KCSN scene";return false;}
  r.p+=4;
  uint32_t ver=r.u32(),nMovers=r.u32(),nTex=r.u32(),nMat=r.u32(),nMesh=r.u32();
  if(ver!=1){s.error="KCSN version";return false;}
  beginScene(s,(int)nMovers);
  for(uint32_t i=0;i<nTex&&!r.bad;i++){
    uint32_t w=r.u32(),h=r.u32(),f=r.u32();
    std::string name=r.str();
    std::vector<uint32_t> px;
    r.arr(px,(size_t)w*h);
    if(!r.bad)addTexture(s,w,h,f,name,px.data());
  }
  for(uint32_t i=0;i<nMat&&!r.bad;i++){
    float f[10];int maps[3];
    for(int k=0;k<6;k++)f[k]=r.f32();
    for(int k=0;k<3;k++)maps[k]=r.i32();
    for(int k=6;k<10;k++)f[k]=r.f32();
    uint32_t flags=r.u32();
    std::string info=r.str();
    addMaterial(s,f,maps,flags,info);
  }
  for(uint32_t i=0;i<nMesh&&!r.bad;i++){
    int mat=r.i32(),mover=r.i32();
    uint32_t nv=r.u32(),ni=r.u32(),flags=r.u32();
    std::vector<float> pos,nrm,uv,col,gain;
    std::vector<uint32_t> idx;
    r.arr(pos,(size_t)nv*3);r.arr(nrm,(size_t)nv*3);
    if(flags&MESH_UV)r.arr(uv,(size_t)nv*2);
    if(flags&MESH_COL)r.arr(col,(size_t)nv*3);
    if(flags&MESH_GAIN)r.arr(gain,nv);
    r.arr(idx,ni);
    if(r.bad)break;
    addMesh(s,mat,mover,flags,nv,ni,pos.data(),nrm.data(),uv.empty()?nullptr:uv.data(),col.empty()?nullptr:col.data(),
            gain.empty()?nullptr:gain.data(),idx.data());
  }
  if(r.bad){s.error="truncated scene";return false;}
  return true;
}

void setupLight(Light& l) {
  // scene/world.js: SUN_DIR, SUN_COLOR * SUN_INTENSITY; scene atmosphere as in atmosphere.js.
  l.sunDir=normalize({.24f,.105f,-.95f});
  l.sunRadiance=Vec3(1.f,.74f,.5f)*7.5f;
}

void beginScene(Scene& s,int nMovers) {
  // Keep the light data loaded before the scene (sky, probes).
  Sky sky=std::move(s.sky);Probes pr=std::move(s.probes);Light li=s.light;
  bool keep=s.keepRaw;float lod=s.lodSplit;
  s=Scene();
  s.sky=std::move(sky);s.probes=std::move(pr);s.light=li;s.keepRaw=keep;s.lodSplit=lod;
  if(s.light.sunRadiance.x==0)setupLight(s.light);
  if(s.sky.hasSun){s.light.sunDir=s.sky.sunDir;s.light.sunRadiance=s.sky.sunRadiance;}
  if(s.light.sunDir.y>.3f){   // midday: the shade is lit by a blue sky already, no extra grade
    s.light.day=true;s.light.giStrength=.8f;s.light.distantGI=.3f;s.light.giDesat=.7f;s.light.giTint={.98f,.98f,1.f};   // deep shade under the arcades (photo)
    s.light.glowHi=0;   // no dusk glow band: the whole mountain in sun
    s.light.distantSunDir=normalize(Vec3(-.85f,.45f,-.3f));   // its east faces lit, the west faces in blue shade (photo)
    s.light.distantTint={.35f,.33f,.38f};s.light.distantDesat=.75f;s.light.distantSun=1.17f;   // lit faces bright, lee faces blue (photo)   // Fuji a little darker than the sky behind it (photo)
    s.light.hazeTint={.86f,.86f,.96f};s.light.hazeDensity=.0000015f;   // winter air: Fuji's lower slopes blue-grey (photo)
  }
  if(const char* e=getenv("KC_GIS2"))s.light.giStrength=(float)atof(e);   // tuning (native)
  s.movers.assign(std::max(0,nMovers),Mover());
}

int addTexture(Scene& s,int w,int h,uint32_t f,const std::string& name,const uint32_t* rgba) {
  Texture t;
  t.w=w;t.h=h;
  t.repeatS=f&1;t.repeatT=f&2;t.srgb=(f&4)!=0;t.flipY=(f&8)!=0;
  t.name=name;
  t.mips.emplace_back(rgba,rgba+(size_t)w*h);
  t.buildMips();
  s.textures.push_back(std::move(t));
  return (int)s.textures.size()-1;
}

int addMaterial(Scene& s,const float f[10],const int maps[3],uint32_t flags,const std::string& info) {
  Material m;
  m.color={f[0],f[1],f[2]};
  m.emissive={f[3],f[4],f[5]};
  m.map=maps[0];m.emap=maps[1];m.amap=maps[2];
  m.rough=f[6];m.metal=f[7];m.opacity=f[8];m.alphaTest=f[9];
  m.flags=flags;
  m.info=info;
  m.name=jsonString(info,"name");
  if(m.name=="fuji")m.lodBias=-1.f;   // crisp snow edges and gullies at 16 km; the TAA settles the shimmer
  if(s.light.day){
    // by day the lamps, lanterns and lit windows are off; shop interiors and drinks machines
    // still glow a little behind their glass; signals stay on
    const std::string& n=m.name;
    float k=n=="lampGlow"||n=="globeLantern"||n=="chochin"||n=="facade"||n=="sideWall"||n=="banner"||n=="andon"||n=="showaLit"||n=="barberPole"?0.f
      :n=="shopfront"?.12f:n=="vendingFace"||n=="litSign"?.4f:1.f;
    m.emissive=m.emissive*k;
    if(n=="lightPool")m.color=Vec3(0,0,0);
  }
  {
    // "weather":{"rust":0.25,...}
    size_t w=info.find("\"weather\":{");
    if(w!=std::string::npos){
      size_t e=info.find('}',w);
      std::string ws=info.substr(w,e-w);
      auto num=[&](const char* key)->float{
        std::string k=std::string("\"")+key+"\":";
        size_t a=ws.find(k);
        return a==std::string::npos?0.f:(float)atof(ws.c_str()+a+k.size());
      };
      m.rust=num("rust");m.salt=num("salt");m.grime=num("grime");m.moss=num("moss");m.streaks=num("streaks");m.wear=num("wear");
    }
  }
  s.materials.push_back(m);
  return (int)s.materials.size()-1;
}

// ---- GI probes (tools/gibake.cpp writes them)
// File: 'KCGI' u32 cx cy cz, f32 ox oy oz pitch, then n=cx*cy*cz*6 RGBE quads ([z][y][x][face]),
// then n bytes of ray validity (0..255).
bool loadProbes(const uint8_t* data,size_t size,Probes& p) {
  if(size<32||memcmp(data,"KCGI",4))return false;
  uint32_t c[3];float o[4];
  memcpy(c,data+4,12);memcpy(o,data+16,16);
  size_t n=(size_t)c[0]*c[1]*c[2]*6;
  if(size!=32+n*5)return false;
  p.cx=c[0];p.cy=c[1];p.cz=c[2];p.origin={o[0],o[1],o[2]};p.pitch=o[3];
  p.rgbw.resize(n*4);
  const uint8_t* q=data+32;const uint8_t* w=data+32+n*4;
  for(size_t i=0;i<n;i++){
    float sc=q[i*4+3]?std::ldexp(1.f,(int)q[i*4+3]-128-8):0;
    for(int k=0;k<3;k++)p.rgbw[i*4+k]=(q[i*4+k]+.5f)*sc*(q[i*4+3]?1.f:0.f);
    p.rgbw[i*4+3]=w[i]/255.f;
  }
  p.ok=true;
  return true;
}

bool Probes::sample(Vec3 p,Vec3 n,Vec3& out) const {
  if(!ok)return false;
  Vec3 q=(p+n*(.35f*pitch)-origin)*(1/pitch);
  // The grid follows the street's grade (tools/gibake.cpp: slice z is GRADE*z lower), so a
  // probe row keeps its height above the road all along.
  q.y+=PROBE_GRADE*q.z;
  if(q.x<0||q.y<0||q.x>cx-1||q.y>cy-1)return false;
  if(q.z<0||q.z>cz-1){
    // Beyond the volume (the street on toward Fuji, and behind the start): the same street
    // canyon, so take the mean of a few slices near that end at the same height and offset.
    // Without this, everything past ~120 m took the open sky's light and read too bright.
    Vec3 acc;float k=0;
    for(int i=0;i<6;i++){
      Vec3 qq=q;qq.z=q.z<0?1.5f+i*2.3f:cz-2.5f-i*2.3f;
      Vec3 r;if(sampleGrid(qq,n,r)){acc=acc+r;k+=1;}
    }
    if(k<1)return false;
    out=acc*(1/k);
    return true;
  }
  return sampleGrid(q,n,out);
}

bool Probes::sampleGrid(Vec3 q,Vec3 n,Vec3& out) const {
  int x0=std::min((int)q.x,cx-2),y0=std::min((int)q.y,cy-2),z0=std::min((int)q.z,cz-2);
  float fx=q.x-x0,fy=q.y-y0,fz=q.z-z0;
  int faces[3]={n.x>=0?0:1,n.y>=0?2:3,n.z>=0?4:5};
  float w3[3]={n.x*n.x,n.y*n.y,n.z*n.z};
  Vec3 rad;float have=0;
  for(int a=0;a<3;a++){
    if(w3[a]<=0)continue;
    float acc[3]={0,0,0},ws=0;
    for(int c=0;c<8;c++){
      int dx=c&1,dy=(c>>1)&1,dz=(c>>2)&1;
      float wt=(dx?fx:1-fx)*(dy?fy:1-fy)*(dz?fz:1-fz);
      size_t t=((((size_t)(z0+dz)*cy+(y0+dy))*cx+(x0+dx))*6+faces[a])*4;
      // Validity-weighted: probes buried in walls or under the ground do not darken.
      float v=rgbw[t+3]*wt;
      if(v<=0)continue;
      for(int k=0;k<3;k++)acc[k]+=v*rgbw[t+k];
      ws+=v;
    }
    if(ws<1e-3f)continue;
    rad=rad+Vec3(acc[0],acc[1],acc[2])*(w3[a]/ws);
    have+=w3[a];
  }
  if(have<.5f)return false;
  out=rad*(1/have);
  return true;
}

// ---- sky (bake/sky.mjs): world-space equirectangular, row 0 = zenith.
bool loadSky(const uint8_t* data,size_t size,Sky& sky) {
  if(size<12||memcmp(data,"KCSK",4))return false;
  uint32_t w,h;memcpy(&w,data+4,4);memcpy(&h,data+8,4);
  size_t px=12+(size_t)w*h*4;
  if(size!=px&&size!=px+28)return false;
  sky.hasSun=size==px+28&&!memcmp(data+px,"SUN0",4);
  if(sky.hasSun){float f[6];memcpy(f,data+px+4,24);sky.sunDir=normalize({f[0],f[1],f[2]});sky.sunRadiance={f[3],f[4],f[5]};}
  sky.w=w;sky.h=h;sky.rgb.resize((size_t)w*h*3);
  for(size_t i=0;i<(size_t)w*h;i++){
    const uint8_t* q=data+12+i*4;
    float sc=q[3]?std::ldexp(1.f,(int)q[3]-128-8):0;
    for(int k=0;k<3;k++)sky.rgb[i*3+k]=(q[k]+.5f)*sc;
  }
  sky.buildCube();
  return true;
}

Vec3 Sky::at(Vec3 ray) const {
  if(!w)return {.5f,.5f,.5f};
  float l=std::sqrt(dot(ray,ray));
  float elev=std::asin(std::clamp(ray.y/l,-1.f,1.f));
  float u=std::atan2(ray.z,ray.x)*.15915494f+.5f;
  float v=.5f-elev*.31830989f;
  float fx=u*w-.5f,fy=v*h-.5f;
  int x0=(int)std::floor(fx),y0=(int)std::floor(fy);
  float ax=fx-x0,ay=fy-y0;
  Vec3 c;
  for(int k=0;k<4;k++){
    int dx=k&1,dy=k>>1;
    int x=((x0+dx)%w+w)%w,y=std::clamp(y0+dy,0,h-1);
    float wt=(dx?ax:1-ax)*(dy?ay:1-ay);
    const float* p=&rgb[((size_t)y*w+x)*3];
    c=c+Vec3(p[0],p[1],p[2])*wt;
  }
  return c;
}

void Sky::buildCube() {
  const Vec3 axes[6]={{1,0,0},{-1,0,0},{0,1,0},{0,-1,0},{0,0,1},{0,0,-1}};
  double acc[6][3]={},wsum[6]={};
  for(int y=0;y<h;y+=2){
    float e=(.5f-(y+.5f)/h)*3.14159265f;
    float dA=std::cos(e);
    for(int x=0;x<w;x+=2){
      float a=((x+.5f)/w-.5f)*6.2831853f;
      Vec3 d{std::cos(e)*std::cos(a),std::sin(e),std::cos(e)*std::sin(a)};
      const float* p=&rgb[((size_t)y*w+x)*3];
      for(int f=0;f<6;f++){
        float c=dot(d,axes[f]);
        if(c<=0)continue;
        float wt=c*dA;
        // Same clamp as the GI bake's escaped rays.
        for(int k=0;k<3;k++)acc[f][k]+=std::min(p[k],5.f)*wt;
        wsum[f]+=wt;
      }
    }
  }
  for(int f=0;f<6;f++)cube[f]={(float)(acc[f][0]/wsum[f]),(float)(acc[f][1]/wsum[f]),(float)(acc[f][2]/wsum[f])};
}

Vec3 Sky::ambient(Vec3 n) const {
  Vec3 a=cube[n.x>=0?0:1],b=cube[n.y>=0?2:3],c=cube[n.z>=0?4:5];
  return a*(n.x*n.x)+b*(n.y*n.y)+c*(n.z*n.z);
}

// ---- per-vertex lighting and clustering

static uint16_t fix(float v){return (uint16_t)std::clamp((int)std::lround(v*2048),0,65535);}

namespace {
struct TV { Vec3 p,n; float u,v; Vec3 c; float g; };
TV mid(const TV& a,const TV& b){
  TV m;
  m.p=(a.p+b.p)*.5f;m.n=normalize(a.n+b.n);m.u=(a.u+b.u)*.5f;m.v=(a.v+b.v)*.5f;
  m.c=(a.c+b.c)*.5f;m.g=(a.g+b.g)*.5f;
  return m;
}
// Split every edge longer than L at its midpoint, the same way on both sides of an edge (the
// rule only looks at the edge itself), so neighbouring triangles never open cracks.
void tessellate(std::vector<TV>& tris,float L){
  float L2=L*L;
  for(int pass=0;pass<10;pass++){
    std::vector<TV> out;
    bool any=false;
    out.reserve(tris.size());
    for(size_t t=0;t+2<tris.size();t+=3){
      const TV* v[3]={&tris[t],&tris[t+1],&tris[t+2]};
      bool m[3];int nm=0;
      for(int k=0;k<3;k++){Vec3 d=v[(k+1)%3]->p-v[k]->p;m[k]=dot(d,d)>L2;nm+=m[k];}
      if(!nm){out.push_back(*v[0]);out.push_back(*v[1]);out.push_back(*v[2]);continue;}
      any=true;
      auto tri=[&](const TV& a,const TV& b,const TV& c){out.push_back(a);out.push_back(b);out.push_back(c);};
      if(nm==3){
        TV m01=mid(*v[0],*v[1]),m12=mid(*v[1],*v[2]),m20=mid(*v[2],*v[0]);
        tri(*v[0],m01,m20);tri(m01,*v[1],m12);tri(m20,m12,*v[2]);tri(m01,m12,m20);
      }else if(nm==1){
        int k=m[0]?0:m[1]?1:2;
        const TV &a=*v[k],&b=*v[(k+1)%3],&c=*v[(k+2)%3];
        TV M=mid(a,b);
        tri(a,M,c);tri(M,b,c);
      }else{
        int k=!m[0]?0:!m[1]?1:2;   // the unmarked edge a-b
        const TV &a=*v[k],&b=*v[(k+1)%3],&c=*v[(k+2)%3];
        TV mbc=mid(b,c),mca=mid(c,a);
        tri(a,b,mbc);tri(a,mbc,mca);tri(mca,mbc,c);
      }
    }
    tris.swap(out);
    if(!any)break;
  }
}
}

void addMesh(Scene& s,int material,int mover,uint32_t flags,size_t nv,size_t ni,const float* pos,const float* nrm,
             const float* uv,const float* col,const float* gain,const uint32_t* idx) {
  if(material<0||material>=(int)s.materials.size())return;
  if(mover>=(int)s.movers.size())mover=-1;
  const Material& mat=s.materials[material];
  const Light& L=s.light;
  bool distant=(flags&MESH_DISTANT)!=0;
  bool sea=(mat.flags&M_SEA)!=0;

  if(s.keepRaw){
    // GI bake: static, opaque, non-flagged triangles only (gi.js collect()).
    if(mover>=0||(flags&(MESH_NOGI|MESH_DISTANT))||mat.blend()||(mat.flags&(M_MARKING|M_SEA)))return;
    Vec3 albedo=mat.color;
    if(mat.map>=0)albedo=albedo*s.textures[mat.map].average;
    albedo=albedo*(1-.5f*mat.metal);
    Vec3 em=mat.emissive*mat.emScale;
    bool emitter=std::max({em.x,em.y,em.z})>0;
    for(size_t t=0;t+2<ni;t+=3){
      uint32_t a=idx[t],b=idx[t+1],c=idx[t+2];
      if(a>=nv||b>=nv||c>=nv)continue;
      RawTri r;
      r.a={pos[a*3],pos[a*3+1],pos[a*3+2]};r.b={pos[b*3],pos[b*3+1],pos[b*3+2]};r.c={pos[c*3],pos[c*3+1],pos[c*3+2]};
      Vec3 cr=cross(r.b-r.a,r.c-r.a);
      if(dot(cr,cr)<1e-8f)continue;
      Vec3 al=albedo;
      if(col)al=al*Vec3((col[a*3]+col[b*3]+col[c*3])/3,(col[a*3+1]+col[b*3+1]+col[c*3+1])/3,(col[a*3+2]+col[b*3+2]+col[c*3+2])/3);
      r.albedo=al;r.emit=emitter?em:Vec3();r.dbl=(mat.flags&M_DOUBLE)!=0;
      s.raw.push_back(r);
    }
    return;
  }

  // Expand to a triangle list (and split long edges on static, near geometry).
  std::vector<TV> tris;
  tris.reserve(ni);
  for(size_t t=0;t+2<ni;t+=3){
    uint32_t id[3]={idx[t],idx[t+1],idx[t+2]};
    if(id[0]>=nv||id[1]>=nv||id[2]>=nv)continue;
    for(uint32_t i:id){
      TV v;
      v.p={pos[i*3],pos[i*3+1],pos[i*3+2]};
      v.n=normalize({nrm[i*3],nrm[i*3+1],nrm[i*3+2]});
      v.u=uv?uv[i*2]:0;v.v=uv?uv[i*2+1]:0;
      v.c=col?Vec3(col[i*3],col[i*3+1],col[i*3+2]):Vec3(1,1,1);
      v.g=gain?gain[i]:1;
      tris.push_back(v);
    }
  }
  // Lighting is per vertex: split the big tiled surfaces (road, walls, ground) so the GI and
  // the sun term have vertices to vary on. Thin parts (cables, poles, rails) stay as they are.
  bool tiled=mat.map>=0&&s.textures[mat.map].repeatS&&s.textures[mat.map].repeatT;
  if(mover<0&&!distant&&!sea&&!(mat.flags&M_FOLIAGE)&&tiled&&s.lodSplit>0)tessellate(tris,s.lodSplit);

  bool dbl=(mat.flags&M_DOUBLE)!=0;
  bool basic=(mat.flags&M_BASIC)!=0;
  size_t n=tris.size();
  std::vector<Vtx> lit(n);
  for(size_t i=0;i<n;i++){
    const TV& t=tris[i];
    Vtx& v=lit[i];
    Vec3 p=t.p,nn=t.n;
    if(mat.flags&M_BACK)nn=nn*-1;
    v.x=p.x;v.y=p.y;v.z=p.z;v.u=t.u;v.v=t.v;
    Vec3 albedo=mat.color*t.c;
    Vec3 amb,dir;
    if(sea){}
    else if(basic){amb=albedo;}
    else{
      Vec3 diffuse=albedo*(1-mat.metal);
      Vec3 f0=mixv({.04f,.04f,.04f},albedo,mat.metal);
      auto irr=[&](Vec3 nr){
        Vec3 r;
        if(distant||!s.probes.sample(p,nr,r))r=s.sky.ambient(nr);
        return r;
      };
      Vec3 rad=irr(nn);
      if(dbl)rad=(rad+irr(nn*-1))*.5f;   // leaves and cloth: light from both faces
      if(L.giDesat>0&&!distant){float y=.2126f*rad.x+.7152f*rad.y+.0722f*rad.z;rad=mixv(rad,{y,y,y},L.giDesat);}
      rad=rad*(distant?L.distantGI:L.giStrength);if(!distant)rad={rad.x*L.giTint.x,rad.y*L.giTint.y,rad.z*L.giTint.z};
      else{
        if(L.distantDesat>0){float y=.2126f*rad.x+.7152f*rad.y+.0722f*rad.z;rad=mixv(rad,{y,y,y},L.distantDesat);}
        rad={rad.x*L.distantTint.x,rad.y*L.distantTint.y,rad.z*L.distantTint.z};
      }   // far slopes in shade (Light::distantTint)
      float gloss=1-mat.rough*.75f;
      amb=diffuse*rad+f0*rad*gloss;
      Vec3 sdir=distant&&(L.distantSunDir.x!=0||L.distantSunDir.y!=0)?L.distantSunDir:L.sunDir;
      float ndl=dot(nn,sdir);
      if(dbl)ndl=std::fabs(ndl)*(ndl>0?1:.55f);
      ndl=std::max(0.f,ndl);
      float glow=distant&&L.glowHi>L.glowLo?smoothstep(L.glowLo,L.glowHi,p.y):1.f;
      dir=L.sunRadiance*diffuse*(ndl/3.14159265f)*(distant?L.distantSun*glow:1.f);
    }
    v.amb[0]=fix(amb.x);v.amb[1]=fix(amb.y);v.amb[2]=fix(amb.z);
    v.dir[0]=fix(dir.x);v.dir[1]=fix(dir.y);v.dir[2]=fix(dir.z);
    v.em=fix(t.g);
    Vec3 sn=nn;
    if(dbl&&dot(sn,L.sunDir)<0)sn=sn*-1;
    v.nrm=octEncode(sn);
  }
  // Cut into clusters by triangle centroid (8 m cells; far geometry in coarser cells).
  float CELL=distant||sea?4000.f:8.f;
  std::map<std::pair<int,int>,int> cells;
  size_t first=s.clusters.size();
  for(size_t t=0;t+2<n;t+=3){
    const Vtx &a=lit[t],&b=lit[t+1],&c=lit[t+2];
    float cx=(a.x+b.x+c.x)/3,cz=(a.z+b.z+c.z)/3;
    std::pair<int,int> key{(int)std::floor(cx/CELL),(int)std::floor(cz/CELL)};
    auto it=cells.find(key);
    int ci;
    if(it==cells.end()){
      ci=(int)s.clusters.size();
      cells[key]=ci;
      Cluster cl;cl.material=material;cl.mover=mover;
      cl.bmin={1e9f,1e9f,1e9f};cl.bmax={-1e9f,-1e9f,-1e9f};
      s.clusters.push_back(std::move(cl));
    }else ci=it->second;
    Cluster& cl=s.clusters[ci];
    for(const Vtx* q:{&a,&b,&c}){
      // Triangle lists: weld exact duplicates within the cluster later is not worth it;
      // vertices are transformed once per frame per cluster anyway.
      cl.idx.push_back((uint32_t)cl.v.size());
      cl.v.push_back(*q);
      cl.bmin={std::min(cl.bmin.x,q->x),std::min(cl.bmin.y,q->y),std::min(cl.bmin.z,q->z)};
      cl.bmax={std::max(cl.bmax.x,q->x),std::max(cl.bmax.y,q->y),std::max(cl.bmax.z,q->z)};
    }
  }
  for(size_t c=first;c<s.clusters.size();c++){
    Cluster& cl=s.clusters[c];
    // Weld identical vertices (same position, uv and lighting) to cut transform work.
    std::unordered_map<std::string,uint32_t> seen;
    std::vector<Vtx> v2;v2.reserve(cl.v.size()/2);
    std::vector<uint32_t> remap(cl.v.size());
    for(size_t i=0;i<cl.v.size();i++){
      std::string k((const char*)&cl.v[i],sizeof(Vtx));
      auto f=seen.find(k);
      if(f==seen.end()){remap[i]=(uint32_t)v2.size();seen.emplace(std::move(k),(uint32_t)v2.size());v2.push_back(cl.v[i]);}
      else remap[i]=f->second;
    }
    for(auto& id:cl.idx)id=remap[id];
    cl.v.swap(v2);
    cl.v.shrink_to_fit();cl.idx.shrink_to_fit();
    s.triangles+=cl.idx.size()/3;
    s.vertices+=cl.v.size();
  }
}

void finishScene(Scene& s) {
  s.order.clear();
  for(size_t i=0;i<s.clusters.size();i++)s.order.push_back((int)i);
  std::stable_sort(s.order.begin(),s.order.end(),[&](int a,int b){
    return s.materials[s.clusters[a].material].blend()<s.materials[s.clusters[b].material].blend();
  });
  auto t0=std::chrono::steady_clock::now();
  buildShadow(s);
  fprintf(stderr,"shadow %.0f ms\n",std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now()-t0).count());
}

void dayPost(Post& p){p.shafts=.1f;p.bloom=.05f;p.bloomThr=5;p.bias=-.1f;p.wbR=1.f;p.wbG=1.f;p.wbB=1.f;p.saturation=1.12f;}

} // namespace kc

