// Offline GI bake on the CPU: the three.js version's gi.js (a GPU path tracer over a BVH,
// run at load time) moved to a native tool, so the page needs no GPU at all.
//   gibake <scene.bin> <sky.bin> <out gi.bin> [rays]
// For each probe of a regular grid and each of six axis lobes (+X -X +Y -Y +Z -Z), trace
// cosine-weighted rays around the lobe axis: escaped rays see the HDR sky, hits gather sunlight
// through a shadow ray plus up to two more diffuse bounces. A first hit on a back face means the
// probe is inside a solid, so the ray is invalid; the fraction of valid rays is stored too and
// the renderer weights probes by it. KC_THREADS (default 1) worker threads.
#include "kc.h"
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <string>
#include <thread>
#include <vector>

using namespace kc;

static std::vector<uint8_t> readFile(const std::string& p) {
  std::ifstream f(p,std::ios::binary);
  return std::vector<uint8_t>((std::istreambuf_iterator<char>(f)),std::istreambuf_iterator<char>());
}

namespace {

struct Node { float mn[3],mx[3]; int left,count; };  // count>0: leaf with tris [left,left+count)

struct BVH {
  std::vector<Node> nodes;
  std::vector<int> ids;
  const std::vector<RawTri>* tris;
  std::vector<Vec3> cent;
  void build(const std::vector<RawTri>& t){
    tris=&t;
    ids.resize(t.size());
    cent.resize(t.size());
    for(size_t i=0;i<t.size();i++){ids[i]=(int)i;cent[i]=(t[i].a+t[i].b+t[i].c)*(1/3.f);}
    nodes.reserve(t.size()*2);
    nodes.push_back({});
    split(0,0,(int)t.size());
  }
  void bounds(int a,int b,float* mn,float* mx){
    for(int k=0;k<3;k++){mn[k]=1e30f;mx[k]=-1e30f;}
    for(int i=a;i<b;i++){
      const RawTri& r=(*tris)[ids[i]];
      for(const Vec3* p:{&r.a,&r.b,&r.c}){
        const float v[3]={p->x,p->y,p->z};
        for(int k=0;k<3;k++){mn[k]=std::min(mn[k],v[k]);mx[k]=std::max(mx[k],v[k]);}
      }
    }
  }
  // Binned SAH split.
  void split(int ni,int a,int b){
    Node& nd=nodes[ni];
    bounds(a,b,nd.mn,nd.mx);
    int n=b-a;
    if(n<=4){nd.left=a;nd.count=n;return;}
    float cmn[3]={1e30f,1e30f,1e30f},cmx[3]={-1e30f,-1e30f,-1e30f};
    for(int i=a;i<b;i++){const Vec3& c=cent[ids[i]];const float v[3]={c.x,c.y,c.z};for(int k=0;k<3;k++){cmn[k]=std::min(cmn[k],v[k]);cmx[k]=std::max(cmx[k],v[k]);}}
    const int NB=12;
    float best=1e30f;int bestAxis=-1,bestBin=0;
    for(int ax=0;ax<3;ax++){
      float ext=cmx[ax]-cmn[ax];
      if(ext<1e-6f)continue;
      int cnt[NB]={};float bmn[NB][3],bmx[NB][3];
      for(int j=0;j<NB;j++)for(int k=0;k<3;k++){bmn[j][k]=1e30f;bmx[j][k]=-1e30f;}
      for(int i=a;i<b;i++){
        const Vec3& c=cent[ids[i]];const float cv[3]={c.x,c.y,c.z};
        int j=std::min(NB-1,(int)((cv[ax]-cmn[ax])/ext*NB));
        cnt[j]++;
        const RawTri& r=(*tris)[ids[i]];
        for(const Vec3* p:{&r.a,&r.b,&r.c}){const float v[3]={p->x,p->y,p->z};for(int k=0;k<3;k++){bmn[j][k]=std::min(bmn[j][k],v[k]);bmx[j][k]=std::max(bmx[j][k],v[k]);}}
      }
      auto area=[](const float* mn,const float* mx){float d[3];for(int k=0;k<3;k++)d[k]=std::max(0.f,mx[k]-mn[k]);return d[0]*d[1]+d[1]*d[2]+d[2]*d[0];};
      float lA[NB],rA[NB];int lC[NB],rC[NB];
      float mn[3]={1e30f,1e30f,1e30f},mx[3]={-1e30f,-1e30f,-1e30f};int c=0;
      for(int j=0;j<NB;j++){for(int k=0;k<3;k++){mn[k]=std::min(mn[k],bmn[j][k]);mx[k]=std::max(mx[k],bmx[j][k]);}c+=cnt[j];lA[j]=area(mn,mx);lC[j]=c;}
      for(int k=0;k<3;k++){mn[k]=1e30f;mx[k]=-1e30f;}c=0;
      for(int j=NB-1;j>=0;j--){for(int k=0;k<3;k++){mn[k]=std::min(mn[k],bmn[j][k]);mx[k]=std::max(mx[k],bmx[j][k]);}c+=cnt[j];rA[j]=area(mn,mx);rC[j]=c;}
      for(int j=0;j<NB-1;j++){
        if(!lC[j]||!rC[j+1])continue;
        float cost=lA[j]*lC[j]+rA[j+1]*rC[j+1];
        if(cost<best){best=cost;bestAxis=ax;bestBin=j;}
      }
    }
    int mid;
    if(bestAxis<0){mid=(a+b)/2;}
    else{
      float ext=cmx[bestAxis]-cmn[bestAxis];
      auto it=std::partition(ids.begin()+a,ids.begin()+b,[&](int id){
        const Vec3& c=cent[id];const float cv[3]={c.x,c.y,c.z};
        return std::min(NB-1,(int)((cv[bestAxis]-cmn[bestAxis])/ext*NB))<=bestBin;
      });
      mid=(int)(it-ids.begin());
      if(mid==a||mid==b)mid=(a+b)/2;
    }
    int l=(int)nodes.size();
    nodes.push_back({});nodes.push_back({});
    nodes[ni].left=l;nodes[ni].count=0;
    split(l,a,mid);
    split(l+1,mid,b);
  }
  // Closest hit. Returns triangle id or -1; t, and whether the hit face looks at the ray.
  int hit(Vec3 o,Vec3 d,float tmax,float& tOut,bool& front,bool any=false) const {
    float inv[3]={1/d.x,1/d.y,1/d.z};
    const float ov[3]={o.x,o.y,o.z};
    int stack[96];int sp=0;stack[sp++]=0;
    int best=-1;float bt=tmax;
    while(sp){
      const Node& n=nodes[stack[--sp]];
      float t0=0,t1=bt;
      bool miss=false;
      for(int k=0;k<3;k++){
        float a=(n.mn[k]-ov[k])*inv[k],b=(n.mx[k]-ov[k])*inv[k];
        if(a>b)std::swap(a,b);
        t0=std::max(t0,a);t1=std::min(t1,b);
        if(t0>t1){miss=true;break;}
      }
      if(miss)continue;
      if(n.count){
        for(int i=n.left;i<n.left+n.count;i++){
          const RawTri& r=(*tris)[ids[i]];
          Vec3 e1=r.b-r.a,e2=r.c-r.a;
          Vec3 p=cross(d,e2);
          float det=dot(e1,p);
          if(std::fabs(det)<1e-12f)continue;
          float id=1/det;
          Vec3 s=o-r.a;
          float u=dot(s,p)*id;
          if(u<0||u>1)continue;
          Vec3 q=cross(s,e1);
          float v=dot(d,q)*id;
          if(v<0||u+v>1)continue;
          float t=dot(e2,q)*id;
          if(t>1e-4f&&t<bt){
            bt=t;best=ids[i];front=det>0||r.dbl;   // counter-clockwise seen from the ray = front
            if(any){tOut=t;return best;}
          }
        }
      }else{
        if(sp<94){stack[sp++]=n.left;stack[sp++]=n.left+1;}
      }
    }
    tOut=bt;
    return best;
  }
};

struct Rng {
  uint32_t s;
  float next(){
    s=s*747796405u+2891336453u;
    uint32_t w=((s>>((s>>28u)+4u))^s)*277803737u;
    return (float)((w>>22u)^w)/4294967296.f;
  }
};

Vec3 cosineAround(Vec3 n,float u1,float u2){
  float r=std::sqrt(u1),phi=6.2831853f*u2;
  Vec3 t=normalize(std::fabs(n.y)<.9f?cross(n,{0,1,0}):cross(n,{1,0,0}));
  Vec3 b=cross(n,t);
  return normalize(t*(r*std::cos(phi))+b*(r*std::sin(phi))+n*std::sqrt(std::max(0.f,1-u1)));
}

} // namespace

