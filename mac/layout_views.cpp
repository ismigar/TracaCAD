#include "opennurbs.h"
#include <CommonCrypto/CommonDigest.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <map>
#include <set>
#include <vector>

extern "C" void write_section_boundaries(const ONX_Model*);

namespace {
void json_string(const char* text) {
    std::putchar('"');
    if (text) for (const auto* p=reinterpret_cast<const unsigned char*>(text); *p; ++p) {
        if (*p=='"' || *p=='\\') std::putchar('\\');
        if (*p<32) std::printf("\\u%04x",static_cast<unsigned int>(*p));
        else std::putchar(*p);
    }
    std::putchar('"');
}
void json_id(ON_UUID id) {
    char text[37];
    ON_UuidToString(id,text);
    for (auto& c:text) if (c>='A' && c<='F') c+=32;
    json_string(text);
}
struct Detail {
    const ON_DetailView* view;
    const ON_3dmObjectAttributes* attrs;
};
struct UuidLess {
    bool operator()(const ON_UUID& a,const ON_UUID& b) const { return ON_UuidCompare(a,b)<0; }
};
using HiddenDetails = std::map<ON_UUID,std::vector<ON_UUID>,UuidLess>;
// A rational Bézier span with positive weights stays in the convex hull of
// its Euclidean control points. Bound the paper-space distance to the chord.
bool append_boundary_span(const ON_BezierCurve& span, ON_SimpleArray<ON_3dPoint>& points, int depth) {
    constexpr double tolerance_mm=0.01;
    constexpr int max_points=4097;
    const auto start=span.PointAt(0), end=span.PointAt(1);
    if(!start.IsValid()||!end.IsValid()||points.Count()>=max_points)return false;
    const auto delta=end-start;
    const double length_squared=delta*delta;
    bool flat=true;
    for(int i=0;i<span.Order();i++){
        const double weight=span.Weight(i);
        ON_3dPoint point;
        if(!std::isfinite(weight)||weight<=0||!span.GetCV(i,point)||!point.IsValid())return false;
        const double along=length_squared>0?std::clamp(((point-start)*delta)/length_squared,0.0,1.0):0;
        if(point.DistanceTo(start+along*delta)>tolerance_mm)flat=false;
    }
    if(flat){
        points.Append(end);
        return true;
    }
    ON_BezierCurve left,right;
    return depth<24&&span.Split(0.5,left,right)&&
        append_boundary_span(left,points,depth+1)&&append_boundary_span(right,points,depth+1);
}

bool boundary_points(const ON_NurbsCurve& boundary, ON_SimpleArray<ON_3dPoint>& points) {
    if(boundary.IsPolyline(&points))return true;
    if(!boundary.IsClosed())return false;
    points.SetCount(0);
    points.Append(boundary.PointAtStart());
    const int order=boundary.Order();
    for(int i=0;i<=boundary.CVCount()-order;i++){
        if(boundary.Knot(i+order-2)==boundary.Knot(i+order-1))continue;
        ON_BezierCurve span;
        if(!boundary.ConvertSpanToBezier(i,span)||!append_boundary_span(span,points,0))return false;
    }
    return true;
}

bool emit_detail(const ONX_Model& model, const Detail& detail, const HiddenDetails& hidden, double height, bool comma) {
    const auto& camera=detail.view->m_view.m_vp;
    const auto& boundary=detail.view->m_boundary;
    ON_Xform clip;
    ON_BoundingBox box;
    if (!camera.GetXform(ON::world_cs,ON::clip_cs,clip) ||
        !boundary.GetTightBoundingBox(box) || !box.IsValid() ||
        box.m_max.x<=box.m_min.x || box.m_max.y<=box.m_min.y) return false;
    ON_SimpleArray<ON_3dPoint> points;
    if (!boundary_points(boundary,points)) return false;
    if(points.Count()<3)return false;
    const int count=points.Count()-(points[0].DistanceTo(*points.Last())<1e-8?1:0);
    if (count<3 || count>4096) return false;
    for (int row=0;row<4;row++)for(int col=0;col<4;col++)
        if(!std::isfinite(clip[row][col])) return false;
    if(comma)std::putchar(',');
    std::printf("{\"id\":");
    json_id(detail.attrs->m_uuid);
    std::printf(",\"viewportId\":");
    json_id(camera.ViewportId());
    std::printf(",\"name\":");
    json_string(ON_String(detail.view->m_view.m_name).Array());
    const auto normal=camera.CameraZ();
    const char* projection=camera.IsPerspectiveProjection()?"Perspective":
        (normal-ON_3dVector(0,-1,0)).Length()<1e-8?"Front":
        (normal-ON_3dVector::XAxis).Length()<1e-8?"Right":"Top";
    std::printf(",\"view\":\"%s\",\"rect\":[%.17g,%.17g,%.17g,%.17g],\"boundary\":[",
        projection,
        box.m_min.x,height-box.m_max.y,box.m_max.x,height-box.m_min.y);
    for (int i=0; i<count; i++)
        std::printf("%s[%.17g,%.17g]",i?",":"",points[i].x,height-points[i].y);
    std::printf("],\"camera\":[");
    for (int row=0;row<4;row++)for(int col=0;col<4;col++)
        std::printf("%s%.17g",row||col?",":"",clip[row][col]);
    std::putchar(']');
    double left,right,bottom,top,nearPlane,farPlane;
    const double distance=camera.TargetDistance(true);
    if (camera.IsValidCamera() && camera.GetFrustum(&left,&right,&bottom,&top,&nearPlane,&farPlane) &&
        distance>0 && std::isfinite(distance) && right>left && top>bottom && nearPlane>0) {
        const auto x=camera.CameraX(), y=camera.CameraY(), z=camera.CameraZ();
        const auto center=camera.CameraLocation()-z*distance;
        const bool perspective=camera.IsPerspectiveProjection();
        const double span=(top-bottom)*(perspective?distance/nearPlane:1.0);
        const double fov=perspective?2*std::atan((top-bottom)/(2*nearPlane))*180/ON_PI:36.0;
        if (center.IsValid() && x.IsValid() && y.IsValid() && z.IsValid() && std::isfinite(span) && std::isfinite(fov)) {
            std::printf(",\"pose\":{\"center\":[%.17g,%.17g,%.17g],\"distance\":%.17g,\"axes\":{\"x\":[%.17g,%.17g,%.17g],\"y\":[%.17g,%.17g,%.17g],\"n\":[%.17g,%.17g,%.17g]},\"perspective\":%s,\"span\":%.17g,\"fov\":%.17g,\"shift\":[%.17g,%.17g]}",
                center.x,center.y,center.z,distance,x.x,x.y,x.z,y.x,y.y,y.z,z.x,z.y,z.z,
                perspective?"true":"false",span,fov,(right+left)/(right-left),(top+bottom)/(top-bottom));
        }
    }
    const auto* layer=ON_Layer::FromModelComponentRef(model.LayerFromIndex(detail.attrs->m_layer_index),nullptr);
    const auto weight = detail.attrs->PlotWeightSource()==ON::plot_weight_from_object ?
        detail.attrs->m_plot_weight_mm : layer ? layer->PlotWeight() : 0;
    std::printf(",\"printWidth\":%.17g,\"hidden\":[",std::isfinite(weight)?weight:0);
    std::set<ON_UUID,UuidLess> hiddenObjects;
    for (const auto& viewport:{camera.ViewportId(),detail.attrs->m_uuid}) {
        const auto row=hidden.find(viewport);
        if (row!=hidden.end()) hiddenObjects.insert(row->second.begin(),row->second.end());
    }
    bool first=true;
    for (const auto& id:hiddenObjects) {
        if (!first) std::putchar(',');
        first=false;
        json_id(id);
    }
    std::printf("],\"layers\":[");
    ONX_ModelComponentIterator layers(model,ON_ModelComponent::Type::Layer);
    std::vector<ON_UUID> layerIds;
    first=true;
    for(auto c=layers.FirstComponent();c;c=layers.NextComponent()){
        const auto* l=ON_Layer::Cast(c);
        if(l && !l->PerViewportIsVisible(camera.ViewportId())){
            std::printf("%s%d",first?"":",",l->Index());
            layerIds.push_back(l->Id());
            first=false;
        }
    }
    std::printf("],\"layerIds\":[");
    for (size_t i=0;i<layerIds.size();++i) {
        if (i) std::putchar(',');
        json_id(layerIds[i]);
    }
    std::printf("]}");
    return true;
}
}

