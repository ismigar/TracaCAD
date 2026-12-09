#include "opennurbs.h"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <limits>
#include <memory>
#include <set>
#include <vector>

namespace {
using Type=ON_ModelComponent::Type;
struct UuidLess {
    bool operator()(const ON_UUID& a,const ON_UUID& b) const { return ON_UuidCompare(a,b)<0; }
};
using Ids=std::set<ON_UUID,UuidLess>;
enum DetailEdit : uint32_t { add=1, weight=2, visibility=4, border=8, scale=16, camera=32, clipping=64 };
struct Camera {
    ON_3dPoint center;
    ON_3dVector normal,up;
    double distance,span,shiftX,shiftY,nearPlane,farPlane;
    bool perspective;
};
struct Detail {
    ON_UUID id;
    uint32_t flags;
    ON_wString name;
    Camera camera;
    double plotWeight;
    ON_3dPoint min,max;
    ON_3dPointArray boundary;
    Ids hidden,layers,clips;
};

template<typename T> bool read(T& result) { return std::fread(&result,sizeof(result),1,stdin)==1; }
bool read_id(ON_UUID& id) {
    char text[37]={};
    if (std::fread(text,1,36,stdin)!=36) return false;
    id=ON_UuidFromString(text);
    return !ON_UuidIsNil(id);
}
bool read_name(ON_wString& name,bool allowEmpty=false) {
    uint32_t size;
    char utf8[1025]={};
    if (!read(size) || (!allowEmpty&&size==0) || size>1024 || std::fread(utf8,1,size,stdin)!=size) return false;
    name=ON_String(utf8);
    return allowEmpty||!name.IsEmpty();
}
bool read_ids(Ids& ids,uint32_t limit=150000) {
    uint32_t count;
    if (!read(count) || count>limit) return false;
    for (uint32_t i=0;i<count;++i) {
        ON_UUID id;
        if (!read_id(id)) return false;
        ids.insert(id);
    }
    return true;
}
bool read_camera(Camera& c) {
    uint32_t projection;
    if (!read(projection) || projection>1 || !read(c.center.x) || !read(c.center.y) || !read(c.center.z) ||
        !read(c.normal.x) || !read(c.normal.y) || !read(c.normal.z) || !read(c.up.x) || !read(c.up.y) || !read(c.up.z) ||
        !read(c.distance) || !read(c.span) || !read(c.shiftX) || !read(c.shiftY) || !read(c.nearPlane) || !read(c.farPlane))
        return false;
    c.perspective=projection==1;
    return c.center.IsValid() && c.normal.IsValid() && c.up.IsValid() &&
        c.normal.Unitize() && c.up.Unitize() && std::abs(c.normal*c.up)<1e-8 &&
        std::isfinite(c.distance) && c.distance>0 && std::isfinite(c.span) && c.span>0 &&
        std::isfinite(c.shiftX) && std::isfinite(c.shiftY) &&
        std::isfinite(c.nearPlane) && std::isfinite(c.farPlane) && c.nearPlane>0 && c.farPlane>c.nearPlane;
}
bool set_camera(ON_Viewport& vp,ON_UUID id,const Camera& c,double width,double height) {
    if (!(width>0&&height>0)) return false;
    const double h=c.span*(c.perspective?c.nearPlane/c.distance:1);
    const double w=h*width/height;
    // A front view can point along the default up vector. Rotate through a valid frame.
    if (std::abs(vp.CameraUp()*c.normal)>0.999 &&
        !vp.SetCameraUp(ON_CrossProduct(vp.CameraDirection(),c.normal))) return false;
    return (vp.ViewportId()==id || vp.SetViewportId(id)) &&
        vp.SetProjection(c.perspective?ON::perspective_view:ON::parallel_view) &&
        vp.SetCameraLocation(c.center+c.normal*c.distance) &&
        vp.SetCameraDirection(-c.normal) && vp.SetCameraUp(c.up) &&
        vp.SetTargetPoint(c.center) &&
        vp.SetFrustum(w*(c.shiftX-1)/2,w*(c.shiftX+1)/2,h*(c.shiftY-1)/2,h*(c.shiftY+1)/2,c.nearPlane,c.farPlane) &&
        vp.SetScreenPort(0,std::max(1,static_cast<int>(std::round(width))),std::max(1,static_cast<int>(std::round(height))),0);
}
bool read_boundary(Detail& d,double width,double height) {
    uint32_t count;
    if (!read(count) || count<3 || count>4096) return false;
    d.min=ON_3dPoint(width,height,0);d.max=ON_3dPoint(0,0,0);
    for (uint32_t i=0;i<count;++i) {
        double x,y;
        if (!read(x)||!read(y)||!std::isfinite(x)||!std::isfinite(y)||x<0||y<0||x>width||y>height) return false;
        y=height-y;
        d.min.x=std::min(d.min.x,x);d.min.y=std::min(d.min.y,y);
        d.max.x=std::max(d.max.x,x);d.max.y=std::max(d.max.y,y);
        const ON_3dPoint point(x,y,0);
        if (d.boundary.Count()==0 || point!=*d.boundary.Last()) d.boundary.Append(point);
    }
    if (d.boundary.Count()<3 || d.max.x-d.min.x<.001 || d.max.y-d.min.y<.001) return false;
    if (d.boundary[0]!=*d.boundary.Last()) d.boundary.Append(d.boundary[0]);
    return true;
}
bool read_detail(Detail& d,double width,double height) {
    if (!read_id(d.id) || !read(d.flags) || d.flags==0 || d.flags>127 ||
        (d.flags&add && (d.flags&~clipping)!=add) ||
        (d.flags&border && d.flags&scale)) return false;
    if (d.flags&add && !read_name(d.name)) return false;
    if (d.flags&(add|camera) && !read_camera(d.camera)) return false;
    if (d.flags&(add|weight) && (!read(d.plotWeight) || !std::isfinite(d.plotWeight))) return false;
    if (d.flags&(add|border) && !read_boundary(d,width,height)) return false;
    if (d.flags&(add|visibility) && (!read_ids(d.hidden) || !read_ids(d.layers))) return false;
    return !(d.flags&clipping) || read_ids(d.clips,8192);
}
bool set_visibility(ONX_Model& model,const Detail& d,ON_UUID viewport,bool replace) {
    if (ON_UuidIsNil(viewport)) return false;
    const auto hideId=ON_DisplayMaterialRef::m_invisible_in_detail_id;
    if (replace) {
        ONX_ModelComponentIterator objects(model,Type::ModelGeometry);
        for (auto component=objects.FirstComponent();component;component=objects.NextComponent()) {
            const auto* object=ON_ModelGeometryComponent::Cast(component);
            const auto* attrs=object?object->Attributes(nullptr):nullptr;
            if (!attrs || attrs->m_space!=ON::model_space || attrs->IsInstanceDefinitionObject()) continue;
            auto* stored=const_cast<ON_3dmObjectAttributes*>(attrs);
            if (!d.hidden.count(attrs->m_uuid)) stored->RemoveDisplayMaterialRef(viewport,hideId);
            if (viewport!=d.id) stored->RemoveDisplayMaterialRef(d.id,hideId);
        }
    }
    for (const auto& hidden:d.hidden) {
        const auto ref=model.ModelGeometryFromId(hidden);
        const auto* object=ON_ModelGeometryComponent::Cast(ref.ModelComponent());
        const auto* attrs=object?object->Attributes(nullptr):nullptr;
        if (!attrs || attrs->m_space!=ON::model_space || attrs->IsInstanceDefinitionObject()) continue;
        ON_DisplayMaterialRef hide;
        hide.m_viewport_id=viewport;hide.m_display_material_id=hideId;
        // OpenNURBS 8 returns false for a new reference even when it appends it.
        const_cast<ON_3dmObjectAttributes*>(attrs)->AddDisplayMaterialRef(hide);
        if (!attrs->FindDisplayMaterialRef(hide,nullptr)) return false;
    }
    ONX_ModelComponentIterator layers(model,Type::Layer);
    for (auto component=layers.FirstComponent();component;component=layers.NextComponent()) {
        const auto* layer=ON_Layer::Cast(component);
        if (!layer) continue;
        auto* stored=const_cast<ON_Layer*>(layer);
        if (d.layers.count(layer->Id())) stored->SetPerViewportVisible(viewport,false);
        else if (replace && !layer->PerViewportIsVisible(viewport)) {
            stored->DeletePerViewportVisible(viewport);
            stored->UnsetPerViewportPersistentVisibility(viewport);
        }
    }
    return true;
}
bool set_detail_clipping(ONX_Model& model,const Detail& d,ON_UUID viewport,bool replace) {
    if (ON_UuidIsNil(viewport)) return false;
    if (replace) {
        ONX_ModelComponentIterator objects(model,Type::ModelGeometry);
        for (auto component=objects.FirstComponent();component;component=objects.NextComponent()) {
            const auto* object=ON_ModelGeometryComponent::Cast(component);
            const auto* clip=object?ON_ClippingPlaneSurface::Cast(object->Geometry(nullptr)):nullptr;
            if (!clip) continue;
            auto& views=const_cast<ON_ClippingPlaneSurface*>(clip)->m_clipping_plane.m_viewport_ids;
            views.RemoveUuid(viewport);
            if (viewport!=d.id) views.RemoveUuid(d.id);
        }
    }
    for (const auto& id:d.clips) {
        const auto& component=model.ModelGeometryComponentFromId(id);
        auto* clip=ON_ClippingPlaneSurface::Cast(component.ExclusiveGeometry());
        if (!clip) return false;
        clip->m_clipping_plane.m_viewport_ids.AddUuid(viewport);
    }
    return true;
}
bool add_detail(ONX_Model& model,const Detail& d,ON_UUID page,int layerIndex) {
    ON_DetailView native;
    native.m_view.m_view_type=ON::nested_view_type;
    native.m_view.m_name=d.name;
    if (!d.camera.perspective) {
        const double mm=ON::UnitScale(model.m_settings.m_ModelUnitsAndTolerances.m_unit_system.UnitSystem(),
                                     ON::LengthUnitSystem::Millimeters);
        if (std::isfinite(mm) && mm>0) native.m_page_per_model_ratio=(d.max.y-d.min.y)/(d.camera.span*mm);
    }
    if (!set_camera(native.m_view.m_vp,d.id,d.camera,d.max.x-d.min.x,d.max.y-d.min.y)) return false;
    const ON_PolylineCurve curve(d.boundary);
    if (curve.GetNurbForm(native.m_boundary)==0 || !native.IsValid()) return false;
    ON_3dmObjectAttributes attrs;
    attrs.m_uuid=d.id;attrs.m_viewport_id=page;attrs.m_space=ON::page_space;
    attrs.m_layer_index=layerIndex;attrs.m_name=d.name;attrs.m_plot_weight_mm=d.plotWeight;
    attrs.SetPlotWeightSource(ON::plot_weight_from_object);
    if (model.AddModelGeometryComponent(&native,&attrs,false).IsEmpty() || !set_visibility(model,d,d.id,false))
        return false;
    return !(d.flags&clipping)||set_detail_clipping(model,d,d.id,false);
}
bool edit_detail(ONX_Model& model,const Detail& d,ON_UUID page,double sx,double sy) {
    const auto ref=model.ModelGeometryFromId(d.id);
    const auto* object=ON_ModelGeometryComponent::Cast(ref.ModelComponent());
    const auto* geometry=object?ON_DetailView::Cast(object->Geometry(nullptr)):nullptr;
    const auto* attributes=object?object->Attributes(nullptr):nullptr;
    if (!geometry || !attributes || attributes->m_space!=ON::page_space || attributes->m_viewport_id!=page) return false;
    if (d.flags&weight) {
        auto* attrs=const_cast<ON_3dmObjectAttributes*>(attributes);
        attrs->m_plot_weight_mm=d.plotWeight;
        attrs->SetPlotWeightSource(ON::plot_weight_from_object);
    }
    if (d.flags&(border|scale)) {
        auto& native=*const_cast<ON_DetailView*>(geometry);
        ON_BoundingBox oldBox,newBox;
        if (!native.m_boundary.GetTightBoundingBox(oldBox)) return false;
        if (d.flags&scale) {
            if (!native.m_boundary.Transform(ON_Xform::DiagonalTransformation(sx,sy,1))) return false;
        } else if (ON_PolylineCurve(d.boundary).GetNurbForm(native.m_boundary)==0) return false;
        if (!native.m_boundary.GetTightBoundingBox(newBox) || !native.IsValid()) return false;
        const auto oldHeight=oldBox.m_max.y-oldBox.m_min.y;
        if (oldHeight>0) native.m_page_per_model_ratio*=(newBox.m_max.y-newBox.m_min.y)/oldHeight;
    }
    if (d.flags&camera) {
        auto& native=*const_cast<ON_DetailView*>(geometry);
        auto& vp=native.m_view.m_vp;
        ON_BoundingBox box;
        if (!native.m_boundary.GetTightBoundingBox(box) || !box.IsValid()) return false;
        const double width=box.m_max.x-box.m_min.x,height=box.m_max.y-box.m_min.y;
        const bool lockLocation=vp.CameraLocationIsLocked(),lockDirection=vp.CameraDirectionIsLocked(),lockUp=vp.CameraUpIsLocked();
        vp.UnlockCamera();
        vp.UnlockFrustumSymmetry();
        if (!set_camera(vp,vp.ViewportId(),d.camera,width,height)) return false;
        vp.SetCameraLocationLock(lockLocation);
        vp.SetCameraDirectionLock(lockDirection);
        vp.SetCameraUpLock(lockUp);
        const double mm=ON::UnitScale(model.m_settings.m_ModelUnitsAndTolerances.m_unit_system.UnitSystem(),
                                     ON::LengthUnitSystem::Millimeters);
        native.m_page_per_model_ratio=!d.camera.perspective && std::isfinite(mm) && mm>0 ? height/(d.camera.span*mm) : 0;
        if (!native.IsValid()) return false;
    }
    const auto viewport=geometry->m_view.m_vp.ViewportId();
    return (!(d.flags&visibility)||set_visibility(model,d,viewport,true)) &&
        (!(d.flags&clipping)||set_detail_clipping(model,d,viewport,true));
}
}