int main(int argc,char** argv){
  if(argc<4){fprintf(stderr,"gibake <scene.bin> <sky.bin> <out gi.bin> [rays]\n");return 1;}
  int rays=argc>4?atoi(argv[4]):48;
  auto t0=std::chrono::steady_clock::now();
  auto lap=[&](const char* what){
    printf("%7.1fs %s\n",std::chrono::duration<double>(std::chrono::steady_clock::now()-t0).count(),what);fflush(stdout);
  };
  Scene s;
  s.keepRaw=true;
  auto sk=readFile(argv[2]);
  if(!loadSky(sk.data(),sk.size(),s.sky)){fprintf(stderr,"sky?\n");return 1;}
  auto data=readFile(argv[1]);
  if(!parseScene(data.data(),data.size(),s)){fprintf(stderr,"%s\n",s.error.c_str());return 1;}
  std::vector<RawTri> tris;tris.swap(s.raw);
  // An empty scene (everything flagged noGI / distant) would leave the BVH without a root:
  // add one tiny triangle far below the ground.
  if(tris.empty()){RawTri r;r.a={0,-1000,0};r.b={.01f,-1000,0};r.c={0,-1000,.01f};tris.push_back(r);}
  printf("%zu triangles\n",tris.size());
  BVH bvh;bvh.build(tris);
  lap("bvh");
  const Light& L=s.light;
  // scene GI grid (the three.js version's gi.js GRID)
  const int CX=72,CY=18,CZ=124;
  // the street around the start (the renderer reads it from gi.bin), sheared with the grade
  // (kc::PROBE_GRADE): from 2 m under the road to 16 m above it all along. (It was a level box
  // made before the street had its grade: 4-9 m above the road, so nothing at street level
  // had GI and the arcades, the road and the lanterns' light fell back to the open sky.)
  const Vec3 ORIGIN{-36,-21.2f,480};
  const float PITCH=1;
  const Vec3 axes[6]={{1,0,0},{-1,0,0},{0,1,0},{0,-1,0},{0,0,1},{0,0,-1}};
  size_t n=(size_t)CX*CY*CZ*6;
  std::vector<float> rgb(n*3);std::vector<float> valid(n);
  int threads=getenv("KC_THREADS")?std::max(1,atoi(getenv("KC_THREADS"))):1;
  std::atomic<int> nextZ{0},doneZ{0};
  auto work=[&]{
    for(;;){
      int z=nextZ.fetch_add(1);
      if(z>=CZ)break;
      for(int y=0;y<CY;y++)for(int x=0;x<CX;x++){
        Vec3 pos=ORIGIN+Vec3((float)x,(float)y-kc::PROBE_GRADE*z,(float)z)*PITCH;
        for(int f=0;f<6;f++){
          Rng rng{(uint32_t)(x*1973+y*9277+z*26699+f*7919)|1u};
          Vec3 acc;int ok=0;
          for(int i=0;i<rays;i++){
            float u1=(i+rng.next())/rays;
            Vec3 d=cosineAround(axes[f],u1,rng.next());
            Vec3 o=pos,sum,weight{1,1,1};
            bool invalid=false;
            for(int bounce=0;bounce<3;bounce++){
              float t;bool front;
              int h=bvh.hit(o,d,1e9f,t,front);
              if(h<0){
                Vec3 sky=s.sky.at(d);
                sum=sum+weight*Vec3(std::min(sky.x,5.f),std::min(sky.y,5.f),std::min(sky.z,5.f));
                break;
              }
              const RawTri& r=tris[h];
              if(bounce==0&&!front){invalid=true;break;}
              Vec3 nn=normalize(cross(r.b-r.a,r.c-r.a));
              if(dot(nn,d)>0)nn=nn*-1;   // face the ray
              if(r.emit.x>0||r.emit.y>0||r.emit.z>0){sum=sum+weight*r.emit;break;}
              o=o+d*t+nn*.002f;
              weight=weight*Vec3(std::min(r.albedo.x,.9f),std::min(r.albedo.y,.9f),std::min(r.albedo.z,.9f));
              float c=dot(nn,L.sunDir);
              if(c>0){
                float t2;bool f2;
                if(bvh.hit(o,L.sunDir,1e9f,t2,f2,true)<0)sum=sum+weight*L.sunRadiance*(c*.31830989f);
              }
              if(bounce==2)break;
              d=cosineAround(nn,rng.next(),rng.next());
            }
            if(invalid)continue;
            acc=acc+sum;ok++;
          }
          size_t e=(((size_t)z*CY+y)*CX+x)*6+f;
          if(ok){rgb[e*3]=acc.x/ok;rgb[e*3+1]=acc.y/ok;rgb[e*3+2]=acc.z/ok;}
          valid[e]=(float)ok/rays;
        }
      }
      int d=++doneZ;
      if(d%8==0){printf("  slice %d/%d\n",d,CZ);fflush(stdout);}
    }
  };
  std::vector<std::thread> pool;
  for(int i=1;i<threads;i++)pool.emplace_back(work);
  work();
  for(auto& t:pool)t.join();
  lap("traced");
  // File: 'KCGI' u32 cx cy cz, f32 ox oy oz pitch, RGBE quads, validity bytes.
  std::vector<uint8_t> out(32+n*5);
  memcpy(out.data(),"KCGI",4);
  uint32_t c[3]={(uint32_t)CX,(uint32_t)CY,(uint32_t)CZ};float o[4]={ORIGIN.x,ORIGIN.y,ORIGIN.z,PITCH};
  memcpy(out.data()+4,c,12);memcpy(out.data()+16,o,16);
  uint8_t* q=out.data()+32;uint8_t* w=out.data()+32+n*4;
  for(size_t i=0;i<n;i++){
    float r=rgb[i*3],g=rgb[i*3+1],b=rgb[i*3+2];
    float m=std::max({r,g,b});
    if(m<1e-12f){q[i*4]=q[i*4+1]=q[i*4+2]=q[i*4+3]=0;}
    else{
      int e=(int)std::ceil(std::log2(m)+1e-6f);
      float sc=256/std::ldexp(1.f,e);
      q[i*4]=(uint8_t)std::min(255.f,r*sc);q[i*4+1]=(uint8_t)std::min(255.f,g*sc);q[i*4+2]=(uint8_t)std::min(255.f,b*sc);q[i*4+3]=(uint8_t)(e+128);
    }
    w[i]=(uint8_t)std::lround(valid[i]*255);
  }
  std::ofstream(argv[3],std::ios::binary).write((const char*)out.data(),out.size());
  lap("written");
  return 0;
}
