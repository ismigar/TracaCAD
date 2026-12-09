#include "opennurbs.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <map>
#include <memory>
#include <vector>

bool segment_crease_edges(ON_Brep&,const ON_Brep&,
                          const std::map<int,std::vector<ON_3dPoint>>&);
bool divide_curved_trimmed_face(ON_Brep&,const ON_Brep&,const ON_BrepFace&,
                               const std::vector<double>&,const std::vector<double>&);
bool divide_rectilinear_trimmed_face(ON_Brep&,const ON_Brep&,const ON_BrepFace&,
                                   const std::vector<double>&,const std::vector<double>&);

namespace {
constexpr int max_patches = 1024;
struct SideSegment {
    int edge;
    ON_Interval span;
    bool reversed;
};
using Sides = std::array<std::vector<SideSegment>,4>;

std::vector<double> discontinuities(const ON_Surface& surface, int direction, unsigned mode, double angle) {
    const auto domain=surface.Domain(direction);
    std::vector<double> cuts{domain.Min(),domain.Max()};
    const auto collect=[&](ON::continuity kind, bool tangentOnly) {
        double previous=domain.Min(), current=previous;
        int hint=0, type=0;
        while (surface.GetNextDiscontinuity(direction,kind,previous,domain.Max(),
                &current,&hint,&type,std::cos(angle))) {
            if (!(current>previous && current<domain.Max())) break;
            if (!tangentOnly || type==2) cuts.push_back(current);
            if (cuts.size()>max_patches) break;
            previous=current;
        }
    };
    if (mode&1) collect(ON::continuity::G1_continuous,false);
    if (mode&2) collect(ON::continuity::G2_continuous,true);
    std::sort(cuts.begin(),cuts.end());
    cuts.erase(std::unique(cuts.begin(),cuts.end()),cuts.end());
    return cuts;
}

int side_index(ON_Surface::ISO iso) {
    switch (iso) {
        case ON_Surface::S_iso: return 0;
        case ON_Surface::E_iso: return 1;
        case ON_Surface::N_iso: return 2;
        case ON_Surface::W_iso: return 3;
        default: return -1;
    }
}

bool same_parameter(double a,double b) {
    return std::abs(a-b)<=1e-10*std::max({1.0,std::abs(a),std::abs(b)});
}

bool face_boundary(const ON_Brep& source,const ON_BrepFace& face,Sides& sides,int& outer) {
    for (int l=0;l<face.m_li.Count();++l) {
        const int li=face.m_li[l];
        const auto& loop=source.m_L[li];
        if (loop.m_type!=ON_BrepLoop::outer) continue;
        if (outer>=0 || !source.LoopIsSurfaceBoundary(li)) return false;
        outer=li;
        for (int t=0;t<loop.m_ti.Count();++t) {
            const auto& trim=source.m_T[loop.m_ti[t]];
            const int side=side_index(trim.m_iso);
            if (side<0 || trim.m_ei<0) return false;
            const auto box=trim.BoundingBox();
            const int direction=side%2;
            if (!box.IsValid() || !(box.m_max[direction]>box.m_min[direction])) return false;
            sides[side].push_back({trim.m_ei,ON_Interval(box.m_min[direction],box.m_max[direction]),trim.m_bRev3d});
        }
    }
    return outer>=0;
}

bool preserve_side(const ON_Brep& source,const std::vector<SideSegment>& side,
                   const ON_Interval& span,int& edge,bool& reversed) {
    for (const auto& segment:side) {
        if (same_parameter(span.Min(),segment.span.Min()) &&
            same_parameter(span.Max(),segment.span.Max())) {
            edge=segment.edge;
            reversed=segment.reversed;
            return true;
        }
    }
    // A non-matching interval on a shared edge would create a hanging edge.
    for (const auto& segment:side)
        if (std::min(span.Max(),segment.span.Max())>std::max(span.Min(),segment.span.Min()) &&
            source.m_E[segment.edge].m_ti.Count()>1) return false;
    return true;
}

bool assign_vertices(const ON_Brep& target,const int edges[4],const bool reversed[4],int vertices[4]) {
    const int corners[4][2]={{0,1},{1,2},{2,3},{3,0}};
    for (int side=0;side<4;++side) {
        if (edges[side]<0) continue;
        const auto& edge=target.m_E[edges[side]];
        for (int end=0;end<2;++end) {
            const int at=corners[side][end], vertex=edge.m_vi[reversed[side]?1-end:end];
            if (vertices[at]>=0 && vertices[at]!=vertex) return false;
            vertices[at]=vertex;
        }
    }
    return true;
}

struct Patch {
    int face=-1;
    int edges[4]={-1,-1,-1,-1};
    bool reversed[4]={false,false,false,false};
};

bool copy_inner_loops(ON_Brep& target,const ON_Brep& source,const ON_BrepFace& face,int outer,
                     const std::vector<double>& u,const std::vector<double>& v,
                     const std::vector<Patch>& patches) {
    const size_t width=u.size()-1;
    for (int l=0;l<face.m_li.Count();++l) {
        const int li=face.m_li[l];
        if (li==outer) continue;
        const auto& loop=source.m_L[li];
        if (loop.m_type!=ON_BrepLoop::inner || !loop.m_pbox.IsValid()) return false;
        const auto minimum=loop.m_pbox.m_min,maximum=loop.m_pbox.m_max;
        size_t x=0,y=0;
        while (x+1<u.size() && u[x+1]<=minimum.x) ++x;
        while (y+1<v.size() && v[y+1]<=minimum.y) ++y;
        if (x>=width || y+1>=v.size() ||
            !(u[x]<minimum.x && maximum.x<u[x+1] && v[y]<minimum.y && maximum.y<v[y+1])) return false;
        const int faceId=patches[y*width+x].face;
        const int loopId=target.NewLoop(ON_BrepLoop::inner,target.m_F[faceId]).m_loop_index;
        for (int t=0;t<loop.m_ti.Count();++t) {
            const auto& trim=source.m_T[loop.m_ti[t]];
            if (trim.m_ei<0 || trim.m_c2i<0) return false;
            auto& inserted=target.NewTrim(target.m_E[trim.m_ei],trim.m_bRev3d,target.m_L[loopId],trim.m_c2i);
            if (!inserted.SetProxyCurveDomain(trim.ProxyCurveDomain()) || !inserted.SetDomain(trim.Domain()))
                return false;
            inserted.m_tolerance[0]=trim.m_tolerance[0];
            inserted.m_tolerance[1]=trim.m_tolerance[1];
            inserted.CopyUserData(trim);
        }
    }
    return true;
}

bool divide_face(ON_Brep& target,const ON_Brep& source,const ON_BrepFace& face,
                 const std::vector<double>& u,const std::vector<double>& v) {
    const auto& surface=*face.SurfaceOf();
    const size_t width=u.size()-1,height=v.size()-1;
    if (width*height>max_patches || surface.IsClosed(0) || surface.IsClosed(1)) return false;
    Sides sides;
    int outer=-1;
    if (!face_boundary(source,face,sides,outer)) return false;
    bool crossedTrim=false,rectilinear=true;
    for (int i=0;i<face.m_li.Count();++i) {
        const auto& loop=source.m_L[face.m_li[i]];
        if (loop.m_type!=ON_BrepLoop::inner || !loop.m_pbox.IsValid()) continue;
        for(int j=0;rectilinear && j<loop.m_ti.Count();++j) {
            const auto& trim=source.m_T[loop.m_ti[j]];
            const auto a=trim.PointAtStart(),b=trim.PointAtEnd();
            rectilinear=trim.IsLinear(1e-10) &&
                (std::abs(a.x-b.x)<=1e-10 || std::abs(a.y-b.y)<=1e-10);
        }
        const auto crossing=[](const std::vector<double>& cuts,double a,double b) {
            return std::any_of(cuts.begin()+1,cuts.end()-1,[&](double value){return a<=value && value<=b;});
        };
        if (crossing(u,loop.m_pbox.m_min.x,loop.m_pbox.m_max.x) ||
            crossing(v,loop.m_pbox.m_min.y,loop.m_pbox.m_max.y))
            crossedTrim=true;
    }
    // The four-edge face constructor cannot represent extra vertices on a patch side.
    const auto spans_shared_segments=[&](int side,const std::vector<double>& cuts) {
        return std::any_of(sides[side].begin(),sides[side].end(),[&](const SideSegment& segment) {
            if(source.m_E[segment.edge].m_ti.Count()<2) return false;
            const auto corner=[&](double value) {
                return std::any_of(cuts.begin(),cuts.end(),[&](double cut){return same_parameter(cut,value);});
            };
            return !corner(segment.span.Min()) || !corner(segment.span.Max());
        });
    };
    if(spans_shared_segments(0,u) || spans_shared_segments(1,v) ||
       spans_shared_segments(2,u) || spans_shared_segments(3,v))
        return divide_curved_trimmed_face(target,source,face,u,v);
    if(crossedTrim)
        return rectilinear?divide_rectilinear_trimmed_face(target,source,face,u,v):
            divide_curved_trimmed_face(target,source,face,u,v);
    std::vector<Patch> patches(width*height);
    for (size_t y=0;y<height;++y) for (size_t x=0;x<width;++x) {
        auto& patch=patches[y*width+x];
        const ON_Interval a(u[x],u[x+1]),b(v[y],v[y+1]);
        if ((y==0 && !preserve_side(source,sides[0],a,patch.edges[0],patch.reversed[0])) ||
            (x+1==width && !preserve_side(source,sides[1],b,patch.edges[1],patch.reversed[1])) ||
            (y+1==height && !preserve_side(source,sides[2],a,patch.edges[2],patch.reversed[2])) ||
            (x==0 && !preserve_side(source,sides[3],b,patch.edges[3],patch.reversed[3]))) return false;
        if (y>0) {
            const auto& neighbor=patches[(y-1)*width+x];
            patch.edges[0]=neighbor.edges[2];
            patch.reversed[0]=!neighbor.reversed[2];
        }
        if (x>0) {
            const auto& neighbor=patches[y*width+x-1];
            patch.edges[3]=neighbor.edges[1];
            patch.reversed[3]=!neighbor.reversed[1];
        }
        std::unique_ptr<ON_Surface> piece(surface.DuplicateSurface());
        if (!piece || !piece->Trim(0,a) || !piece->Trim(1,b)) return false;
        int vertices[4]={-1,-1,-1,-1};
        if (!assign_vertices(target,patch.edges,patch.reversed,vertices)) return false;
        auto* added=target.NewFace(piece.get(),vertices,patch.edges,patch.reversed);
        if (!added) {
            for (int i=0;i<target.m_S.Count();++i)
                if (target.m_S[i]==piece.get()) { piece.release(); break; }
            return false;
        }
        piece.release();
        patch.face=added->m_face_index;
        added->m_bRev=face.m_bRev;
        added->m_face_uuid=(x==0 && y==0)?face.m_face_uuid:ON_nil_uuid;
        added->SetMaterialChannelIndex(face.MaterialChannelIndex());
        added->SetPerFaceColor(face.PerFaceColor());
        added->CopyUserData(face);
    }
    return copy_inner_loops(target,source,face,outer,u,v,patches);
}

std::unique_ptr<ON_Brep> prepare_edges(const ON_Brep& source,unsigned flags,double angle,bool& ok) {
    ok=true;
    std::map<int,std::vector<ON_3dPoint>> edges;
    for(int i=0;i<source.m_F.Count();++i) {
        const auto& face=source.m_F[i];
        const auto* surface=face.SurfaceOf();
        if(!surface){ok=false;return {};}
        const auto u=discontinuities(*surface,0,flags,angle),v=discontinuities(*surface,1,flags,angle);
        if(u.size()==2 && v.size()==2)continue;
        Sides sides;
        int outer=-1;
        if(!face_boundary(source,face,sides,outer))continue;
        for(int k=0;k<4;++k) {
            const auto& varying=k%2?v:u;
            if(varying.size()<=2)continue;
            const double fixed=k==0?v.front():k==1?u.back():k==2?v.back():u.front();
            for(auto& segment:sides[k])if(source.m_E[segment.edge].m_ti.Count()>1) {
                for(size_t j=1;j+1<varying.size();++j) {
                    const double t=varying[j];
                    if(segment.span.Includes(t,true) && !same_parameter(segment.span.Min(),t) &&
                       !same_parameter(segment.span.Max(),t))
                        edges[segment.edge].push_back(k%2?surface->PointAt(fixed,t):surface->PointAt(t,fixed));
                }
            }
        }
    }
    if(edges.empty())return {};
    auto result=std::make_unique<ON_Brep>(source);
    ok=segment_crease_edges(*result,source,edges);
    if (!ok) return {};
    return result;
}
}

