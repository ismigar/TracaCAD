#include "opennurbs.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <map>
#include <memory>
#include <set>
#include <vector>

namespace {
constexpr int max_cells=65536;
constexpr int max_trims=2048;
constexpr int max_pieces=1024;
constexpr double uv_tolerance=1e-10;

struct OriginalSegment {
    ON_2dPoint a,b;
    int edge, vertexA, vertexB;
};

struct LoopEdge {
    int a,b,neighbor,direction;
};

using Key=std::pair<int,int>;
struct Grid {
    std::vector<double> u,v;
    int width=0, height=0;
    int node(int x,int y) const { return y*(width+1)+x; }
    ON_2dPoint uv(int id) const { return ON_2dPoint(u.at(id%(width+1)),v.at(id/(width+1))); }
    int node(ON_2dPoint uv) const {
        const auto find=[](const auto& values,double value) {
            const auto it=std::lower_bound(values.begin(),values.end(),value-uv_tolerance);
            return it==values.end() || std::abs(*it-value)>uv_tolerance ? -1 : int(it-values.begin());
        };
        const int x=find(u,uv.x),y=find(v,uv.y);
        return x<0 || y<0 ? -1 : node(x,y);
    }
};
Key key(int a,int b) { return std::minmax(a,b); }

bool collect_segments(const ON_Brep& source,const ON_BrepFace& face,Grid& grid,
                      std::vector<OriginalSegment>& boundary,std::vector<OriginalSegment>& holes) {
    for(int i=0;i<face.m_li.Count();++i) {
        const auto& loop=source.m_L[face.m_li[i]];
        const bool exterior=loop.m_type==ON_BrepLoop::outer;
        if (exterior ? !source.LoopIsSurfaceBoundary(loop.m_loop_index) : loop.m_type!=ON_BrepLoop::inner)
            return false;
        for(int j=0;j<loop.m_ti.Count();++j) {
            const auto& trim=source.m_T[loop.m_ti[j]];
            if (boundary.size()+holes.size()>=max_trims || trim.m_ei<0 ||
                trim.m_vi[0]<0 || trim.m_vi[1]<0 || !trim.IsLinear(uv_tolerance)) return false;
            const auto start=trim.PointAtStart(),end=trim.PointAtEnd();
            if (!start.IsValid() || !end.IsValid()) return false;
            const bool vertical=std::abs(start.x-end.x)<=uv_tolerance;
            const bool horizontal=std::abs(start.y-end.y)<=uv_tolerance;
            if (vertical==horizontal) return false;
            const ON_2dPoint a(start.x,start.y),b(vertical?start.x:end.x,horizontal?start.y:end.y);
            (exterior?boundary:holes).push_back({a,b,trim.m_ei,trim.m_vi[0],trim.m_vi[1]});
            grid.u.insert(grid.u.end(),{a.x,b.x});
            grid.v.insert(grid.v.end(),{a.y,b.y});
        }
    }
    return !boundary.empty() && !holes.empty();
}

void order_coordinates(std::vector<double>& values) {
    std::sort(values.begin(),values.end());
    values.erase(std::unique(values.begin(),values.end(),
        [](double a,double b){return std::abs(a-b)<=uv_tolerance;}),values.end());
}

std::vector<int> split_regions(Grid& grid,const std::vector<double>& cutsU,const std::vector<double>& cutsV,
                               const std::vector<OriginalSegment>& holes,int& count) {
    order_coordinates(grid.u);
    order_coordinates(grid.v);
    grid.width=int(grid.u.size())-1;
    grid.height=int(grid.v.size())-1;
    const int w=grid.width,h=grid.height;
    if (w<=0 || h<=0 || w>max_cells/h) return {};
    std::vector<int> tiles(w*h,-1), regions(w*h,-1), columns(w);
    for(int i=0;i<w;++i)
        columns[i]=int(std::upper_bound(cutsU.begin(),cutsU.end(),(grid.u[i]+grid.u[i+1])/2)-cutsU.begin())-1;
    for(int y=0;y<h;++y) {
        const double v=(grid.v[y]+grid.v[y+1])/2;
        const int row=int(std::upper_bound(cutsV.begin(),cutsV.end(),v)-cutsV.begin())-1;
        std::vector<double> crossings;
        for(const auto& edge:holes) {
            if (edge.a.x==edge.b.x && std::min(edge.a.y,edge.b.y)<v && v<std::max(edge.a.y,edge.b.y))
                crossings.push_back(edge.a.x);
        }
        std::sort(crossings.begin(),crossings.end());
        if (crossings.size()%2) return {};
        size_t next=0;
        for(int x=0;x<w;++x) {
            while (next<crossings.size() && crossings[next]<(grid.u[x]+grid.u[x+1])/2) ++next;
            if (next%2==0) tiles[y*w+x]=int(cutsU.size()-1)*row+columns[x];
        }
    }
    for(int seed=0;seed<w*h;++seed) {
        if (tiles[seed]<0 || regions[seed]>=0) continue;
        if (count>=max_pieces) return {};
        const int id=count++,tile=tiles[seed];
        std::vector<int> pending{seed};
        regions[seed]=id;
        while(!pending.empty()) {
            const int cell=pending.back(),x=cell%w,y=cell/w;
            pending.pop_back();
            const int neighbors[4]={x>0?cell-1:-1,x+1<w?cell+1:-1,y>0?cell-w:-1,y+1<h?cell+w:-1};
            for(int n:neighbors) {
                if (n>=0 && tiles[n]==tile && regions[n]<0) {
                    regions[n]=id;
                    pending.push_back(n);
                }
            }
        }
    }
    return regions;
}

std::vector<std::vector<LoopEdge>> boundaries(const Grid& grid,const std::vector<int>& regions,int count) {
    std::vector<std::vector<LoopEdge>> result(count);
    const int w=grid.width,h=grid.height;
    for(int y=0;y<h;++y) for(int x=0;x<w;++x) {
        const int i=y*w+x,id=regions[i];
        if (id<0) continue;
        const int v[]={grid.node(x,y),grid.node(x+1,y),grid.node(x+1,y+1),grid.node(x,y+1)};
        const int next[]={y>0?regions[i-w]:-1,x+1<w?regions[i+1]:-1,
            y+1<h?regions[i+w]:-1,x>0?regions[i-1]:-1};
        for(int k=0;k<4;++k)
            if(next[k]!=id)result[id].push_back({v[k],v[(k+1)%4],next[k],k});
    }
    return result;
}

bool link_loops(const std::vector<LoopEdge>& edges,const std::set<int>& preserve,
                std::vector<std::vector<LoopEdge>>& loops) {
    std::map<int,int> outgoing;
    for(int i=0;i<int(edges.size());++i)
        if (!outgoing.emplace(edges[i].a,i).second) return false;
    std::vector<bool> used(edges.size());
    for(int start=0;start<int(edges.size());++start) {
        if (used[start]) continue;
        std::vector<LoopEdge> loop;
        int i=start;
        do {
            if (used[i]) return false;
            used[i]=true;
            const auto edge=edges[i];
            if (!loop.empty() && loop.back().direction==edge.direction &&
                loop.back().neighbor==edge.neighbor && !preserve.count(edge.a)) loop.back().b=edge.b;
            else loop.push_back(edge);
            const auto next=outgoing.find(edge.b);
            if(next==outgoing.end())return false;
            i=next->second;
        } while(i!=start);
        if (loop.size()>1 && loop.front().direction==loop.back().direction &&
            loop.front().neighbor==loop.back().neighbor && !preserve.count(loop.front().a)) {
            loop.front().a=loop.back().a;
            loop.pop_back();
        }
        if (loop.size()<4) return false;
        loops.push_back(std::move(loop));
    }
    return !loops.empty();
}

struct StoredEdge { int index; bool reversed; };
struct RebuildFace {
    ON_Brep& target;
    const ON_Surface& surface;
    const Grid& grid;
    std::map<Key,StoredEdge> edges;
    std::map<int,int> vertices;
    std::set<int> reused;

