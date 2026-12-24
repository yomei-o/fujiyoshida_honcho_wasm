// kamakura_crossing_wasm — software renderer for the 鎌倉高校前1号踏切 scene.
// The scene itself is built by the three.js modules (scene/) and arrives as one KCSN
// buffer (bake/export.js). Nothing here needs a GPU.
//
// The rasterizer core (scanline spans, 1/w depth, soft shadow-map PCF, TAA, thread pool) comes
// from yomei-o/tokyo_platform_wasm. Added here: moving parts, animated lamps, the sea shader,
// the salt-mist atmosphere, the GI probe volume baked offline (tools/gibake.cpp), and the
// body-cam post chain (auto exposure, bloom, sun shafts, AgX, barrel distortion, grain).
#pragma once
#include <cmath>
#include <cstdint>
#include <string>
#include <vector>

namespace kc {

struct Vec3 {
  float x=0,y=0,z=0;
  Vec3() {}
  Vec3(float a,float b,float c):x(a),y(b),z(c) {}
  Vec3 operator+(Vec3 o) const { return {x+o.x,y+o.y,z+o.z}; }
  Vec3 operator-(Vec3 o) const { return {x-o.x,y-o.y,z-o.z}; }
  Vec3 operator*(float s) const { return {x*s,y*s,z*s}; }
  Vec3 operator*(Vec3 o) const { return {x*o.x,y*o.y,z*o.z}; }
};
inline float dot(Vec3 a,Vec3 b) { return a.x*b.x+a.y*b.y+a.z*b.z; }
inline Vec3 cross(Vec3 a,Vec3 b) { return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x}; }
inline float length(Vec3 v) { return std::sqrt(dot(v,v)); }
Vec3 normalize(Vec3 v);
inline Vec3 mixv(Vec3 a,Vec3 b,float t){return a+(b-a)*t;}
inline float smoothstep(float a,float b,float x){float t=(x-a)/(b-a);t=t<0?0:t>1?1:t;return t*t*(3-2*t);}

inline uint16_t octEncode(Vec3 n) {
  float s=std::fabs(n.x)+std::fabs(n.y)+std::fabs(n.z);
  float x=n.x/s,y=n.y/s;
  if(n.z<0){float ox=x;x=(1-std::fabs(y))*(ox>=0?1:-1);y=(1-std::fabs(ox))*(y>=0?1:-1);}
  int qx=(int)std::lround((x*.5f+.5f)*255),qy=(int)std::lround((y*.5f+.5f)*255);
  return (uint16_t)(qx|(qy<<8));
}
inline Vec3 octDecode(uint16_t e) {
  float x=(e&255)/255.f*2-1,y=(e>>8)/255.f*2-1;
  float z=1-std::fabs(x)-std::fabs(y);
  if(z<0){float ox=x;x=(1-std::fabs(y))*(ox>=0?1:-1);y=(1-std::fabs(ox))*(y>=0?1:-1);}
  float l=std::sqrt(x*x+y*y+z*z);
  return {x/l,y/l,z/l};
}

// Texture: RGBA8, row 0 = top of the image, with a full mip chain.
struct Texture {
  int w=0,h=0;
  bool repeatS=false,repeatT=false,srgb=true,flipY=true;
  std::string name;
  std::vector<std::vector<uint32_t>> mips;  // mips[0] is w*h
  std::vector<int> mw,mh;
  bool hasAlpha=false;
  Vec3 average;   // linear colour of the whole image (GI bake albedo)
  void buildMips();
};

enum MatFlags : uint32_t {
  M_TRANSPARENT=1, M_DOUBLE=2, M_BACK=4, M_VCOLOR=8, M_BASIC=16, M_NODEPTHWRITE=32, M_ADDITIVE=64,
  M_SEA=128, M_ANIM=256, M_MARKING=512, M_FOLIAGE=1024, M_WIRE=2048
};
enum MeshFlags : uint32_t { MESH_UV=1, MESH_COL=2, MESH_GAIN=4, MESH_NOGI=8, MESH_DISTANT=16 };

struct Material {
  Vec3 color{1,1,1},emissive{0,0,0};
  int map=-1,emap=-1,amap=-1;
  float rough=1,metal=0,opacity=1,alphaTest=0;
  uint32_t flags=0;
  std::string info,name;
  float lodBias=0;   // texture detail level offset (Fuji: sharper than the footprint would give)
  float emScale=1;     // M_ANIM: emissive intensity, set every frame by the page
  // Weathering (scene/materials.js userData.weather), 0..1 each; applied per pixel in world space.
  float rust=0,salt=0,grime=0,moss=0,streaks=0,wear=0;
  bool weathered() const { return rust+salt+grime+moss+streaks+wear>0; }
  bool cutout() const { return alphaTest>0; }
  bool blend() const { return (flags&M_TRANSPARENT)!=0; }
};