extern "C" int read_layout_views(const ONX_Model* model) {
    std::vector<Detail> details;
    HiddenDetails hidden;
    std::map<ON_UUID, ON_UUID, UuidLess> clip_ids;
    std::set<ON_UUID, UuidLess> ambiguous_clip_ids;
    std::vector<std::pair<ON_UUID, const ON_ClippingPlane*>> clipping_settings;
    ONX_ModelComponentIterator objects(*model,ON_ModelComponent::Type::ModelGeometry);
    for(auto c=objects.FirstComponent();c;c=objects.NextComponent()){
        const auto* item=ON_ModelGeometryComponent::Cast(c);
        const auto* view=item?ON_DetailView::Cast(item->Geometry(nullptr)):nullptr;
        const auto* attrs=item?item->Attributes(nullptr):nullptr;
        if(view && attrs)details.push_back({view,attrs});
        const auto* clip = item ? ON_ClippingPlaneSurface::Cast(item->Geometry(nullptr)) : nullptr;
        if (clip) clipping_settings.emplace_back(item->Id(), &clip->m_clipping_plane);
        if (clip && !ON_UuidIsNil(clip->m_clipping_plane.m_plane_id)) {
            const auto id = clip->m_clipping_plane.m_plane_id;
            if (!clip_ids.emplace(id, item->Id()).second) ambiguous_clip_ids.insert(id);
        }
        if (!attrs || attrs->m_space!=ON::model_space || attrs->IsInstanceDefinitionObject()) continue;
        for (int i=0;i<attrs->m_dmref.Count();++i) {
            const auto& ref=attrs->m_dmref[i];
            if (ref.m_display_material_id==ON_DisplayMaterialRef::m_invisible_in_detail_id)
                hidden[ref.m_viewport_id].push_back(attrs->m_uuid);
        }
    }
    bool has_page=false;
    unsigned int skipped=0;
    std::printf("{\"pages\":[");
    const auto& views=model->m_settings.m_views;
    for(int i=0;i<views.Count();i++) {
        const auto& page=views[i];
        if(page.m_view_type!=ON::page_view_type)continue;
        const double width=page.m_page_settings.m_width_mm,height=page.m_page_settings.m_height_mm;
        if(!std::isfinite(width)||!std::isfinite(height)||width<=0||height<=0){skipped++;continue;}
        if(has_page)std::putchar(',');
        has_page=true;
        const auto page_id=page.m_vp.ViewportId();
        std::printf("{\"id\":");json_id(page_id);
        std::printf(",\"name\":");json_string(ON_String(page.m_name).Array());
        std::printf(",\"width\":%.17g,\"height\":%.17g,\"details\":[",width,height);
        bool has_detail=false;
        for (const auto& detail:details)if(detail.attrs->m_viewport_id==page_id){
            if(emit_detail(*model,detail,hidden,height,has_detail))has_detail=true;
            else skipped++;
        }
        std::printf("]}");
    }
    std::printf("],\"skipped\":%u,\"modelViewports\":[",skipped);
    bool comma=false;
    for (int i=0;i<views.Count();++i) {
        const auto& view=views[i];
        const auto& vp=view.m_vp;
        if (view.m_view_type!=ON::model_view_type || ON_UuidIsNil(vp.ViewportId())) continue;
        if (comma) std::putchar(',');
        comma=true;
        std::printf("{\"id\":"); json_id(vp.ViewportId());
        std::printf(",\"name\":"); json_string(ON_String(view.m_name).Array());
        const auto z=vp.CameraZ();
        const char* projection=vp.IsPerspectiveProjection()?"Perspective":
            (z-ON_3dVector::ZAxis).Length()<1e-8?"Top":
            (z+ON_3dVector::YAxis).Length()<1e-8?"Front":
            (z-ON_3dVector::XAxis).Length()<1e-8?"Right":"";
        std::printf(",\"projection\":\"%s\"}",projection);
    }
    std::printf("],\"clippingViewportIds\":{");
    comma=false;
    for (const auto& [id,clip]:clipping_settings) {
        if (comma) std::putchar(',');
        comma=true;
        json_id(id);
        std::printf(":[");
        ON_SimpleArray<ON_UUID> ids;
        clip->m_viewport_ids.GetUuids(ids);
        for (int i=0;i<ids.Count();++i) {
            if (i) std::putchar(',');
            json_id(ids[i]);
        }
        std::putchar(']');
    }
    std::printf("},\"namedViewPlanes\":[");
    const auto& named=model->m_settings.m_named_views;
    comma=false;
    for(int i=0;i<named.Count();i++){
        const auto& view=named[i];
        const auto& p=view.m_cplane.m_plane;
        if(!p.IsValid())continue;
        if(comma)std::putchar(',');
        comma=true;
        std::printf("{\"name\":");json_string(ON_String(view.m_name).Array());
        std::printf(",\"plane\":{\"origin\":[%.17g,%.17g,%.17g],\"x\":[%.17g,%.17g,%.17g],\"y\":[%.17g,%.17g,%.17g],\"n\":[%.17g,%.17g,%.17g]},\"clippingPlanes\":[",
            p.origin.x,p.origin.y,p.origin.z,p.xaxis.x,p.xaxis.y,p.xaxis.z,
            p.yaxis.x,p.yaxis.y,p.yaxis.z,p.zaxis.x,p.zaxis.y,p.zaxis.z);
        for (int j = 0; j < view.m_clipping_planes.Count(); ++j) {
            if (j) std::putchar(',');
            const auto& clip = view.m_clipping_planes[j];
            std::printf("{\"id\":");
            json_id(clip.m_plane_id);
            std::printf(",\"enabled\":%s}", clip.m_bEnabled ? "true" : "false");
        }
        std::printf("]}");
    }
    std::printf("],\"clippingObjectIds\":{");
    comma = false;
    for (const auto& [plane_id, object_id] : clip_ids) {
        if (ambiguous_clip_ids.count(plane_id)) continue;
        if (comma) std::putchar(',');
        comma = true;
        json_id(plane_id);
        std::putchar(':');
        json_id(object_id);
    }
    std::printf("},\"clippingSettings\":{");
    comma = false;
    for (const auto& [id, clip] : clipping_settings) {
        if (comma) std::putchar(',');
        comma = true;
        json_id(id);
        const double depth = clip->Depth();
        std::printf(":{\"depth\":");
        if (clip->DepthEnabled() && std::isfinite(depth) && depth > 0) std::printf("%.17g", depth);
        else std::printf("null");
        std::printf(",\"participation\":");
        if (!clip->ParticipationListsEnabled()) {
            std::printf("null}");
            continue;
        }
        std::printf("{\"exclude\":%s,\"objects\":[", clip->ClipParticipationListsAreExclusionLists() ? "true" : "false");
        ON_SimpleArray<ON_UUID> ids;
        if (const auto* objects = clip->ObjectClipParticipationList()) objects->GetUuids(ids);
        for (int i = 0; i < ids.Count(); ++i) {
            if (i) std::putchar(',');
            json_id(ids[i]);
        }
        std::printf("],\"layers\":[");
        bool comma_layer = false;
        if (const auto* layers = clip->LayerClipParticipationList()) {
            for (int i = 0; i < layers->Count(); ++i) {
                const auto* layer = ON_Layer::FromModelComponentRef(model->LayerFromIndex((*layers)[i]), nullptr);
                if (!layer) continue;
                if (comma_layer) std::putchar(',');
                comma_layer = true;
                json_id(layer->Id());
            }
        }
        std::printf("]}}");
    }
    std::printf("},\"sectionBoundaries\":");
    write_section_boundaries(model);
    std::putchar('}');
    return std::ferror(stdout)?5:0;
}


