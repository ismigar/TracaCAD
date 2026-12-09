#include "opennurbs.h"
#include <algorithm>
#include <cmath>
#include <map>
#include <memory>
#include <vector>

namespace {
template<class Evaluate>
bool closest(const ON_Curve& curve,const ON_3dPoint& point,double tolerance,const Evaluate& pointAt,double& parameter) {
    const auto span=curve.Domain();
    const int count=curve.SpanCount();
    if(count<=0||count>1024)return false;
    std::vector<double> knots(count+1);
    if(!curve.GetSpanVector(knots.data()))return false;
    auto distance=[&](double t){return pointAt(t).DistanceTo(point);};
    double best=ON_DBL_MAX, lo=span.Min(),hi=span.Max();
    for(int i=1;i<=count;++i) {
        const double a=knots[i-1],z=knots[i],step=(z-a)/16;
        for(int j=0;j<=16;++j) {
            const double t=j==16?z:a+j*step, value=distance(t);
            if(value<best) {
                best=value;parameter=t;
                lo=std::max(a,t-step);hi=std::min(z,t+step);
            }
        }
    }
    constexpr double ratio=0.6180339887498948482;
    double x=hi-ratio*(hi-lo),y=lo+ratio*(hi-lo),dx=distance(x),dy=distance(y);
    for(int i=0;i<60;++i) {
        if(dx<dy) {hi=y;y=x;dy=dx;x=hi-ratio*(hi-lo);dx=distance(x);}
        else {lo=x;x=y;dx=dy;y=lo+ratio*(hi-lo);dy=distance(y);}
    }
    const double mid=lo+(hi-lo)/2,d=distance(mid);
    if(d<best){best=d;parameter=mid;}
    return best<=tolerance;
}

bool replace_trim(ON_Brep& target,const ON_Brep& source,int ti,
                  const std::vector<int>& edges,const std::vector<ON_3dPoint>& cuts,double tolerance) {
    const auto& original=source.m_T[ti];
    const auto& surface=*original.Face()->SurfaceOf();
    const int li=original.m_li;
    auto uvPoint=[&](double t) {
        const auto p=original.PointAt(t);
        return surface.PointAt(p.x,p.y);
    };
    const auto range=original.Domain();
    std::vector<double> trimCuts{range.Min()};
    for(size_t i=0;i<cuts.size();++i) {
        const auto& point=cuts[original.m_bRev3d?cuts.size()-i-1:i];
        double t;
        if(!closest(original,point,tolerance,uvPoint,t)||t<=trimCuts.back()||t>=range.Max())return false;
        trimCuts.push_back(t);
    }
    trimCuts.push_back(range.Max());
    const int count=int(edges.size());
    std::vector<int> replacements;
    auto& order=target.m_L[li].m_ti;
    int slot=0;
    while(slot<order.Count() && order[slot]!=ti)++slot;
    if(slot==order.Count())return false;
    for(int i=0;i<count;++i) {
        const int edge=edges[original.m_bRev3d?count-i-1:i];
        std::unique_ptr<ON_Curve> curve(original.DuplicateCurve());
        if(!curve||!curve->Trim(ON_Interval(trimCuts[i],trimCuts[i+1])))return false;
        const int c2=target.AddTrimCurve(curve.release());
        auto& next=target.NewTrim(target.m_E[edge],original.m_bRev3d,target.m_L[li],c2);
        next.m_tolerance[0]=original.m_tolerance[0];
        next.m_tolerance[1]=original.m_tolerance[1];
        next.m_type=ON_BrepTrim::unknown;
        next.CopyUserData(original);
        replacements.push_back(next.m_trim_index);
    }
    // NewTrim appends to the loop. Insert the replacement trims at the original position.
    order.SetCount(order.Count()-count);
    target.DeleteTrim(target.m_T[ti],false);
    for(int id:replacements)order.Insert(slot++,id);
    return true;
}

bool segment(ON_Brep& target,const ON_Brep& source,int ei,const std::vector<ON_3dPoint>& points) {
    const auto& original=source.m_E[ei];
    const auto domain=original.Domain();
    const double tolerance=std::max(1e-8,original.m_tolerance);
    std::vector<double> hits;
    for(const auto& p:points) {
        double t;
        if(!closest(original,p,tolerance,[&](double x){return original.PointAt(x);},t))return false;
        if(domain.Min()+domain.Length()*1e-9<t && t<domain.Max()-domain.Length()*1e-9)hits.push_back(t);
    }
    std::sort(hits.begin(),hits.end());
    hits.erase(std::unique(hits.begin(),hits.end(),[&](double a,double b){
        return std::abs(a-b)<=1e-9*domain.Length();
    }),hits.end());
    if(hits.empty())return true;
    std::vector<int> vertices{original.m_vi[0]},edges;
    std::vector<ON_3dPoint> cuts;
    for(double t:hits) {
        cuts.push_back(original.PointAt(t));
        vertices.push_back(target.NewVertex(cuts.back(),tolerance).m_vertex_index);
    }
    vertices.push_back(original.m_vi[1]);
    hits.insert(hits.begin(),domain.Min());
    hits.push_back(domain.Max());
    for(size_t i=1;i<hits.size();++i){
        std::unique_ptr<ON_Curve> part(original.DuplicateCurve());
        if(!part || !part->Trim(ON_Interval(hits[i-1],hits[i])))return false;
        const int c3=target.AddEdgeCurve(part.release());
        auto& edge=target.NewEdge(target.m_V[vertices[i-1]],target.m_V[vertices[i]],c3,nullptr,tolerance);
        edge.CopyUserData(original);
        edges.push_back(edge.m_edge_index);
    }
    for(int i=0;i<original.m_ti.Count();++i)
        if(!replace_trim(target,source,original.m_ti[i],edges,cuts,tolerance))return false;
    if(target.m_E[ei].m_ti.Count())return false;
    target.DeleteEdge(target.m_E[ei],false);
    return true;
}
}

bool segment_crease_edges(ON_Brep& result,const ON_Brep& source,
                          const std::map<int,std::vector<ON_3dPoint>>& edges) {
    for(const auto& [id,points]:edges)if(!segment(result,source,id,points))return false;
    result.Compact();
    result.SetTolerancesBoxesAndFlags(true);
    return result.IsValid();
}