// Run-time vertex: everything static about lighting is folded in at load.
struct Vtx {
  float x,y,z;
  float u,v;
  uint16_t amb[3];   // indirect light * albedo, fixed point 1/2048
  uint16_t dir[3];   // sun irradiance * albedo / pi (before shadow), 1/2048
  uint16_t em;       // emissive gain, 1/2048
  uint16_t nrm;      // octahedral normal, 8+8 bits (shadow normal offset)
};
static_assert(sizeof(Vtx)==36,"Vtx layout");

struct Cluster {
  int material=0;
  int mover=-1;       // index into Scene::movers, -1 = static
  Vec3 bmin,bmax;     // rest pose
  std::vector<Vtx> v;
  std::vector<uint32_t> idx;
};

// Current pose of a moving part relative to its rest pose (row-major 3x4).
struct Mover {
  float m[12]={1,0,0,0, 0,1,0,0, 0,0,1,0};
  bool visible=true;
  Vec3 apply(float x,float y,float z) const {
    return {m[0]*x+m[1]*y+m[2]*z+m[3],m[4]*x+m[5]*y+m[6]*z+m[7],m[8]*x+m[9]*y+m[10]*z+m[11]};
  }
  bool identity() const {
    static const float I[12]={1,0,0,0, 0,1,0,0, 0,0,1,0};
    for(int i=0;i<12;i++)if(m[i]!=I[i])return false;
    return true;
  }
};

struct Sky {
  int w=0,h=0;
  std::vector<float> rgb;
  Vec3 at(Vec3 ray) const;     // world direction (need not be normalised)
  Vec3 cube[6];                // cosine-weighted mean radiance around +X -X +Y -Y +Z -Z
  void buildCube();
  Vec3 ambient(Vec3 n) const;  // ambient-cube lookup of `cube`
  bool hasSun=false;           // sky.bin carries the sun it was made for ('SUN0' trailer)
  Vec3 sunDir,sunRadiance;
};

// GI: mean incoming radiance per axis lobe on a regular grid (tools/gibake.cpp).
struct Probes {
  int cx=0,cy=0,cz=0;
  Vec3 origin;
  float pitch=1;
  std::vector<float> rgbw;     // [z][y][x][face] * 4 (w = fraction of valid rays)
  bool ok=false;
  // Returns false outside the volume / where no probe saw anything (use the sky cube).
  bool sample(Vec3 p,Vec3 n,Vec3& out) const;
  bool sampleGrid(Vec3 q,Vec3 n,Vec3& out) const;   // q in grid units, inside
};
// The probe grid is sheared with the street (scene/world.js GRADE): grid slice k sits
// PROBE_GRADE*k*pitch higher than the unsheared box (slices go +z, the street falls toward +z).
constexpr float PROBE_GRADE=.04f;

struct Shadow {
  int w=0,h=0;
  float m[12];            // world -> light (x,y in [0,w)x[0,h), z depth)
  std::vector<float> depth;          // static scene
  std::vector<float> dyn;            // moving parts, redrawn every frame (1e9 = none)
  int dx0=0,dy0=0,dx1=0,dy1=0;       // rectangle of `dyn` written last frame
};

struct Light {
  Vec3 sunDir,sunRadiance;     // SUN_DIR, SUN_COLOR * SUN_INTENSITY
  float giStrength=.8f;   // the probes (street level since the grid follows the grade; was .36 against the open sky)
  float distantGI=.36f;   // the sky light on the far mountain (kept apart from giStrength)
  Vec3 giTint{.92f,.95f,1.06f};   // shade under a dusk sky: a little cool, the road warm-grey not blue
  float hazeDensity=.000008f,mistDensity=.000002f,mistHeight=40,seaLevel=0;
  Vec3 distantTint{.62f,.72f,1.3f};
  Vec3 hazeTint{.72f,.8f,1.12f};   // dusk: the air in front of Fuji's shaded foot reads blue-violet, not the peach of the horizon   // far slopes in shade: grey-blue at dusk (photo)
  float distantDesat=0;   // 0..1: the far mountain's shade light toward grey (midday: muted blue-grey shadow sides)
  float giDesat=0;   // 0..1: pull the shade light toward grey (midday: the bounce off sunlit ground the probes miss)
  float distantSun=3.4f;
  Vec3 distantSunDir{0,0,0};   // if set: the light on the far mountain (midday: the photo's low morning sun from the south-east)
  float glowLo=1300,glowHi=2300;   // dusk: the low sun leaves Fuji's foot in the shadow of the hills and the earth, only the upper cone glows (m above the street)   // low sun on the far snow (photo)
  bool day=false;   // a sky with a high sun (sky_day.bin): lamps off, neutral shade
};