extern "C" int append_layout_views(void* document,int count) {
    auto& model=*static_cast<ONX_Model*>(document);
    ON_wString revision;
    if (!read_name(revision,true)) return -1;
    auto& pages=model.m_settings.m_views;
    Ids requested;
    int number=0;
    for (int i=0;i<pages.Count();++i) {
        if (pages[i].m_view_type==ON::page_view_type)
            number=std::max(number,pages[i].m_page_settings.m_page_number);
    }
    ONX_ModelComponentIterator layers(model,Type::Layer);
    const auto* layer=layers.FirstComponent();
    const int layerIndex=layer?layer->Index():0;
    bool changed=false;
    for (int i=0;i<count;++i) {
        ON_UUID id;
        ON_3dmView page;
        double width,height;
        uint32_t details,edit;
        if (!read_id(id) || !requested.insert(id).second || !read(edit) || edit>1 || !read_name(page.m_name) ||
            !read(width) || !read(height) || !(width>0&&height>0&&width<=10000&&height<=10000) ||
            !read(details) || details>1024) return -1;
        ON_3dmView* current=nullptr;
        for (int j=0;j<pages.Count();++j) if (pages[j].m_vp.ViewportId()==id) {
            if (pages[j].m_view_type!=ON::page_view_type) return -1;
            current=&pages[j];
            break;
        }
        if (edit && !current) return -1;
        const bool append=!current;
        double sx=1,sy=1;
        if (append) {
            if (number==std::numeric_limits<int>::max()) return -1;
            double mm=ON::UnitScale(ON::LengthUnitSystem::Millimeters,model.m_settings.m_PageUnitsAndTolerances.m_unit_system.UnitSystem());
            if (!std::isfinite(mm) || mm<=0) mm=1;
            page.m_view_type=ON::page_view_type;
            page.m_page_settings.m_width_mm=width;page.m_page_settings.m_height_mm=height;
            page.m_page_settings.m_page_number=++number;
            const Camera camera{ON_3dPoint(width*mm/2,height*mm/2,0),ON_3dVector::ZAxis,ON_3dVector::YAxis,
                100,height*mm*1.6,0,0,.01,1000,false};
            if (!set_camera(page.m_vp,id,camera,width,height)) return -1;
            pages.Append(page);
            changed=true;
        }
        if (edit) {
            auto& settings=current->m_page_settings;
            if (!(settings.m_width_mm>0&&settings.m_height_mm>0)) return -1;
            sx=width/settings.m_width_mm;
            sy=height/settings.m_height_mm;
            if (sx!=1 || sy!=1) {
                auto& vp=current->m_vp;
                auto location=vp.CameraLocation(),target=vp.TargetPoint();
                location.x*=sx;location.y*=sy;
                if (target.IsValid()) {
                    target.x*=sx;target.y*=sy;
                    if (!vp.SetTargetPoint(target)) return -1;
                }
                double l,r,b,t,n,f;
                if (!vp.SetCameraLocation(location) || !vp.GetFrustum(&l,&r,&b,&t,&n,&f) ||
                    !vp.SetFrustum(l*sx,r*sx,b*sy,t*sy,n,f)) return -1;
                settings.m_width_mm=width;
                settings.m_height_mm=height;
            }
            if (current->m_name!=page.m_name || sx!=1 || sy!=1) changed=true;
            current->m_name=page.m_name;
        }
        for (uint32_t j=0;j<details;++j) {
            Detail detail;
            if (!read_detail(detail,width,height) || !requested.insert(detail.id).second) return -1;
            if (!append&&!edit) continue;
            if (detail.flags&add ? !add_detail(model,detail,id,layerIndex) :
                !edit||!edit_detail(model,detail,id,sx,sy)) return -1;
            changed=true;
        }
    }
    if (std::fgetc(stdin)!=EOF) return -1;
    if (changed&&!revision.IsEmpty()&&!model.SetDocumentUserString(L"tracacad.page-layouts.native-revision.v1",revision)) return -1;
    return changed?1:0;
}

