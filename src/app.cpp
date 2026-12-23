// The WASM entry points: the page streams the scene in, then once per animation frame poses
// the moving parts (the three.js modules still run the timetable, gates and lamps) and calls
// kc_frame with the input it collected. Walking follows the three.js version's walk.js
// (speeds, damping, body-cam bob and roll), along 本町通り (road and pavements).
#include "kc.h"
#include <algorithm>
#include <cmath>
#include <cstring>
#include <string>
#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define API extern "C" EMSCRIPTEN_KEEPALIVE
#else
#define API extern "C"
#endif

using namespace kc;

namespace {

// scene/world.js
const float EYE=1.62f,ROAD_HALF=3.5f,FRONT_X=6.5f,GRADE=.04f;
float groundHeight(float x,float z){return -z*GRADE+(std::fabs(x)>ROAD_HALF?.15f:0.f);}
bool walkable(float x,float z){return z>-640&&z<618&&std::fabs(x)<FRONT_X-.4f;}

struct Walk {
  float px=1.2f,pz=590;
  float vx=0,vz=0;
  float yaw=.016f,pitch=.098f;
  float eye=0,cycle=0,weight=0;
  bool keys[16]={};
};

struct App {
  Scene scene;
  Frame frame;
  Camera cam;
  Walk walk,start;
  Post post;
  double clock=0;
  DrawStats stats;
  float hfov=70;
  float info[16];
} *app=nullptr;

float damp(float a,float b,float k,float dt){return a+(b-a)*(1-std::exp(-k*dt));}

enum Key { K_W,K_A,K_S,K_D,K_SHIFT,K_LEFT,K_RIGHT,K_UP,K_DOWN };

void step(float dt,float t){
  Walk& w=app->walk;
  auto down=[&](int k){return w.keys[k]?1.f:0.f;};
  // Arrow keys turn and tilt like the mouse.
  w.yaw-=(down(K_RIGHT)-down(K_LEFT))*1.6f*dt;
  w.pitch=std::clamp(w.pitch-(down(K_DOWN)-down(K_UP))*1.1f*dt,-1.35f,1.35f);
  float fx=down(K_D)-down(K_A),fz=down(K_S)-down(K_W);
  float len=std::sqrt(fx*fx+fz*fz);
  float target=w.keys[K_SHIFT]?3.4f:1.45f;
  float sn=std::sin(w.yaw),cs=std::cos(w.yaw);
  float wx=0,wz=0;
  if(len>0){wx=(fx*cs+fz*sn)/len*target;wz=(-fx*sn+fz*cs)/len*target;}
  w.vx=damp(w.vx,wx,7,dt);w.vz=damp(w.vz,wz,7,dt);
  float nx=w.px+w.vx*dt,nz=w.pz+w.vz*dt;
  if(walkable(nx,nz)){w.px=nx;w.pz=nz;}
  else if(walkable(nx,w.pz))w.px=nx;
  else if(walkable(w.px,nz))w.pz=nz;
  float speed=std::sqrt(w.vx*w.vx+w.vz*w.vz);
  w.weight=damp(w.weight,std::min(1.f,speed/1.4f),6,dt);
  float stride=.68f+.1f*speed;
  w.cycle+=speed*dt*3.14159265f/stride;
  float bob=-std::cos(w.cycle*2);
  // The idle breathing sway, scaled down with the field of view: through the telephoto start
  // (20°) the full sway bobbed the picture by ~15 px at 2x and Fuji's ridges and the wires
  // shimmered under it; the TAA could never settle. (hfov/70)^2: ~1/12 at the start.
  float idle=std::min(1.f,(app->hfov/70)*(app->hfov/70));
  float breath=(std::sin(t*1.7f)*.004f+std::sin(t*.37f)*.003f)*idle;
  float ground=groundHeight(w.px,w.pz);
  float target_eye=ground+EYE+w.weight*(bob*.03f+std::sin(w.cycle*4)*.004f)+breath;
  w.eye=dt>0?damp(w.eye,target_eye,18,dt):target_eye;
  float sway=w.weight*.035f*std::sin(w.cycle)+.003f*std::sin(t*1.3f)*idle;
  float roll=w.weight*.012f*std::sin(w.cycle)+.002f*std::sin(t*.9f)*idle;
  Camera& c=app->cam;
  c.pitch=w.pitch+w.weight*(bob*.006f+.003f*std::sin(w.cycle*4))+breath*.4f;
  c.yaw=w.yaw+w.weight*.006f*std::sin(w.cycle)+.0015f*std::sin(t*.53f)*idle;
  c.roll=roll;
  c.pos={w.px+cs*sway,w.eye,w.pz-sn*sway};
}

} // namespace

// ---- loading