// Triangles for the GI bake (Scene::keepRaw).
struct RawTri { Vec3 a,b,c; Vec3 albedo,emit; bool dbl=false; };

struct Scene {
  std::vector<Texture> textures;
  std::vector<Material> materials;
  std::vector<Cluster> clusters;
  std::vector<int> order;          // cluster draw list: opaque first
  std::vector<Mover> movers;
  Light light;
  Probes probes;
  Sky sky;
  Shadow shadow;
  std::string error;
  size_t triangles=0,vertices=0;
  bool keepRaw=false;              // collect RawTri (bake) instead of building clusters
  std::vector<RawTri> raw;
  float lodSplit=1.25f;            // static triangles are split until no edge is longer (m)
};

void beginScene(Scene& s,int nMovers);
int addTexture(Scene& s,int w,int h,uint32_t flags,const std::string& name,const uint32_t* rgba);
int addMaterial(Scene& s,const float f[10],const int maps[3],uint32_t flags,const std::string& info);
void addMesh(Scene& s,int material,int mover,uint32_t flags,size_t nv,size_t ni,const float* pos,const float* nrm,
             const float* uv,const float* col,const float* gain,const uint32_t* idx);
void finishScene(Scene& s);   // sorts the draw list and renders the shadow map

bool loadProbes(const uint8_t* data,size_t size,Probes& p);
bool loadSky(const uint8_t* data,size_t size,Sky& sky);
// KCSN file (bake/export.js FileSink). Sky and probes must be loaded before (meshes are lit as they arrive).
bool parseScene(const uint8_t* data,size_t size,Scene& s);
void buildShadow(Scene& s);
void setupLight(Light& l);

struct Camera {
  Vec3 pos{.1f,3.4f,18};
  float yaw=0,pitch=-.094f,roll=0;
  float fovY=43;  // degrees
  float nearZ=.05f,farZ=40000;
};

struct Post {
  float distortion=.04f,aberration=.0003f,grain=.04f,vignette=.4f;
  float bloom=.3f,shafts=1;
  float bloomThr=1.5f;   // dusk: the sky is baked dim (EVE_GAIN), the lanterns and lit signs bloom; midday 5   // luminance (scene linear) where the bloom is half on
  float sharpen=.4f;   // contrast-adaptive sharpening (0 = off)
  bool autoExposure=true;
  float bias=-.85f;   // a dusk street in shade: well under the auto exposure's middle grey, so the lamps and windows carry it
  float saturation=1.3f,contrast=.35f;   // final grade after AgX
  float wbR=1.f,wbG=.99f,wbB=.97f;      // white balance: dusk under the lanterns, the road a neutral dark grey (photo)
};

// Midday (a sky whose sun is high): neutral white balance and shade, a brighter exposure.
void dayPost(Post& p);

struct Frame {
  int w=0,h=0;
  std::vector<float> color;   // linear RGB
  std::vector<float> depth;   // 1/w, 0 = empty
  // Ambient occlusion (GTAO in screen space): the indirect light of each opaque pixel (already
  // through the fog), its normal, and the occlusion found for it.
  std::vector<float> amb;      // linear RGB
  std::vector<uint16_t> nrm;   // octahedral world normal, 0 = none
  std::vector<float> ao,aoTmp;
  float aoStrength=1,aoRadius=.9f;
  std::vector<uint32_t> rgba; // final, for the canvas
  // Temporal anti-aliasing: sub-pixel jitter each frame, then blend with the previous frame
  // reprojected through the depth.
  bool taa=true;
  std::vector<float> history,scratch,histW;
  std::vector<uint8_t> dyn,histDyn;            // bit 0: pixel shows a moving part; bit 1: under its moving shadow
  std::vector<uint8_t> histN;                  // frames averaged into the history (standing still); +64: restarted behind a car
  struct View { Vec3 pos,right,up,back; float fx=1,fy=1,jx=0,jy=0; bool valid=false; } cur,prev;
  unsigned frameNo=0;
  // Post state.
  float ev=0; bool evValid=false;
  std::vector<float> bloomA,bloomB;            // quarter resolution
  int bw=0,bh=0;
  Vec3 sunScreen; float sunVis=0;
  void resize(int W,int H);
};

struct DrawStats { int clusters=0,triangles=0,setup=0,occluded=0; double ms=0; long long pixels=0,tested=0,vertices=0; };

DrawStats render(Scene& s,const Camera& cam,Frame& f,float time);
void post(const Scene& s,Frame& f,const Post& p,float dt,float time);
void setThreads(int n);
int threadCount();

} // namespace kc