extern "C" int export_layout_views(void* document,int count) {
    auto& model=*static_cast<ONX_Model*>(document);
    auto& settings=model.m_settings;
    Ids selected,removed;
    for (int i=0;i<count;++i) {
        ON_UUID id;
        if (!read_id(id)||!selected.insert(id).second) return -1;
    }
    if (std::fgetc(stdin)!=EOF) return -1;
    int retained=0;
    auto& views=settings.m_views;
    for (int i=views.Count()-1;i>=0;--i) {
        const auto& view=views[i];
        if (view.m_view_type!=ON::page_view_type) continue;
        const auto id=view.m_vp.ViewportId();
        if (selected.count(id)) ++retained;
        else {
            removed.insert(id);
            views.Remove(i);
        }
    }
    if (retained!=count) return -1;
    if (removed.count(settings.m_active_view_id)) {
        for (int i=0;i<views.Count();++i) if (views[i].m_view_type==ON::page_view_type) {
            settings.m_active_view_id=views[i].m_vp.ViewportId();
            break;
        }
    }
    std::vector<ON_UUID> pageObjects;
    Ids omittedViews=removed;
    ONX_ModelComponentIterator objects(model,Type::ModelGeometry);
    for (auto component=objects.FirstComponent();component;component=objects.NextComponent()) {
        const auto* object=ON_ModelGeometryComponent::Cast(component);
        const auto* attrs=object?object->Attributes(nullptr):nullptr;
        if (!attrs||attrs->m_space!=ON::page_space||!removed.count(attrs->m_viewport_id)) continue;
        pageObjects.push_back(object->Id());
        if (const auto* detail=ON_DetailView::Cast(object->Geometry(nullptr))) {
            const auto id=detail->m_view.m_vp.ViewportId();
            if (!ON_UuidIsNil(id)) omittedViews.insert(id);
            omittedViews.insert(object->Id());
        }
    }
    for (const auto& id:pageObjects)
        if (model.RemoveModelComponent(Type::ModelGeometry,id).IsEmpty()) return -1;

    for (auto component=objects.FirstComponent();component;component=objects.NextComponent()) {
        const auto* object=ON_ModelGeometryComponent::Cast(component);
        const auto* attrs=object?object->Attributes(nullptr):nullptr;
        if (!attrs) continue;
        auto* mutableAttrs=const_cast<ON_3dmObjectAttributes*>(attrs);
        for (int i=attrs->m_dmref.Count()-1;i>=0;--i)
            if (omittedViews.count(attrs->m_dmref[i].m_viewport_id)) mutableAttrs->m_dmref.Remove(i);
        if (const auto* clip=ON_ClippingPlaneSurface::Cast(object->Geometry(nullptr))) {
            auto& viewports=const_cast<ON_ClippingPlaneSurface*>(clip)->m_clipping_plane.m_viewport_ids;
            ON_SimpleArray<ON_UUID> current;
            viewports.GetUuids(current);
            for (int j=0;j<current.Count();++j)
                if (omittedViews.count(current[j])) viewports.RemoveUuid(current[j]);
        }
    }
    if (!omittedViews.empty()) {
        ONX_ModelComponentIterator layers(model,Type::Layer);
        for (auto component=layers.FirstComponent();component;component=layers.NextComponent()) {
            if (const auto* layer=ON_Layer::Cast(component))
                for (const auto& id:omittedViews) const_cast<ON_Layer*>(layer)->DeletePerViewportSettings(id);
        }
    }
    // The exported pages are described by their native records. Old editor state
    // would otherwise reintroduce pages excluded from the copy.
    model.SetDocumentUserString(L"tracacad.page-layouts.v1",nullptr);
    model.SetDocumentUserString(L"tracacad.page-layouts.native-revision.v1",nullptr);
    return 1;
}