API void kc_begin(int nMovers) {
  // Light data sent before kc_begin survives it (beginScene keeps sky and probes).
  if(!app)app=new App();
  beginScene(app->scene,nMovers);
}
API int kc_sky(const uint8_t* data,int size) {
  if(!app)app=new App();
  int ok=loadSky(data,size,app->scene.sky);
  if(ok&&app->scene.sky.hasSun&&app->scene.sky.sunDir.y>.3f)dayPost(app->post);
  return ok;
}
API int kc_probes(const uint8_t* data,int size) {
  if(!app)app=new App();
  return loadProbes(data,size,app->scene.probes);
}
API void kc_gi_strength(float s) { if(!app)app=new App(); app->scene.light.giStrength=s; }
API void kc_sharpen(float s) { if(!app)app=new App(); app->post.sharpen=s; }
API void kc_ao(float strength,float radius) { if(!app)app=new App(); app->frame.aoStrength=strength; if(radius>0)app->frame.aoRadius=radius; }
API int kc_texture(int w,int h,int flags,const char* name,const uint32_t* rgba) {
  return addTexture(app->scene,w,h,flags,name,rgba);
}
API int kc_material(const float* f,const int* maps,int flags,const char* info) {
  return addMaterial(app->scene,f,maps,flags,info);
}
API void kc_mesh(int material,int mover,int flags,int nv,int ni,const float* pos,const float* nrm,const float* uv,
                 const float* col,const float* gain,const uint32_t* idx) {
  addMesh(app->scene,material,mover,flags,nv,ni,pos,nrm,uv,col,gain,idx);
}
API void kc_finish() {
  finishScene(app->scene);
}

// ---- running

API void kc_threads(int n) { setThreads(n); }

// Start view: x z yaw pitch hfov (scene/world.js VIEWS).
API void kc_view(float x,float z,float yaw,float pitch,float hfov) {
  if(!app)return;
  Walk w;
  w.px=x;w.pz=z;w.yaw=yaw;w.pitch=pitch;
  app->start=w;app->walk=w;app->hfov=hfov;
  step(0,(float)app->clock);
}
API void kc_key(int key,int down) {
  if(!app||key<0||key>=16)return;
  app->walk.keys[key]=down!=0;
}
API void kc_look(float dx,float dy) {
  if(!app)return;
  Walk& w=app->walk;
  w.yaw-=std::clamp(dx,-350.f,350.f)*.0021f;
  w.pitch=std::clamp(w.pitch-std::clamp(dy,-350.f,350.f)*.0021f,-1.35f,1.35f);
}
API void kc_restart() {
  if(!app)return;
  app->walk=app->start;
}
// Movers: n x 13 floats (row-major 3x4 of current * inverse(rest), then visible).
API void kc_movers(const float* m,int n) {
  if(!app)return;
  n=std::min(n,(int)app->scene.movers.size());
  for(int i=0;i<n;i++){
    Mover& mv=app->scene.movers[i];
    memcpy(mv.m,m+i*13,12*sizeof(float));
    mv.visible=m[i*13+12]>0;
  }
}
API void kc_emissive(int material,float intensity) {
  if(!app||material<0||material>=(int)app->scene.materials.size())return;
  app->scene.materials[material].emScale=intensity;
}
API void kc_post(float bias,float grain,float distortion,float shafts) {
  if(!app)return;
  app->post.bias=bias;app->post.grain=grain;app->post.distortion=distortion;app->post.shafts=shafts;
}

// Advance by dt seconds (t = scene time, which the page also used to pose the movers) and
// render a w x h frame. Returns the RGBA pixels.
API uint32_t* kc_frame(float dt,float t,int w,int h) {
  if(!app)return nullptr;
  dt=std::clamp(dt,0.f,.1f);
  app->clock+=dt;
  step(dt,t);
  Frame& f=app->frame;
  f.resize(w,h);
  Camera& c=app->cam;
  float aspect=(float)w/h;
  float v=2*std::atan(std::tan(app->hfov*3.14159265f/360)/aspect)*180/3.14159265f;
  c.fovY=std::clamp(v,8.f,75.f);   // narrow enough for the telephoto look of Fuji over the street
  app->stats=render(app->scene,c,f,t);
  // Lens: barrel distortion and colour fringes as on a wide body-cam lens at 70°, next to none
  // through the telephoto start (a long lens is nearly rectilinear; at 20° the full amounts bent
  // the poles and put red/cyan fringes on the wires, and the resampling softened the picture).
  {
    Post P=app->post;float k=std::min(1.f,(app->hfov/70)*(app->hfov/70));
    P.distortion*=k;P.aberration*=k;
    post(app->scene,f,P,dt,t);
  }
  return f.rgba.data();
}

// [ms, clusters, triangles, pixels, x, z, eye y, exposure, vertices(M), tris in scene(M)]
API float* kc_info() {
  if(!app)return nullptr;
  float* i=app->info;
  i[0]=(float)app->stats.ms;i[1]=(float)app->stats.clusters;i[2]=(float)app->stats.triangles;
  i[3]=(float)app->stats.pixels;i[4]=app->walk.px;i[5]=app->walk.pz;i[6]=app->cam.pos.y;
  i[7]=app->frame.ev;i[8]=app->scene.vertices/1e6f;i[9]=app->scene.triangles/1e6f;
  return i;
}
