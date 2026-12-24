// Native check of the renderer: load a baked scene and write a PNG.
//   shot <scene.bin> <docs dir> <out.png> [x z yaw pitch] [w h]
// docs dir holds sky.bin and (optionally) gi.bin. The eye height follows the slope like the walk.
// KC_THREADS (default 1), KC_FRAMES (default 24: TAA and auto exposure settle).
#include "kc.h"
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <fstream>
#include <string>
#include <cstring>
#define STB_IMAGE_WRITE_IMPLEMENTATION
#include "stb_image_write.h"

static std::vector<uint8_t> readFile(const std::string& p) {
  std::ifstream f(p,std::ios::binary);
  return std::vector<uint8_t>((std::istreambuf_iterator<char>(f)),std::istreambuf_iterator<char>());
}
static float slopeHeight(float z){return -z*.04f;}

int main(int argc,char** argv) {
  if(argc<4){fprintf(stderr,"shot <scene.bin> <docs> <out.png> [x z yaw pitch] [w h]\n");return 1;}
  std::string docs=argv[2];
  kc::Camera cam;
  float x=1.2f,z=590,yaw=-.0035f,pitch=.104f;
  if(argc>7){x=(float)atof(argv[4]);z=(float)atof(argv[5]);yaw=(float)atof(argv[6]);pitch=(float)atof(argv[7]);}
  int W=argc>9?atoi(argv[8]):960,H=argc>9?atoi(argv[9]):540;
  cam.pos={x,slopeHeight(z)+1.62f,z};cam.yaw=yaw;cam.pitch=pitch;
  float aspect=(float)W/H;
  float hh=(getenv("KC_HFOV")?(float)atof(getenv("KC_HFOV")):70)*.5f;
  cam.fovY=std::fmin(75,std::fmax(8,2*std::atan(std::tan(hh*3.14159265f/180)/aspect)*180/3.14159265f));
  auto t0=std::chrono::steady_clock::now();
  auto lap=[&](const char* what){
    double s=std::chrono::duration<double>(std::chrono::steady_clock::now()-t0).count();
    printf("%6.2fs %s\n",s,what);fflush(stdout);
  };
  kc::Scene scene;
  auto sk=readFile(docs+(getenv("KC_DAY")?"/sky_day.bin":"/sky.bin"));
  if(!kc::loadSky(sk.data(),sk.size(),scene.sky)){fprintf(stderr,"sky.bin?\n");return 1;}
  auto gi=readFile(docs+(getenv("KC_DAY")?"/gi_day.bin":"/gi.bin"));
  if(getenv("KC_NOGI")||!kc::loadProbes(gi.data(),gi.size(),scene.probes))printf("no GI probes: sky ambient only\n");
  if(getenv("KC_GIS"))scene.light.giStrength=(float)atof(getenv("KC_GIS"));
  std::vector<uint8_t> data=readFile(argv[1]);
  if(!kc::parseScene(data.data(),data.size(),scene)){fprintf(stderr,"%s\n",scene.error.c_str());return 1;}
  data.clear();data.shrink_to_fit();
  lap("parsed, lit, clustered");
  printf("%zu clusters, %zu triangles, %zu vertices (%.0f MiB)\n",scene.clusters.size(),scene.triangles,
    scene.vertices,scene.vertices*sizeof(kc::Vtx)/1048576.0);
  kc::finishScene(scene);
  lap("shadows");
  kc::setThreads(getenv("KC_THREADS")?atoi(getenv("KC_THREADS")):1);
  kc::Frame f;f.resize(W,H);
  if(getenv("KC_NOTAA"))f.taa=false;   // one plain sample per pixel (to look for z-fighting)
  if(getenv("KC_AO"))f.aoStrength=(float)atof(getenv("KC_AO"));
  if(getenv("KC_AOR"))f.aoRadius=(float)atof(getenv("KC_AOR"));
  kc::Post post;
  if(scene.light.day)kc::dayPost(post);
  if(getenv("KC_NOPOST")){post.grain=0;post.distortion=0;}
  {float hf=getenv("KC_HFOV")?(float)atof(getenv("KC_HFOV")):70,k=std::fmin(1.f,(hf/70)*(hf/70));post.distortion*=k;post.aberration*=k;}   // as the page (src/app.cpp)
  if(getenv("KC_SHARPEN"))post.sharpen=(float)atof(getenv("KC_SHARPEN"));
  if(getenv("KC_BIAS"))post.bias=(float)atof(getenv("KC_BIAS"));
  if(getenv("KC_WB"))sscanf(getenv("KC_WB"),"%f,%f,%f",&post.wbR,&post.wbG,&post.wbB);
  if(getenv("KC_BLOOMT"))post.bloomThr=(float)atof(getenv("KC_BLOOMT"));
  if(getenv("KC_BLOOM"))post.bloom=(float)atof(getenv("KC_BLOOM"));
  int frames=getenv("KC_FRAMES")?atoi(getenv("KC_FRAMES")):24;
  // CART=t: drive the cars as the page does (scene/cars.js timetable), starting at scene time t,
  // 1/30 s a frame. NOCARS=1: hide them. Without either they stay at the rest pose.
  // Each mover belongs to the car whose rest position (z = 300 - 23 i) its clusters sit at.
  std::vector<int> carOf(scene.movers.size(),-1);
  {
    std::vector<double> zs(scene.movers.size(),0);std::vector<int> nz(scene.movers.size(),0);
    for(const kc::Cluster& cl:scene.clusters)if(cl.mover>=0){zs[cl.mover]+=(cl.bmin.z+cl.bmax.z)*.5;nz[cl.mover]++;}
    for(size_t m=0;m<carOf.size();m++)if(nz[m]){
      int i=(int)std::lround((300-zs[m]/nz[m])/23);
      if(i>=0&&i<6&&std::fabs(300-23*i-zs[m]/nz[m])<4)carOf[m]=i;
    }
  }
  bool driveCars=getenv("CART")!=nullptr,noCars=getenv("NOCARS")!=nullptr;
  float carT=driveCars?(float)atof(getenv("CART")):0;
  auto poseCars=[&]{
    static const float S0[6]={120,610,1000,380,840,1220};
    for(size_t m=0;m<carOf.size();m++){
      int i=carOf[m];if(i<0)continue;
      kc::Mover& M=scene.movers[m];
      if(noCars){M.visible=false;continue;}
      if(!driveCars)continue;
      bool away=i<3;float v=away?9.f:8.5f;
      float sl=std::fmod(S0[i]+v*carT,1400.f);if(sl<0)sl+=1400;
      float z=away?620-sl:-640+sl,zr=300-23.f*i;
      float y=z>600?-50:-z*.04f;
      float I[12]={1,0,0,0, 0,1,0,y-(-zr*.04f), 0,0,1,z-zr};
      memcpy(M.m,I,sizeof I);M.visible=true;
    }
    if(driveCars)carT+=1/30.f;
  };
  kc::DrawStats st;
  for(int k=0;k<frames;k++){
    poseCars();
    st=kc::render(scene,cam,f,12.f);
    kc::post(scene,f,post,1/30.f,12.f+k/30.f);
  }
  printf("render %.1f ms: %d clusters (%d occluded), %lld vertices, %d triangles, %d set up, %lld px tested, %lld shaded, ev %.2f\n",
    st.ms,st.clusters,st.occluded,st.vertices,st.triangles,st.setup,st.tested,st.pixels,f.ev);
  if(getenv("FRAMES")){
    // FRAMES=n: n more frames as the page draws them (TAA jitter, grain), out_0.png .. out_<n-1>.png,
    // to look for flicker between frames.
    int n=atoi(getenv("FRAMES"));std::string base=argv[3];base=base.substr(0,base.rfind('.'));
    // SWAY=fps: the page's idle breathing sway (src/app.cpp) at that frame rate; SWAYK scales it.
    const kc::Camera cam0=cam;
    float fps=getenv("SWAY")?(float)atof(getenv("SWAY")):0,swk=getenv("SWAYK")?(float)atof(getenv("SWAYK")):1;
    for(int k=0;k<n;k++){
      if(fps>0){
        float t=10+k/fps;
        float breath=(std::sin(t*1.7f)*.004f+std::sin(t*.37f)*.003f)*swk;
        cam=cam0;
        cam.pitch+=breath*.4f;cam.yaw+=.0015f*std::sin(t*.53f)*swk;cam.roll=.002f*std::sin(t*.9f)*swk;
        float sw=.003f*std::sin(t*1.3f)*swk;
        cam.pos.x+=std::cos(cam0.yaw)*sw;cam.pos.z-=std::sin(cam0.yaw)*sw;cam.pos.y+=breath;
      }
      poseCars();
      kc::render(scene,cam,f,12.f);kc::post(scene,f,post,1/30.f,12.f+(frames+k)/30.f);
      std::vector<uint8_t> px((size_t)W*H*3);
      for(size_t i=0;i<(size_t)W*H;i++){px[i*3]=f.rgba[i]&255;px[i*3+1]=(f.rgba[i]>>8)&255;px[i*3+2]=(f.rgba[i]>>16)&255;}
      stbi_write_png((base+"_"+std::to_string(k)+".png").c_str(),W,H,3,px.data(),W*3);
    }
  }
  if(getenv("KC_AODEBUG"))for(size_t i=0;i<(size_t)W*H;i++){uint32_t g=(uint32_t)(f.ao[i]*255);f.rgba[i]=g|g<<8|g<<16;}
  std::vector<uint8_t> px((size_t)W*H*3);
  for(size_t i=0;i<(size_t)W*H;i++){px[i*3]=f.rgba[i]&255;px[i*3+1]=(f.rgba[i]>>8)&255;px[i*3+2]=(f.rgba[i]>>16)&255;}
  stbi_write_png(argv[3],W,H,3,px.data(),W*3);
  lap("written");
  return 0;
}
