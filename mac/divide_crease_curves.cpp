#include "opennurbs.h"
#include <algorithm>
#include <cmath>
#include <array>
#include <limits>
#include <map>
#include <memory>
#include <set>
#include <vector>

namespace {
enum class CutStatus { ok, coincident, unsupported };

CutStatus find_uv_crossings(const ON_Curve& curve,int coordinate,double level,std::vector<double>& roots) {
    if(coordinate<0 || coordinate>1 || !std::isfinite(level))return CutStatus::unsupported;
    ON_NurbsCurve nurbs;
    const int form=curve.GetNurbForm(nurbs);
    if(!form || nurbs.Order()>32 || nurbs.SpanCount()>1024)return CutStatus::unsupported;
    const auto domain=nurbs.Domain();
    if(!domain.IsIncreasing())return CutStatus::unsupported;
    const double parameterBand=std::max(1e-12*domain.Length(),
        64*std::numeric_limits<double>::epsilon()*std::max(std::abs(domain[0]),std::abs(domain[1])));
    std::vector<double> found;
    unsigned work=0;
    for(int span=0;span<=nurbs.CVCount()-nurbs.Order();++span){
        const int knot=span+nurbs.Order()-2;
        const double a=nurbs.Knot(knot),b=nurbs.Knot(knot+1);
        if(!(b>a))continue;
        ON_BezierCurve bezier;
        if(!nurbs.ConvertSpanToBezier(span,bezier))return CutStatus::unsupported;
        std::vector<double> signedDistance;
        double scale=1;
        for(int i=0;i<bezier.CVCount();++i){
            ON_4dPoint v;
            if(!bezier.GetCV(i,v) || !(v.w>0))return CutStatus::unsupported;
            const double xy=coordinate==0?v.x:v.y;
            signedDistance.push_back(xy-level*v.w);
            scale=std::max({scale,std::abs(xy),std::abs(level*v.w)});
        }
        const double tiny=scale*32*std::numeric_limits<double>::epsilon();
        if(std::all_of(signedDistance.begin(),signedDistance.end(),[&](double v){return std::abs(v)<=tiny;}))
            return CutStatus::coincident;
        const auto isolate=[&](auto&& self,std::vector<double> values,double lo,double hi)->bool{
            if(++work>8192)return false;
            if(std::abs(values.front())<=tiny)found.push_back(lo);
            if(std::abs(values.back())<=tiny)found.push_back(hi);
            int sign=0,changes=0;
            for(double value:values){
                const int next=value>tiny?1:value<-tiny?-1:0;
                if(!next)continue;
                if(sign && sign!=next)++changes;
                sign=next;
            }
            if(!changes)return true;
            const double mid=lo+(hi-lo)/2;
            if(hi-lo<=parameterBand || !(lo<mid && mid<hi)){
                found.push_back(mid);
                return true;
            }
            const size_t n=values.size();
            std::vector<double> left(n),right(n);
            left[0]=values.front();
            right.back()=values.back();
            for(size_t d=1;d<n;++d){
                for(size_t i=0;i<n-d;++i) values[i]=(values[i]+values[i+1])/2;
                left[d]=values[0];
                right[n-d-1]=values[n-d-1];
            }
            return self(self,std::move(left),lo,mid) &&
                self(self,std::move(right),mid,hi);
        };
        if(!isolate(isolate,std::move(signedDistance),a,b))return CutStatus::unsupported;
    }
    std::sort(found.begin(),found.end());
    for(size_t i=0;i<found.size();){
        size_t end=i+1;
        while(end<found.size() && found[end]-found[i]<=4*parameterBand)++end;
        const double t=found[i]+(found[end-1]-found[i])/2;
        double parameter=t;
        if(form==2 && !curve.GetCurveParameterFromNurbFormParameter(t,&parameter))return CutStatus::unsupported;
        roots.push_back(parameter);
        i=end;
    }
    return CutStatus::ok;
}

struct Segment {
    int a=-1,b=-1;
    int source=-1;
    ON_Interval span;
};

using Ring = std::vector<Segment>;

bool near(double a,double b,double tol) {return std::abs(a-b)<=tol;}

struct UvNodes {
    double tolerance;
    std::vector<ON_2dPoint> values;