namespace {
bool detail_space_transform(const ONX_Model& model,const ON_DetailView& detail,bool toPaper,ON_Xform& transform) {
    ON_BoundingBox box;
    ON_Xform clip;
    if (!detail.m_boundary.GetTightBoundingBox(box) || !box.IsValid() ||
        !detail.m_view.m_vp.GetXform(ON::world_cs,ON::clip_cs,clip)) return false;
    const double scale=ON::UnitScale(ON::LengthUnitSystem::Millimeters,model.m_settings.m_PageUnitsAndTolerances.m_unit_system);
    if (!(scale>0&&std::isfinite(scale))) return false;
    auto conversion=ON_Xform::IdentityTransformation;
    conversion[0][0]=(box.m_max.x-box.m_min.x)*scale/2;
    conversion[1][1]=(box.m_max.y-box.m_min.y)*scale/2;
    conversion[0][3]=(box.m_max.x+box.m_min.x)*scale/2;
    conversion[1][3]=(box.m_max.y+box.m_min.y)*scale/2;
    if (!(conversion[0][0]>0&&conversion[1][1]>0)) return false;
    transform=conversion*clip;
    if (toPaper) for (int j=0;j<4;++j) transform[2][j]=0;
    else if (!transform.Invert()) return false;
    return transform.IsValid();
}

bool finite_projection(const ON_Geometry& geometry,const ON_Xform& transform,bool toPaper) {
    if (transform.IsAffine()) return true;
    const auto box=geometry.BoundingBox();
    if (!box.IsValid()) return false;
    double min=0, max=0;
    for (int i=0;i<3;++i) {
        const auto a=box.m_min[i]*transform[3][i],b=box.m_max[i]*transform[3][i];
        min+=std::min(a,b);
        max+=std::max(a,b);
    }
    return min+transform[3][3]>ON_ZERO_TOLERANCE ||
        (!toPaper&&max+transform[3][3]<-ON_ZERO_TOLERANCE);
}

std::unique_ptr<ON_Geometry> transformed_space_object(const ON_Geometry& geometry,const ON_Xform& transform,bool toPaper) {
    if (!finite_projection(geometry,transform,toPaper)) return nullptr;
    std::unique_ptr<ON_Geometry> copy(geometry.Duplicate());
    if (copy && copy->Transform(transform) && copy->IsValid()) return copy;
    // Analytic curve types can require a rational representation after a projection.
    const auto* curve=ON_Curve::Cast(&geometry);
    if (!curve) return nullptr;
    auto nurbs=std::make_unique<ON_NurbsCurve>();
    if (curve->GetNurbForm(*nurbs)==0 || !nurbs->Transform(transform) || !nurbs->IsValid()) return nullptr;
    nurbs->CopyUserData(geometry);
    return nurbs;
}
}