// Compare equivalent native records after serializing them into a fixed
// archive version. The WebAssembly API does not expose DetailView geometry.
extern "C" int sign_layout_views(const ONX_Model* model) {
    const auto write_hash=[](const ON_Write3dmBufferArchive& archive){
        unsigned char hash[CC_SHA256_DIGEST_LENGTH];
        CC_SHA256(archive.Buffer(),static_cast<CC_LONG>(archive.SizeOfArchive()),hash);
        std::putchar('"');
        for(auto byte:hash)std::printf("%02x",static_cast<unsigned int>(byte));
        std::putchar('"');
    };
    std::printf("{\"pages\":[");
    const auto& views=model->m_settings.m_views;
    bool comma=false;
    for(int i=0;i<views.Count();i++){
        const auto& view=views[i];
        if(view.m_view_type!=ON::page_view_type)continue;
        ON_Write3dmBufferArchive archive(4096,16*1024*1024,80,ON::Version());
        if(!view.Write(archive))return 5;
        if(comma)std::putchar(',');
        comma=true;
        write_hash(archive);
    }
    std::printf("],\"details\":{");
    ONX_ModelComponentIterator objects(*model,ON_ModelComponent::Type::ModelGeometry);
    comma=false;
    for(auto c=objects.FirstComponent();c;c=objects.NextComponent()){
        const auto* item=ON_ModelGeometryComponent::Cast(c);
        const auto* detail=item?ON_DetailView::Cast(item->Geometry(nullptr)):nullptr;
        if(!detail)continue;
        const auto* attrs=item->Attributes(nullptr);
        ON_Write3dmBufferArchive archive(4096,16*1024*1024,80,ON::Version());
        if(!attrs||!archive.WriteObject(*detail)||!archive.WriteObject(*attrs))return 5;
        if(comma)std::putchar(',');
        comma=true;
        json_id(item->Id());
        std::putchar(':');
        write_hash(archive);
    }
    std::printf("},\"clippingObjects\":{");
    comma = false;
    for (auto c = objects.FirstComponent(); c; c = objects.NextComponent()) {
        const auto* item = ON_ModelGeometryComponent::Cast(c);
        const auto* clip = item ? ON_ClippingPlaneSurface::Cast(item->Geometry(nullptr)) : nullptr;
        if (!clip) continue;
        ON_Write3dmBufferArchive archive(4096, 16*1024*1024, 80, ON::Version());
        if (!archive.WriteObject(*clip)) return 5;
        if (comma) std::putchar(',');
        comma = true;
        json_id(item->Id());
        std::putchar(':');
        write_hash(archive);
    }
    std::printf("},\"namedSectionFields\":[");
    const auto& named = model->m_settings.m_named_views;
    for (int i = 0; i < named.Count(); ++i) {
        const auto& view = named[i];
        ON_Write3dmBufferArchive archive(4096, 16*1024*1024, 80, ON::Version());
        if (!view.m_cplane.Write(archive) || !archive.WriteInt(view.m_clipping_planes.Count()))
            return 5;
        for (int j = 0; j < view.m_clipping_planes.Count(); ++j)
            if (!view.m_clipping_planes[j].Write(archive)) return 5;
        if (i) std::putchar(',');
        write_hash(archive);
    }
    std::printf("]}");
    return std::ferror(stdout)?5:0;
}