    int node(double x,double y) {
        if(!std::isfinite(x) || !std::isfinite(y))return -1;
        for(int i=0;i<int(values.size());++i)
            if(near(values[i].x,x,tolerance)&&near(values[i].y,y,tolerance))return i;
        if(values.size()>=4096)return -1;
        values.emplace_back(x,y);
        return int(values.size())-1;
    }
};

struct SourceFace {
    const ON_Brep& brep;
    const ON_BrepFace& face;
    std::vector<int> outside,holes;
};

bool read_source(SourceFace& source) {
    for(int i=0;i<source.face.m_li.Count();++i) {
        const auto& loop=source.brep.m_L[source.face.m_li[i]];
        const bool exterior=loop.m_type==ON_BrepLoop::outer;
        if(exterior ? !source.brep.LoopIsSurfaceBoundary(loop.m_loop_index) : loop.m_type!=ON_BrepLoop::inner)
            return false;
        for(int j=0;j<loop.m_ti.Count();++j) {
            const int trim=loop.m_ti[j];
            if(source.brep.m_T[trim].m_ei<0 ||
                source.outside.size()+source.holes.size()>=1024)return false;
            (exterior?source.outside:source.holes).push_back(trim);
        }
    }
    return !source.outside.empty();
}

int patch_index(const std::vector<double>& cuts,double value,double tolerance) {
    auto it=std::upper_bound(cuts.begin(),cuts.end(),value);
    if(it==cuts.begin()||it==cuts.end()||near(*it,value,tolerance)||near(*(it-1),value,tolerance))return -1;
    return int(it-cuts.begin())-1;
}

bool split_into_patches(const SourceFace& source,const std::vector<double>& u,const std::vector<double>& v,
                        UvNodes& nodes,std::vector<Ring>& patches) {
    for(int ti:source.holes) {
        const auto& trim=source.brep.m_T[ti];
        const auto span=trim.Domain();
        std::vector<double> parts{span[0],span[1]};
        for(int d=0;d<2;++d) {
            const auto& cuts=d==0?u:v;
            const auto box=trim.BoundingBox();
            if(!box.IsValid())return false;
            for(size_t i=1;i+1<cuts.size();++i) if(box.m_min[d]<=cuts[i]+nodes.tolerance && cuts[i]-nodes.tolerance<=box.m_max[d]) {
                if(find_uv_crossings(trim,d,cuts[i],parts)!=CutStatus::ok)return false;
            }
        }
        // A joined trim can contain geometric corners even if it is stored as one edge.
        double corner=span.Min(),next=corner;
        int hint=0;
        while(trim.GetNextDiscontinuity(ON::continuity::G1_continuous,corner,span.Max(),&next,&hint)) {
            if(!(corner<next && next<span.Max()))break;
            parts.push_back(next);
            if(parts.size()>1024)return false;
            corner=next;
        }
        std::sort(parts.begin(),parts.end());
        const double eps=std::max(1e-10*span.Length(),1e-13);
        parts.erase(std::unique(parts.begin(),parts.end(),[eps](double a,double b){return near(a,b,eps);}),parts.end());
        if(parts.size()>1024 || parts.size()<2)return false;
        parts.front()=span[0];
        parts.back()=span[1];
        for(size_t i=1;i<parts.size();++i) {
            const ON_Interval sub(parts[i-1],parts[i]);
            const auto middle=trim.PointAt(sub.Mid()),a=trim.PointAt(sub[0]),b=trim.PointAt(sub[1]);
            const int x=patch_index(u,middle.x,nodes.tolerance),y=patch_index(v,middle.y,nodes.tolerance);
            const int start=nodes.node(a.x,a.y),end=nodes.node(b.x,b.y);
            if(x<0 || y<0 || start<0 || end<0 || (start==end && (parts.size()!=2 || !trim.IsClosed())))return false;
            patches.at(size_t(y)*(u.size()-1)+x).push_back({start,end,ti,sub});
        }
    }
    return true;
}

bool horizontal_ray(const ON_Curve& curve,const ON_2dPoint& point,double tolerance,int& crossing) {
    const auto box=curve.BoundingBox();
    if(!box.IsValid())return false;
    if(box.m_max.x<=point.x+tolerance || point.y<box.m_min.y-tolerance || point.y>box.m_max.y+tolerance)return true;
    std::vector<double> roots;
    const auto status=find_uv_crossings(curve,1,point.y,roots);
    if(status==CutStatus::coincident)return true;
    if(status!=CutStatus::ok)return false;
    const auto span=curve.Domain();
    for(size_t i=0;i<roots.size();++i) {
        const double t=roots[i];
        if(curve.PointAt(t).x<=point.x+tolerance)continue;
        // A vertex belongs to the branch that goes above the ray, regardless of curve direction.
        const bool lower=t>span.Min()+span.Length()*1e-9 &&
            curve.PointAt((t+(i>0?roots[i-1]:span.Min()))/2).y>point.y;
        const bool upper=t<span.Max()-span.Length()*1e-9 &&
            curve.PointAt((t+(i+1<roots.size()?roots[i+1]:span.Max()))/2).y>point.y;
        if(lower!=upper)++crossing;
    }
    return true;
}

bool close_patches(const SourceFace& source,const std::vector<double>& u,const std::vector<double>& v,
                   UvNodes& nodes,std::vector<Ring>& patches) {
    const size_t width=u.size()-1,height=v.size()-1;
    for(size_t y=0;y<height;++y)for(size_t x=0;x<width;++x) {
        const int corners[4]={nodes.node(u[x],v[y]),nodes.node(u[x+1],v[y]),
            nodes.node(u[x+1],v[y+1]),nodes.node(u[x],v[y+1])};
        if(std::any_of(corners,corners+4,[](int i){return i<0;}))return false;
    }
    size_t probes=0;
    for(size_t y=0;y<height;++y)for(size_t x=0;x<width;++x) {
        auto& patch=patches[y*width+x];
        for(int side=0;side<4;++side) {
            const int varying=side%2;
            const double level=side==0?v[y]:side==1?u[x+1]:side==2?v[y+1]:u[x];
            const ON_Interval span=varying?ON_Interval(v[y],v[y+1]):ON_Interval(u[x],u[x+1]);
            std::vector<int> stops;
            for(int i=0;i<int(nodes.values.size());++i) {
                const auto p=nodes.values[i];
                if(near(p[1-varying],level,nodes.tolerance) &&
                    span.Min()-nodes.tolerance<=p[varying] && p[varying]<=span.Max()+nodes.tolerance)
                    stops.push_back(i);
            }
            std::sort(stops.begin(),stops.end(),[&](int a,int b){
                return side<2 ? nodes.values[a][varying]<nodes.values[b][varying]
                    : nodes.values[a][varying]>nodes.values[b][varying];
            });
            for(size_t i=1;i<stops.size();++i) {
                const auto a=nodes.values[stops[i-1]],b=nodes.values[stops[i]];
                const ON_2dPoint center((a.x+b.x)/2,(a.y+b.y)/2);
                int crossing=0;
                for(int ti:source.holes) {
                    if(++probes>262144)return false;
                    if(!horizontal_ray(source.brep.m_T[ti],center,nodes.tolerance,crossing))return false;
                }
                if(crossing%2==0)patch.push_back({stops[i-1],stops[i],-1,ON_Interval(0,1)});
            }
        }
    }
    return true;
}

bool link_loops(const Ring& edges,std::vector<Ring>& loops) {
    std::map<int,int> outgoing;
    for(int i=0;i<int(edges.size());++i)
        if(!outgoing.emplace(edges[i].a,i).second)return false;
    std::vector<bool> used(edges.size());
    for(int k=0;k<int(edges.size());++k) {
        if(used[k])continue;
        Ring loop;
        int i=k;
        do {
            if(used[i])return false;
            used[i]=true;
            const auto& edge=edges[i];
            loop.push_back(edge);
            const auto next=outgoing.find(edge.b);
            if(next==outgoing.end())return false;
            i=next->second;
        } while(i!=k);
        loops.push_back(std::move(loop));
    }
    return true;
}

std::unique_ptr<ON_Curve> duplicate_uv(const ON_Brep& source,const UvNodes& nodes,const Segment& edge) {
    if(edge.source<0)return std::make_unique<ON_LineCurve>(nodes.values[edge.a],nodes.values[edge.b]);
    const auto& trim=source.m_T[edge.source];
    std::unique_ptr<ON_Curve> result(trim.DuplicateCurve());
    if(!result || (result->Domain()!=edge.span && !result->Trim(edge.span)))return {};
    return result;
}

double polygon_area(const SourceFace& source,const UvNodes& nodes,const Ring& loop) {
    const auto origin=nodes.values[loop.front().a];
    double area=0;
    for(const auto& edge:loop) {
        auto a=nodes.values[edge.a];
        const int steps=edge.source<0?1:24;
        for(int i=1;i<=steps;++i) {
            ON_2dPoint b=nodes.values[edge.b];
            if(i<steps) {
                const auto p=source.brep.m_T[edge.source].PointAt(edge.span.ParameterAt(double(i)/steps));
                b=ON_2dPoint(p.x,p.y);
            }
            area+=(a.x-origin.x)*(b.y-origin.y)-(a.y-origin.y)*(b.x-origin.x);
            a=b;
        }
    }
    return area/2;
}

bool contains(const SourceFace& source,const UvNodes& nodes,const Ring& outer,const ON_2dPoint& point,bool& yes) {
    int count=0;
    for(const auto& segment:outer) {
        const auto curve=duplicate_uv(source.brep,nodes,segment);
        if(!curve || !horizontal_ray(*curve,point,nodes.tolerance,count))return false;
    }
    yes=count%2!=0;
    return true;
}

struct ExistingEdge {int id=-1;bool reversed=false;};
struct Builder {
    ON_Brep& target;
    const SourceFace& source;
    const UvNodes& nodes;
    std::map<std::pair<int,int>,ExistingEdge> edges;
    std::map<int,int> vertices;
    std::set<int> reused;
};

int vertex(Builder& b,int index,const ON_Surface& surface) {
    const auto prev=b.vertices.find(index);
    if(prev!=b.vertices.end())return prev->second;
    const auto uv=b.nodes.values[index];
    const int v=b.target.NewVertex(surface.PointAt(uv.x,uv.y),0.0).m_vertex_index;
    b.vertices.emplace(index,v);
    return v;
}

// Keep the source edge curve for split trims. Its 3D and UV parameters need not agree.
bool closest_parameter(const ON_Curve& curve,const ON_3dPoint& point,const ON_Interval& span,
                       double tolerance,double& result) {
    const int count=curve.SpanCount();
    if(count<1 || count>1024 || !span.IsIncreasing())return false;
    std::vector<double> knots(count+1);
    if(!curve.GetSpanVector(knots.data()))return false;
    double best=ON_DBL_MAX, lo=span.Min(),hi=span.Max();
    const auto distance=[&](double t){return curve.PointAt(t).DistanceTo(point);};
    for(int i=0;i<count;++i) {
        const double a=std::max(knots[i],span.Min()),z=std::min(knots[i+1],span.Max());
        if(!(a<z))continue;
        constexpr int subdivisions=16;
        const double step=(z-a)/subdivisions;
        for(int j=0;j<=subdivisions;++j) {
            const double t=j==subdivisions?z:a+j*step, d=distance(t);
            if(d<best) {
                best=d;
                result=t;
                lo=std::max(a,t-step);
                hi=std::min(z,t+step);
            }
        }
    }
    const double ratio=0.6180339887498948482;
    double x=hi-ratio*(hi-lo),y=lo+ratio*(hi-lo),dx=distance(x),dy=distance(y);
    for(int i=0;i<60;++i) {
        if(dx<dy) {hi=y;y=x;dy=dx;x=hi-ratio*(hi-lo);dx=distance(x);}
        else {lo=x;x=y;dx=dy;y=lo+ratio*(hi-lo);dy=distance(y);}
    }
    const double mid=lo+(hi-lo)/2,d=distance(mid);
    if(d<best) {best=d;result=mid;}
    return best<=tolerance;
}

ExistingEdge split_source_edge(Builder& b,const ON_Surface& surface,const Segment& edge) {
    const auto& trim=b.source.brep.m_T[edge.source];
    const auto& original=b.source.brep.m_E[trim.m_ei];
    // Internal trimming curves shared with an unmodified face need a coordinated split.
    if(original.m_ti.Count()!=1)return {};
    const auto open=original.Domain();
    const double tolerance=std::max(1e-8,original.m_tolerance);
    double t[2];
    for(int i=0;i<2;++i) {
        if(edge.span[i]==trim.Domain()[i]) {
            t[i]=open[trim.m_bRev3d?1-i:i];
        } else {
            const auto param=trim.PointAt(edge.span[i]);
            if(!closest_parameter(original,surface.PointAt(param.x,param.y),open,tolerance,t[i]))return {};
        }
    }
    if(t[0]==t[1] || trim.m_bRev3d!=(t[0]>t[1]))return {};
    const ON_Interval segment(std::min(t[0],t[1]),std::max(t[0],t[1]));
    for(int i=1;i<8;++i) {
        const auto uv=trim.PointAt(edge.span.ParameterAt(i/8.0));
        double parameter=0;
        if(!closest_parameter(original,surface.PointAt(uv.x,uv.y),segment,tolerance,parameter))return {};
    }
    std::unique_ptr<ON_Curve> geometry(original.DuplicateCurve());
    if(!geometry || !geometry->Trim(segment) || (trim.m_bRev3d && !geometry->Reverse()))return {};
    const int start=vertex(b,edge.a,surface),end=vertex(b,edge.b,surface);
    const int c3=b.target.AddEdgeCurve(geometry.release());
    auto& newEdge=b.target.NewEdge(b.target.m_V[start],b.target.m_V[end],c3,nullptr,tolerance);
    newEdge.CopyUserData(original);
    return {newEdge.m_edge_index,false};
}

ExistingEdge make_edge(Builder& b,const ON_Surface& surface,const Segment& edge) {
    const auto key=std::minmax(edge.a,edge.b);
    if(edge.source<0) {
        const auto existing=b.edges.find(key);
        if(existing!=b.edges.end()) {
            b.reused.insert(existing->second.id);
            return {existing->second.id,existing->second.reversed!=(edge.a!=key.first)};
        }
    } else {
        const auto& original=b.source.brep.m_T[edge.source];
        if(original.Domain()==edge.span) {
            b.reused.insert(original.m_ei);
            return {original.m_ei,original.m_bRev3d};
        }
        return split_source_edge(b,surface,edge);
    }
    const auto a=b.nodes.values[edge.a],z=b.nodes.values[edge.b];
    const int direction=near(a.x,z.x,b.nodes.tolerance)?1:0;
    if(!near(a[1-direction],z[1-direction],b.nodes.tolerance))return {};
    const double p=a[direction],q=z[direction];
    std::unique_ptr<ON_Curve> geometry(surface.IsoCurve(direction,a[1-direction]));
    if(!geometry || !geometry->Trim(ON_Interval(std::min(p,q),std::max(p,q))) ||
        (p>q && !geometry->Reverse()))return {};
    const int start=vertex(b,edge.a,surface),end=vertex(b,edge.b,surface);
    const int curve=b.target.AddEdgeCurve(geometry.release());
    const int id=b.target.NewEdge(b.target.m_V[start],b.target.m_V[end],curve,nullptr,0).m_edge_index;
    b.edges.emplace(key,ExistingEdge{id,edge.a!=key.first});
    return {id,false};
}

bool add_ring(Builder& b,const ON_Surface& s,const Ring& edges,int face,bool outer) {
    const int loop=b.target.NewLoop(outer?ON_BrepLoop::outer:ON_BrepLoop::inner,b.target.m_F[face]).m_loop_index;
    for(const auto& edge:edges) {
        const auto topology=make_edge(b,s,edge);
        auto trim=duplicate_uv(b.source.brep,b.nodes,edge);
        if(topology.id<0||!trim)return false;
        const int c2=b.target.AddTrimCurve(trim.release());
        auto& added=b.target.NewTrim(b.target.m_E[topology.id],topology.reversed,b.target.m_L[loop],c2);
        added.m_type=ON_BrepTrim::unknown;
        added.m_tolerance[0]=added.m_tolerance[1]=0;
    }
    return true;
}

bool add_patch(Builder& b,const ON_Interval& u,const ON_Interval& v,const std::vector<Ring>& loops,bool& first) {
    std::vector<int> outers,holes;
    for(int i=0;i<int(loops.size());++i) {
        const double area=polygon_area(b.source,b.nodes,loops[i]);
        if(std::abs(area)<=b.nodes.tolerance*b.nodes.tolerance)return false;
        (area>0?outers:holes).push_back(i);
    }
    for(int i:outers) {
        auto const& base=b.source.face;
        std::unique_ptr<ON_Surface> surface(base.SurfaceOf()->DuplicateSurface());
        if(!surface || !surface->Trim(0,u) || !surface->Trim(1,v))return false;
        const int si=b.target.AddSurface(surface.release());
        if(si<0)return false;
        auto& face=b.target.NewFace(si);
        const int fi=face.m_face_index;
        face.m_bRev=base.m_bRev;
        face.m_face_uuid=first?base.m_face_uuid:ON_nil_uuid;
        face.SetMaterialChannelIndex(base.MaterialChannelIndex());
        face.SetPerFaceColor(base.PerFaceColor());
        face.CopyUserData(base);
        first=false;
        if(!add_ring(b,*b.target.m_S[si],loops[i],fi,true))return false;
        for(auto j=holes.begin();j!=holes.end();) {
            bool yes=false;
            if(!contains(b.source,b.nodes,loops[i],b.nodes.values[loops[*j].front().a],yes))return false;
            if(yes) {
                if(!add_ring(b,*b.target.m_S[si],loops[*j],fi,false))return false;
                j=holes.erase(j);
            } else ++j;
        }
    }
    return holes.empty();
}
}

