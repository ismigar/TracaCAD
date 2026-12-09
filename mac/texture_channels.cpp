// Edit native 3DM mapping references using the public openNURBS SDK.
#include "opennurbs.h"
#include <initializer_list>
#include <cstdio>
#include <memory>

namespace {
const ON_UUID render_plugin = ON_UuidFromString("4f793ad6-60ce-4aaf-8a7e-6e36c752486c");

bool uses_mapping(const ONX_Model& model, const ON_UUID& id) {
    for (auto type : {ON_ModelComponent::Type::ModelGeometry, ON_ModelComponent::Type::RenderLight}) {
        ONX_ModelComponentIterator objects(model, type);
        for (auto component=objects.FirstComponent(); component; component=objects.NextComponent()) {
            const auto* object=ON_ModelGeometryComponent::Cast(component);
            const auto* attributes=object ? object->Attributes(nullptr) : nullptr;
            if (!attributes) continue;
            const auto& references=attributes->m_rendering_attributes.m_mappings;
            for (int i=0; i<references.Count(); ++i)
                if (references[i].MappingChannel(id)) return true;
        }
    }
    return false;
}
}

// The caller owns an isolated document and discards it on failure.
// A shared mapping must remain in the table until its last reference is gone.
extern "C" int edit_texture_channel(ONX_Model* doc, ON_UUID object_id, int channel, bool remove, const double* points, const ON_UUID* source) {
    auto& model=*doc;
    if (channel<=0 || (points!=nullptr)!=(channel==ON_ObjectRenderingAttributes::OCSMappingChannelId())) return -1;
    const auto& object=model.ModelGeometryComponentFromId(object_id);
    auto* attributes=object.ExclusiveAttributes();
    if (!attributes) return -1;
    auto& rendering=attributes->m_rendering_attributes;
    auto* current=rendering.MappingChannel(render_plugin,channel);
    ON_UUID previous=ON_nil_uuid;
    if (current) {
        previous=current->m_mapping_id;
        if (!rendering.DeleteMappingChannel(render_plugin,channel)) return -1;
    } else if (remove) return 0;

    if (!remove) {
        ON_TextureMapping mapping;
        if (source) {
            const auto& reference=model.ModelGeometryComponentFromId(*source);
            const auto* geometry=reference.Geometry(nullptr);
            if (!geometry || *source==object_id) return -1;
            if (const auto* mesh=ON_Mesh::Cast(geometry)) {
                if (!mesh->IsValid() || !mesh->HasTextureCoordinates()) return -1;
                mapping.m_type=ON_TextureMapping::TYPE::mesh_mapping_primitive;
                mapping.SetCustomMappingPrimitive(new ON_Mesh(*mesh));
            } else {
                if (!geometry->HasBrepForm()) return -1;
                auto brep=std::unique_ptr<ON_Brep>(geometry->BrepForm(nullptr));
                if (!brep || !brep->IsValid()) return -1;
                mapping.m_type=ON_TextureMapping::TYPE::brep_mapping_primitive;
                mapping.SetCustomMappingPrimitive(brep.release());
            }
            mapping.m_projection=ON_TextureMapping::PROJECTION::clspt_projection;
        } else if (points) {
            ON_Plane frame;
            if (!frame.CreateFromPoints(ON_3dPoint(points),ON_3dPoint(points+3),ON_3dPoint(points+6)) ||
                !mapping.SetOcsMapping(frame)) return -1;
            // openNURBS 8 builds the plane transform but leaves the type as planar.
            mapping.m_type=ON_TextureMapping::TYPE::ocs_mapping;
        } else if (!mapping.SetSurfaceParameterMapping()) return -1;
        mapping.SetId();
        auto added=model.AddModelComponent(mapping,true);
        if (added.IsEmpty() || !rendering.AddMappingChannel(render_plugin,channel,added.ModelComponentId())) return -1;
    }
    if (previous!=ON_nil_uuid && !uses_mapping(model,previous))
        model.RemoveModelComponent(ON_ModelComponent::Type::TextureMapping,previous);
    return 1;
}