extern "C" int change_layout_space(void* document,int count) {
    auto& model=*static_cast<ONX_Model*>(document);
    const int direction=std::fgetc(stdin);
    ON_UUID page,id;
    if ((direction!='P'&&direction!='M')||!read_id(page)||!read_id(id)) return -1;
    const bool toPaper=direction=='P';
    const auto view=model.ModelGeometryFromId(id);
    const auto* item=ON_ModelGeometryComponent::Cast(view.ModelComponent());
    const auto* attrs=item?item->Attributes(nullptr):nullptr;
    const auto* detail=item?ON_DetailView::Cast(item->Geometry(nullptr)):nullptr;
    if (!attrs||!detail||attrs->m_space!=ON::page_space||attrs->m_viewport_id!=page) return -1;
    ON_Xform transform;
    if (!detail_space_transform(model,*detail,toPaper,transform)) return -1;

    struct Edit {
        ON_UUID source;
        ON_3dmObjectAttributes attributes;
        std::unique_ptr<ON_Geometry> geometry;
    };
    Ids sources,targets;
    std::vector<Edit> edits;
    for (int i=0;i<count;++i) {
        ON_UUID from,to;
        if (!read_id(from)||!read_id(to)||!sources.insert(from).second||!targets.insert(to).second||
            (from!=to&&!model.ModelGeometryFromId(to).IsEmpty())) return -1;
        const auto ref=model.ModelGeometryFromId(from);
        const auto* object=ON_ModelGeometryComponent::Cast(ref.ModelComponent());
        const auto* attr=object?object->Attributes(nullptr):nullptr;
        const auto* geometry=object?object->Geometry(nullptr):nullptr;
        if (!attr||!geometry||ON_DetailView::Cast(geometry)||ON_ClippingPlaneSurface::Cast(geometry)||
            attr->IsInstanceDefinitionObject()||attr->Mode()==ON::locked_object) return -1;
        if (toPaper?attr->m_space==ON::page_space:attr->m_space!=ON::page_space||attr->m_viewport_id!=page) return -1;
        Edit edit{from,*attr,transformed_space_object(*geometry,transform,toPaper)};
        if (!edit.geometry) return -1;
        edit.attributes.m_uuid=to;
        edit.attributes.m_space=toPaper?ON::page_space:ON::model_space;
        edit.attributes.m_viewport_id=toPaper?page:ON_nil_uuid;
        edits.push_back(std::move(edit));
    }
    if (std::fgetc(stdin)!=EOF) return -1;
    for (auto& edit:edits) {
        if (edit.attributes.m_uuid==edit.source &&
            model.RemoveModelComponent(Type::ModelGeometry,edit.source).IsEmpty()) return -1;
        if (model.AddModelGeometryComponent(edit.geometry.get(),&edit.attributes,false).IsEmpty()) return -1;
    }
    return 1;
}