bool divide_curved_trimmed_face(ON_Brep& target,const ON_Brep& source,const ON_BrepFace& face,
                                const std::vector<double>& u,const std::vector<double>& v) {
    SourceFace info{source,face,{},{}};
    if(!read_source(info))return false;
    UvNodes nodes{1e-9*std::max({1.0,u.back()-u.front(),v.back()-v.front()}),{}};
    Builder builder{target,info,nodes,{},{},{}};
    for(const auto* group:{&info.outside,&info.holes})for(int ti:*group) {
        const auto& trim=source.m_T[ti];
        const auto a=trim.PointAtStart(),z=trim.PointAtEnd();
        const int i=nodes.node(a.x,a.y),j=nodes.node(z.x,z.y);
        if(i<0||j<0||(i==j&&!trim.IsClosed()))return false;
        builder.vertices.emplace(i,trim.m_vi[0]);
        builder.vertices.emplace(j,trim.m_vi[1]);
        if(group==&info.outside)builder.edges.emplace(std::minmax(i,j),ExistingEdge{
            trim.m_ei, trim.m_bRev3d!=(i>j),
        });
    }
    const size_t width=u.size()-1,height=v.size()-1;
    std::vector<Ring> patches(width*height);
    if(!split_into_patches(info,u,v,nodes,patches) || !close_patches(info,u,v,nodes,patches))return false;
    bool first=true;
    for(size_t y=0;y<height;++y)for(size_t x=0;x<width;++x) {
        std::vector<Ring> loops;
        if(!link_loops(patches[y*width+x],loops) ||
            !add_patch(builder,ON_Interval(u[x],u[x+1]),ON_Interval(v[y],v[y+1]),loops,first))return false;
    }
    for(const auto* group:{&info.outside,&info.holes})for(int ti:*group) {
        int ei=source.m_T[ti].m_ei;
        if(source.m_E[ei].m_ti.Count()>1 && !builder.reused.count(ei))return false;
    }
    return !first;
}