extern "C" int match_texture_channels(ONX_Model* doc, ON_UUID target_id, ON_UUID source_id, int channel) {
    if (source_id==target_id || channel<0) return -1;
    const auto& source=doc->ModelGeometryComponentFromId(source_id);
    const auto& target=doc->ModelGeometryComponentFromId(target_id);
    const auto* src=source.Attributes(nullptr);
    auto* dst=target.ExclusiveAttributes();
    if (!src || !dst) return -1;
    const auto* reference=src->m_rendering_attributes.MappingRef(render_plugin);
    if (!reference) return 0;
    auto& rendering=dst->m_rendering_attributes;
    int changed=0;
    for (int i=0;i<reference->m_mapping_channels.Count();++i) {
        const auto& item=reference->m_mapping_channels[i];
        const int number=item.m_mapping_channel_id;
        if (channel && number!=channel) continue;
        const auto entry=doc->ComponentFromId(ON_ModelComponent::Type::TextureMapping,item.m_mapping_id);
        const auto* original=ON_TextureMapping::Cast(entry.ModelComponent());
        if (!original) return -1;
        ON_TextureMapping copy(*original);
        copy.ClearId();copy.SetId();copy.ClearIndex();
        auto added=doc->AddModelComponent(copy,true);
        if (added.IsEmpty()) return -1;
        ON_UUID previous=ON_nil_uuid;
        if (const auto* current=rendering.MappingChannel(render_plugin,number)) {
            previous=current->m_mapping_id;
            if (!rendering.DeleteMappingChannel(render_plugin,number)) return -1;
        }
        if (!rendering.AddMappingChannel(render_plugin,number,added.ModelComponentId())) return -1;
        auto* ref=rendering.AddMappingRef(render_plugin);
        if (!ref) return -1;
        for (int j=0;j<ref->m_mapping_channels.Count();++j) {
            auto& out=ref->m_mapping_channels[j];
            if (out.m_mapping_channel_id==number) out.m_object_xform=item.m_object_xform;
        }
        if (previous!=ON_nil_uuid && !uses_mapping(*doc,previous))
            doc->RemoveModelComponent(ON_ModelComponent::Type::TextureMapping,previous);
        ++changed;
    }
    return changed;
}

namespace {
bool has_mapping_atlas(const ON_Mesh& mesh) {
    return mesh.m_srf_domain[0].IsIncreasing() && mesh.m_srf_domain[1].IsIncreasing() &&
           mesh.m_packed_tex_domain[0].IsIncreasing() && mesh.m_packed_tex_domain[1].IsIncreasing();
}

ON_2dPoint packed_uv(const ON_Mesh& mesh, const ON_2dPoint& parameter) {
    const double u=mesh.m_srf_domain[0].NormalizedParameterAt(parameter.x);
    const double v=mesh.m_srf_domain[1].NormalizedParameterAt(parameter.y);
    return ON_2dPoint(mesh.m_packed_tex_domain[0].ParameterAt(mesh.m_packed_tex_rotate ? 1-v : u),
                      mesh.m_packed_tex_domain[1].ParameterAt(mesh.m_packed_tex_rotate ? u : v));
}

bool append_mapping_vertex(ON_Mesh& mesh, const ON_3dPoint& point, const ON_2dPoint& uv) {
    const ON_2fPoint texture(static_cast<float>(uv.x),static_cast<float>(uv.y));
    if (!point.IsValid() || !texture.IsValid() || !mesh.SetVertex(mesh.VertexCount(),point)) return false;
    mesh.m_T.Append(texture);
    return true;
}

bool append_packed_face(ON_Mesh& result, const ON_Mesh& face) {
    const int count=face.VertexCount();
    const int offset=result.VertexCount();
    for (int i=0;i<count;++i) {
        if (!append_mapping_vertex(result,face.Vertex(i),packed_uv(face,face.m_S[i]))) return false;
    }
    for (int i=0;i<face.FaceCount();++i) {
        ON_MeshFace indices=face.m_F[i];
        for (int& index : indices.vi) index+=offset;
        result.m_F.Append(indices);
    }
    return true;
}

bool sample_mapping_surface(ON_Mesh& mesh, const ON_Surface& surface, const ON_Mesh* atlas=nullptr,
                            bool normalize=true) {
    const auto u=surface.Domain(0), v=surface.Domain(1);
    if (!u.IsIncreasing() || !v.IsIncreasing()) return false;
    // Sample in parameter space so physical and texture coordinates stay paired.
    const int segments=ON_PlaneSurface::Cast(&surface) ? 1 : 48;
    const int row=segments+1, offset=mesh.VertexCount(), previous_faces=mesh.FaceCount();
    for (int j=0;j<=segments;++j) {
        const double t=static_cast<double>(j)/segments;
        for (int i=0;i<=segments;++i) {
            const double s=static_cast<double>(i)/segments;
            const ON_2dPoint parameter(u.ParameterAt(s),v.ParameterAt(t));
            const auto uv=atlas ? packed_uv(*atlas,parameter) : normalize ? ON_2dPoint(s,t) : parameter;
            if (!append_mapping_vertex(mesh,surface.PointAt(parameter.x,parameter.y),uv)) return false;
        }
    }
    for (int j=0;j<segments;++j) {
        for (int i=0;i<segments;++i) {
            const int a=offset+j*row+i, b=a+1, c=b+row, d=a+row;
            for (const auto& face : {ON_MeshFace{{a,b,c,c}},ON_MeshFace{{a,c,d,d}}}) {
                const auto edge=mesh.Vertex(face.vi[1])-mesh.Vertex(a);
                const auto diagonal=mesh.Vertex(face.vi[2])-mesh.Vertex(a);
                if (!ON_CrossProduct(edge,diagonal).IsZero()) mesh.m_F.Append(face);
            }
        }
    }
    return mesh.FaceCount()>previous_faces;
}

bool build_mapping_brep(ON_Mesh& mesh, const ON_Brep& brep) {
    for (int i=0;i<brep.m_F.Count();++i) {
        const auto& face=brep.m_F[i];
        const auto* cache=face.Mesh(ON::render_mesh);
        const auto* atlas=cache && has_mapping_atlas(*cache) ? cache : nullptr;
        const bool untrimmed=brep.FaceIsSurface(i);
        if (untrimmed && atlas && atlas->m_S.Count()==atlas->VertexCount() && atlas->IsValid()) {
            if (!append_packed_face(mesh,*atlas)) return false;
        } else {
            // The mapping projects onto the underlying surface even inside a trim.
            const auto* surface=face.SurfaceOf();
            // A trimmed face without a stored atlas retains the underlying surface parameters.
            if (!surface || !sample_mapping_surface(mesh,*surface,atlas,untrimmed)) return false;
        }
    }
    return mesh.IsNotEmpty();
}

int write_mapping_mesh(const ON_Mesh& mesh) {
    std::fputs("{\"vertices\":[",stdout);
    for (int i=0;i<mesh.VertexCount();++i) {
        const auto pt=mesh.Vertex(i);
        std::printf("%s[%.17g,%.17g,%.17g]",i?",":"",pt.x,pt.y,pt.z);
    }
    std::fputs("],\"uv\":[",stdout);
    for (int i=0;i<mesh.m_T.Count();++i) {
        const auto& uv=mesh.m_T[i];
        std::printf("%s[%.9g,%.9g]",i?",":"",uv.x,uv.y);
    }
    std::fputs("],\"faces\":[",stdout);
    for (int i=0;i<mesh.FaceCount();++i) {
        const auto& face=mesh.m_F[i];
        std::printf("%s[%d,%d,%d",i?",":"",face.vi[0],face.vi[1],face.vi[2]);
        if (face.IsQuad()) std::printf(",%d",face.vi[3]);
        std::fputc(']',stdout);
    }
    std::fputs("]}",stdout);
    return std::ferror(stdout)?5:0;
}
}