extern "C" int write_section_views(ONX_Model* model, int count) {
    auto& named = model->m_settings.m_named_views;
    std::set<uint32_t> indices;
    for (int i = 0; i < count; ++i) {
        uint32_t index;
        uint8_t clip;
        char id_text[37] = {};
        ON_3dPoint origin;
        ON_3dVector x, y;
        if (!read(index) || index >= static_cast<uint32_t>(named.Count()) ||
            !indices.insert(index).second || !read(clip) || clip > 1 ||
            std::fread(id_text, 1, 36, stdin) != 36 ||
            !read(origin.x) || !read(origin.y) || !read(origin.z) ||
            !read(x.x) || !read(x.y) || !read(x.z) ||
            !read(y.x) || !read(y.y) || !read(y.z))
            return -1;
        ON_Plane plane;
        if (!origin.IsValid() || !x.IsValid() || !y.IsValid() ||
            !plane.CreateFromFrame(origin, x, y) || !plane.IsValid())
            return -1;
        auto& view = named[static_cast<int>(index)];
        view.m_cplane.m_plane = plane;
        view.m_clipping_planes.SetCount(0);
        if (!clip) continue;

        const auto id = ON_UuidFromString(id_text);
        if (ON_UuidIsNil(id)) return -1;
        const auto& object = model->ModelGeometryComponentFromId(id);
        const auto* surface = ON_ClippingPlaneSurface::Cast(object.Geometry(nullptr));
        const auto* attributes = object.Attributes(nullptr);
        if (!surface || !attributes) return -1;
        ON_wString settings;
        if (surface->m_clipping_plane.m_plane_id!=id && attributes->GetUserString(L"tracacad.clip.v1", settings)) {
            // Authored widgets can share the identity of the archived seed.
            auto* geometry = ON_ClippingPlaneSurface::Cast(object.ExclusiveGeometry());
            if (!geometry || !geometry->m_plane.IsValid()) return -1;
            geometry->m_clipping_plane.m_plane_id = id;
            geometry->m_clipping_plane.m_plane = geometry->m_plane;
            surface = geometry;
        }
        auto info = surface->m_clipping_plane.ClippingPlaneInfo();
        if (ON_UuidIsNil(info.m_plane_id) || !info.m_plane_equation.IsValid()) return -1;
        info.m_bEnabled = true;
        view.m_clipping_planes.Append(info);
    }
    return std::fgetc(stdin) == EOF ? 1 : -1;
}