    int vertex(int id) {
        const auto existing=vertices.find(id);
        if(existing!=vertices.end())return existing->second;
        const auto p=grid.uv(id);
        const int i=target.NewVertex(surface.PointAt(p.x,p.y),0.0).m_vertex_index;
        vertices.emplace(id,i);
        return i;
    }
    StoredEdge edge(int a,int b) {
        const auto pair=key(a,b);
        const auto existing=edges.find(pair);
        if(existing!=edges.end()) {
            reused.insert(existing->second.index);
            return {existing->second.index,existing->second.reversed!=(a!=pair.first)};
        }
        const auto p=grid.uv(a),q=grid.uv(b);
        const int d=p.x==q.x ? 1 : 0;
        const double x=d?p.y:p.x,y=d?q.y:q.x;
        std::unique_ptr<ON_Curve> geom(surface.IsoCurve(d,d?p.x:p.y));
        if(!geom || !geom->Trim(ON_Interval(std::min(x,y),std::max(x,y))) ||
            (x>y && !geom->Reverse())) return {-1,false};
        const int s=vertex(a),t=vertex(b),curve=target.AddEdgeCurve(geom.release());
        const int id=target.NewEdge(target.m_V[s],target.m_V[t],curve,nullptr,0.0).m_edge_index;
        edges.emplace(pair,StoredEdge{id,a!=pair.first});
        return {id,false};
    }
};

bool write_patch(RebuildFace& builder,const ON_BrepFace& face,
                 const std::vector<std::vector<LoopEdge>>& loops,bool first) {
    ON_BoundingBox box;
    int outer=-1;
    for(int i=0;i<int(loops.size());++i) {
        double area=0.0;
        const auto origin=builder.grid.uv(loops[i].front().a);
        for(const auto& e:loops[i]) {
            const auto a=builder.grid.uv(e.a),b=builder.grid.uv(e.b);
            area+=(a.x-origin.x)*(b.y-origin.y)-(a.y-origin.y)*(b.x-origin.x);
            box.Set(ON_3dPoint(a.x,a.y,0),true);
        }
        if(std::abs(area)<=uv_tolerance)return false;
        if(area>0) {
            if(outer>=0)return false;
            outer=i;
        }
    }
    if(outer<0)return false;
    std::unique_ptr<ON_Surface> patch(builder.surface.DuplicateSurface());
    if(!patch || !patch->Trim(0,ON_Interval(box.m_min.x,box.m_max.x)) ||
        !patch->Trim(1,ON_Interval(box.m_min.y,box.m_max.y)))return false;
    auto& target=builder.target;
    const int si=target.AddSurface(patch.release());
    if(si<0)return false;
    auto& added=target.NewFace(si);
    added.m_bRev=face.m_bRev;
    added.m_face_uuid=first?face.m_face_uuid:ON_nil_uuid;
    added.SetMaterialChannelIndex(face.MaterialChannelIndex());
    added.SetPerFaceColor(face.PerFaceColor());
    added.CopyUserData(face);
    const int fi=added.m_face_index;
    for(int i=0;i<int(loops.size());++i) {
        const int li=target.NewLoop(i==outer?ON_BrepLoop::outer:ON_BrepLoop::inner,target.m_F[fi]).m_loop_index;
        for(const auto& e:loops[i]) {
            const auto topology=builder.edge(e.a,e.b);
            if(topology.index<0)return false;
            const auto a=builder.grid.uv(e.a),b=builder.grid.uv(e.b);
            const int c2=target.AddTrimCurve(new ON_LineCurve(a,b));
            auto& trim=target.NewTrim(target.m_E[topology.index],topology.reversed,target.m_L[li],c2);
            trim.m_tolerance[0]=trim.m_tolerance[1]=0;
            trim.m_type=ON_BrepTrim::unknown;
        }
    }
    return true;
}
}