int divide_creases(const ON_Brep& input,unsigned flags,double angle,std::unique_ptr<ON_Brep>& replacement) {
    if (flags>3 || !std::isfinite(angle) || angle<=0 || angle>=ON_PI || !input.IsValid()) return -1;
    bool preparedOK;
    // Segment each shared edge once, including all trims on neighboring faces.
    auto prepared=prepare_edges(input,flags,angle,preparedOK);
    if(!preparedOK)return -2;
    const auto& source=prepared?*prepared:input;
    std::vector<int> replaced;
    for (int i=0;i<source.m_F.Count();++i) {
        const auto& face=source.m_F[i];
        const auto* surface=face.SurfaceOf();
        if (!surface) return -1;
        const auto u=discontinuities(*surface,0,flags,angle),v=discontinuities(*surface,1,flags,angle);
        if (u.size()==2 && v.size()==2) continue;
        if (!replacement) replacement=std::make_unique<ON_Brep>(source);
        if (!divide_face(*replacement,source,face,u,v)) {
            replacement.reset();
            return -2;
        }
        replaced.push_back(face.m_face_index);
    }
    if (!replacement) return 0;
    for (int i:replaced) replacement->DeleteFace(replacement->m_F[i],true);
    replacement->Compact();
    replacement->SetTolerancesBoxesAndFlags(true);
    // Reclassify existing trims now that their final incident faces are known.
    replacement->SetTrimTypeFlags(false);
    if (!replacement->IsValid() || replacement->IsSolid()!=source.IsSolid()) {
        replacement.reset();
        return -3;
    }
    return int(replaced.size());
}

extern "C" int divide_surface_creases(const void* input,unsigned flags,double angle,void** output) {
    *output=nullptr;
    const auto* object=static_cast<const ON_Object*>(input);
    const auto* brep=ON_Brep::Cast(object);
    std::unique_ptr<ON_Brep> converted;
    if (!brep) {
        const auto* surface=ON_Surface::Cast(object);
        if (!surface) return -1;
        converted.reset(surface->BrepForm());
        if (!converted) return -1;
        brep=converted.get();
    }
    std::unique_ptr<ON_Brep> result;
    const int status=divide_creases(*brep,flags,angle,result);
    if (result) {
        if (converted) result->CopyUserData(*object);
        *output=result.release();
    }
    return status;
}