// Supply the embedded reference geometry even when the original object is gone.
extern "C" int write_custom_mesh_primitive(ONX_Model* doc, const char* id) {
    const auto component=doc->ComponentFromId(ON_ModelComponent::Type::TextureMapping,ON_UuidFromString(id));
    const auto* mapping=ON_TextureMapping::Cast(component.ModelComponent());
    if (!mapping) return 5;
    if (const auto* mesh=mapping->CustomMappingMeshPrimitive()) {
        if (!mesh->IsValid() || !mesh->HasTextureCoordinates()) return 5;
        return write_mapping_mesh(*mesh);
    }
    ON_Mesh generated;
    if (const auto* surface=mapping->CustomMappingSurfacePrimitive()) {
        if (sample_mapping_surface(generated,*surface)) return write_mapping_mesh(generated);
    } else if (const auto* brep=mapping->CustomMappingBrepPrimitive()) {
        if (build_mapping_brep(generated,*brep)) return write_mapping_mesh(generated);
    } else return 5;
    std::fputs("null",stdout);
    return std::ferror(stdout)?5:0;
}

extern "C" int extract_mapping_geometry(ONX_Model* model, ON_UUID subject_id, int channel, int layer) {
    if (layer < 0 || model->LayerFromIndex(layer).IsEmpty()) return -1;
    const auto& subject=model->ModelGeometryComponentFromId(subject_id);
    const auto* attrs=subject.Attributes(nullptr);
    if (!attrs) return -1;
    const auto* ref=attrs->m_rendering_attributes.MappingChannel(render_plugin,channel);
    if (!ref) return 0;
    const auto entry=model->ComponentFromId(ON_ModelComponent::Type::TextureMapping,ref->m_mapping_id);
    const auto* mapping=ON_TextureMapping::Cast(entry.ModelComponent());
    if (!mapping) return -1;
    const auto* primitive=ON_Geometry::Cast(mapping->CustomMappingPrimitive());
    if (!primitive) return 0;
    std::unique_ptr<ON_Geometry> geometry(primitive->Duplicate());
    if (!geometry) return -1;
    const auto position=ref->m_object_xform*mapping->m_Pxyz.Inverse();
    if (!position.IsIdentity() && !geometry->Transform(position)) return -1;
    ON_3dmObjectAttributes attr;
    attr.m_layer_index=layer;
    return model->AddModelGeometryComponent(geometry.get(),&attr,true).IsEmpty()?-1:1;
}