bool divide_rectilinear_trimmed_face(ON_Brep& target,const ON_Brep& source,const ON_BrepFace& face,
                                   const std::vector<double>& u,const std::vector<double>& v) {
    Grid grid{u,v};
    std::vector<OriginalSegment> outside,holes;
    if(!collect_segments(source,face,grid,outside,holes)) return false;
    int count=0;
    const auto regions=split_regions(grid,u,v,holes,count);
    if(regions.empty() || !count)return false;
    RebuildFace builder{target,*face.SurfaceOf(),grid,{},{},{}};
    std::set<int> preserve;
    for(const auto* group:{&outside,&holes}) for(const auto& segment:*group) {
        const int a=grid.node(segment.a),b=grid.node(segment.b);
        if(a<0 || b<0 || a==b)return false;
        preserve.insert(a);
        preserve.insert(b);
        builder.vertices.emplace(a,segment.vertexA);
        builder.vertices.emplace(b,segment.vertexB);
        const auto canonical=key(a,b);
        const int start=source.m_E[segment.edge].m_vi[0];
        const bool reversed=(canonical.first==a?segment.vertexA:segment.vertexB)!=start;
        builder.edges.emplace(canonical,StoredEdge{segment.edge,reversed});
    }
    bool first=true;
    for(const auto& entries:boundaries(grid,regions,count)) {
        std::vector<std::vector<LoopEdge>> loops;
        if(!link_loops(entries,preserve,loops) || !write_patch(builder,face,loops,first))return false;
        first=false;
    }
    for(const auto& segment:outside) {
        if (source.m_E[segment.edge].m_ti.Count()>1 && !builder.reused.count(segment.edge)) return false;
    }
    for(const auto& segment:holes) {
        if (source.m_E[segment.edge].m_ti.Count()>1 && !builder.reused.count(segment.edge)) return false;
    }
    return true;
}