extern "C" int write_section_clip_settings(ONX_Model* model, int count) {
    Ids edited;
    for (int i = 0; i < count; ++i) {
        ON_UUID id;
        uint32_t fields, mode;
        double depth;
        Ids objects, layers;
        if (!read_id(id) || !edited.insert(id).second ||
            !read(fields) || fields < 1 || fields > 15 ||
            !read(depth) || !std::isfinite(depth) || depth < 0 ||
            !read(mode) || mode > 2 || !read_ids(objects) || !read_ids(layers))
            return -1;
        const auto& component = model->ModelGeometryComponentFromId(id);
        auto* surface = ON_ClippingPlaneSurface::Cast(component.ExclusiveGeometry());
        if (!surface) return -1;
        auto& clip = surface->m_clipping_plane;
        if (fields & 8) {
            clip.m_plane_id=id;
            clip.m_plane=surface->m_plane;
            // Traça's authored sections retain the positive half-space.
            if (!clip.m_plane.Flip()) return -1;
            clip.m_bEnabled=true;
            clip.m_viewport_ids.RemoveUuid(ON_nil_uuid);
        }
        if (fields & 1) {
            if (depth > 0) clip.SetDepth(depth);
            clip.SetDepthEnabled(depth > 0);
            auto& views = model->m_settings.m_named_views;
            for (int j = 0; j < views.Count(); ++j) {
                auto& refs = views[j].m_clipping_planes;
                for (int k = 0; k < refs.Count(); ++k) {
                    auto& ref = refs[k];
                    const bool matches_plane = !ON_UuidIsNil(clip.m_plane_id) && ref.m_plane_id == clip.m_plane_id;
                    if (ref.m_plane_id != id && !matches_plane) continue;
                    if (fields & 8) ref.m_plane_equation=clip.ClippingPlaneInfo().m_plane_equation;
                    if (depth > 0) ref.SetDepth(depth);
                    ref.SetDepthEnabled(depth > 0);
                }
            }
        }
        if (fields & 2) {
            ON_SimpleArray<ON_UUID> object_ids;
            ON_SimpleArray<int> layer_indices;
            for (auto object_id : objects) {
                if (model->ModelGeometryComponentFromId(object_id).Geometry(nullptr))
                    object_ids.Append(object_id);
            }
            for (auto layer_id : layers) {
                const auto* layer = ON_Layer::FromModelComponentRef(
                    model->ComponentFromId(ON_ModelComponent::Type::Layer, layer_id), nullptr);
                if (layer) layer_indices.Append(layer->Index());
            }
            clip.SetParticipationLists(&object_ids, &layer_indices, mode == 2);
            clip.SetParticipationListsEnabled(mode != 0);
        }
        if (fields & 4) {
            Ids enable, disable;
            if (!read_ids(enable) || !read_ids(disable)) return -1;
            const auto& views = model->m_settings.m_views;
            for (int j=0; j<views.Count(); ++j) {
                if (views[j].m_view_type != ON::model_view_type) continue;
                const auto viewport = views[j].m_vp.ViewportId();
                if (enable.erase(viewport)) clip.m_viewport_ids.AddUuid(viewport);
                if (disable.erase(viewport)) clip.m_viewport_ids.RemoveUuid(viewport);
            }
            if (!enable.empty() || !disable.empty()) return -1;
        }
    }
    return std::fgetc(stdin) == EOF ? 1 : -1;
}
