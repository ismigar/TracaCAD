#include "opennurbs.h"
#include <map>
#include <set>
#include <string>
#include <string_view>
#include <vector>

namespace {
using Type = ON_ModelComponent::Type;
struct UuidLess {
    bool operator()(const ON_UUID& a, const ON_UUID& b) const { return ON_UuidCompare(a,b)<0; }
};
using Ids = std::set<ON_UUID,UuidLess>;

template <typename Visitor>
bool visit_objects(ONX_Model& model, Visitor visit) {
    for (const auto type:{Type::ModelGeometry,Type::RenderLight}) {
        ONX_ModelComponentIterator objects(model,type);
        for (auto* component=objects.FirstComponent(); component; component=objects.NextComponent()) {
            const auto* object=ON_ModelGeometryComponent::Cast(component);
            const auto* attributes=object ? object->Attributes(nullptr) : nullptr;
            if (!attributes || !visit(*object,*attributes)) return false;
        }
    }
    return true;
}

bool remove_unused(ONX_Model& model, Type type, const std::set<int>& usedIndices, const Ids& usedIds, bool& changed) {
    std::vector<ON_UUID> removable;
    ONX_ModelComponentIterator components(model,type);
    for (auto* item=components.FirstComponent(); item; item=components.NextComponent())
        if (!item->IsReferenceComponent() && !usedIndices.count(item->Index()) && !usedIds.count(item->Id()))
            removable.push_back(item->Id());
    for (const auto& id:removable) {
        if (model.RemoveModelComponent(type,id).IsEmpty()) return false;
        changed=true;
    }
    return true;
}

bool remove_unused_blocks(ONX_Model& model,bool& changed,const ON_wString* cacheOwner=nullptr) {
    std::map<ON_UUID,std::vector<ON_UUID>,UuidLess> definitions;
    Ids members;
    std::vector<ON_UUID> pending;
    ONX_ModelComponentIterator blocks(model,Type::InstanceDefinition);
    for (auto* component=blocks.FirstComponent(); component; component=blocks.NextComponent()) {
        const auto* def=ON_InstanceDefinition::Cast(component);
        if (!def) return false;
        const auto& ids=def->InstanceGeometryIdList();
        auto& row=definitions[def->Id()];
        for (int i=0; i<ids.Count(); ++i) {
            row.push_back(ids[i]);
            members.insert(ids[i]);
        }
        ON_wString owner;
        if (def->IsReferenceComponent() ||
            (cacheOwner&&(!def->GetUserString(L"tracacad.linked-cache-root",owner)||owner!=*cacheOwner)))
            pending.push_back(def->Id());
    }
    auto add_arrows=[&](ON_UUID first, ON_UUID second, ON_UUID leader) {
        for (const auto& id:{first,second,leader}) if (definitions.count(id)) pending.push_back(id);
    };
    ONX_ModelComponentIterator styles(model,Type::DimStyle);
    for (auto* component=styles.FirstComponent(); component; component=styles.NextComponent()) {
        const auto* style=ON_DimStyle::Cast(component);
        if (!style) return false;
        add_arrows(style->ArrowBlockId1(),style->ArrowBlockId2(),style->LeaderArrowBlockId());
    }

    std::map<ON_UUID,ON_UUID,UuidLess> references;
    Ids removableMembers;
    ONX_ModelComponentIterator objects(model,Type::ModelGeometry);
    for (auto* component=objects.FirstComponent(); component; component=objects.NextComponent()) {
        const auto* object=ON_ModelGeometryComponent::Cast(component);
        const auto* attributes=object ? object->Attributes(nullptr) : nullptr;
        if (!attributes) return false;
        const auto id=object->Id();
        const auto* annotation=ON_Annotation::Cast(object->Geometry(nullptr));
        if (annotation && annotation->HasDimensionStyleOverrides()) {
            const auto styleRef=model.DimensionStyleFromId(annotation->DimensionStyleId());
            const auto* parent=ON_DimStyle::Cast(styleRef.ModelComponent());
            if (!parent || 0!=ON_UuidCompare(parent->Id(),annotation->DimensionStyleId())) return false;
            add_arrows(annotation->ArrowBlockId1(parent),annotation->ArrowBlockId2(parent),
                       annotation->LeaderArrowBlockId(parent));
        }
        const bool member=members.count(id) && attributes->IsInstanceDefinitionObject()
            && !object->IsReferenceComponent();
        if (member) removableMembers.insert(id);
        const auto* instance=ON_InstanceRef::Cast(object->Geometry(nullptr));
        if (!instance) continue;
        references.emplace(id,instance->m_instance_definition_uuid);
        if (!member) pending.push_back(instance->m_instance_definition_uuid);
    }

    Ids used;
    while (!pending.empty()) {
        const auto id=pending.back();
        pending.pop_back();
        if (!used.insert(id).second) continue;
        const auto def=definitions.find(id);
        if (def==definitions.end()) return false;
        for (const auto& member:def->second) {
            removableMembers.erase(member);
            const auto nested=references.find(member);
            if (nested!=references.end()) pending.push_back(nested->second);
        }
    }
    for (const auto& [id, row]:definitions) {
        if (used.count(id)) continue;
        if (model.RemoveModelComponent(Type::InstanceDefinition,id).IsEmpty()) return false;
        changed=true;
    }
    for (const auto& id:removableMembers) {
        if (model.RemoveModelComponent(Type::ModelGeometry,id).IsEmpty()) return false;
    }
    return true;
}

bool remove_unused_layers(ONX_Model& model, ON_UUID active, bool& changed) {
    std::map<ON_UUID,ON_UUID,UuidLess> parents;
    std::map<int,ON_UUID> indices;
    std::vector<ON_UUID> pending{active,model.m_settings.CurrentLayerId()};
    ONX_ModelComponentIterator layers(model,Type::Layer);
    for (auto* component=layers.FirstComponent(); component; component=layers.NextComponent()) {
        const auto* layer=ON_Layer::Cast(component);
        if (!layer) return false;
        indices.emplace(layer->Index(),layer->Id());
        parents.emplace(layer->Id(),layer->ParentLayerId());
        if (layer->IsLocked() || layer->IsReferenceComponent()) pending.push_back(layer->Id());
    }
    if (!parents.count(active)) return false;
    if (!visit_objects(model,[&](const auto&, const auto& attrs) {
        const auto layer=indices.find(attrs.m_layer_index);
        if (layer!=indices.end()) pending.push_back(layer->second);
        return true;
    })) return false;
    Ids used;
    while (!pending.empty()) {
        const auto id=pending.back();
        pending.pop_back();
        const auto it=parents.find(id);
        if (it!=parents.end() && used.insert(id).second) pending.push_back(it->second);
    }
    for (const auto& [id, parent]:parents) {
        if (used.count(id)) continue;
        if (model.RemoveModelComponent(Type::Layer,id).IsEmpty()) return false;
        changed=true;
    }
    return true;
}

bool remove_unused_styles(ONX_Model& model, bool& changed) {
    std::map<ON_UUID,ON_UUID,UuidLess> parents;
    std::vector<ON_UUID> pending{model.CurrentDimensionStyleId(),model.m_settings.CurrentDimensionStyleId()};
    ON_wString editorStyle;
    if (model.GetDocumentUserString(L"tracacad.dimstyle.current",editorStyle))
        pending.push_back(ON_UuidFromString(static_cast<const wchar_t*>(editorStyle)));
    ONX_ModelComponentIterator styles(model,Type::DimStyle);
    for (auto* component=styles.FirstComponent(); component; component=styles.NextComponent()) {
        parents.emplace(component->Id(),component->ParentId());
        if (component->IsReferenceComponent()) pending.push_back(component->Id());
    }
    if (!visit_objects(model,[&](const auto& object,const auto&) {
        if (const auto* annotation=ON_Annotation::Cast(object.Geometry(nullptr)))
            pending.push_back(annotation->DimensionStyleId());
        return true;
    })) return false;
    Ids used;
    while (!pending.empty()) {
        const auto id=pending.back();
        pending.pop_back();
        const auto parent=parents.find(id);
        if (parent!=parents.end() && used.insert(id).second) pending.push_back(parent->second);
    }
    return remove_unused(model,Type::DimStyle,{},used,changed);
}

bool remap_section_hatches_for_archive(ONX_Model& model) {
    std::map<int,int> archiveIndices;
    ONX_ModelComponentIterator hatches(model,Type::HatchPattern);
    for (auto* hatch=hatches.FirstComponent(); hatch; hatch=hatches.NextComponent())
        archiveIndices.emplace(hatch->Index(),static_cast<int>(archiveIndices.size()));

    // The writer renumbers the hatch table. Section styles serialize their
    // hatch index as a raw integer, unlike standalone hatch geometry.
    const auto remap=[&](ON_SectionStyle& style) {
        if (style.HatchIndex()<0) return true;
        const auto index=archiveIndices.find(style.HatchIndex());
        if (index==archiveIndices.end()) return false;
        style.SetHatchIndex(index->second);
        return true;
    };
    const auto remap_custom=[&](auto& owner) {
        const auto* original=owner.CustomSectionStyle();
        if (!original) return true;
        ON_SectionStyle style(*original);
        if (!remap(style)) return false;
        if (style.HatchIndex()!=original->HatchIndex())
            owner.SetCustomSectionStyle(style);
        return true;
    };
    if (!visit_objects(model,[&](const auto&,const auto& attrs) {
        return remap_custom(const_cast<ON_3dmObjectAttributes&>(attrs));
    })) return false;
    ONX_ModelComponentIterator layers(model,Type::Layer);
    for (auto* component=layers.FirstComponent(); component; component=layers.NextComponent()) {
        auto* layer=const_cast<ON_Layer*>(ON_Layer::Cast(component));
        if (!layer || !remap_custom(*layer)) return false;
    }
    ONX_ModelComponentIterator sections(model,Type::SectionStyle);
    for (auto* component=sections.FirstComponent(); component; component=sections.NextComponent()) {
        auto* style=const_cast<ON_SectionStyle*>(ON_SectionStyle::Cast(component));
        if (!style || !remap(*style)) return false;
    }
    return true;
}

bool remove_unused_object_resources(ONX_Model& model, int categories, bool& changed) {
    std::set<int> groups,hatches,lines{model.m_settings.CurrentLinePatternIndex()};
    auto keep_section_hatch=[&](const ON_SectionStyle* section) {
        if (section) hatches.insert(section->HatchIndex());
    };
    if (!visit_objects(model,[&](const auto& object,const auto& attrs) {
        if ((categories&4) && attrs.GroupCount()>0) {
            const auto* group=attrs.GroupList();
            if (!group) return false;
            groups.insert(group,group+attrs.GroupCount());
        }
        if (categories&16) lines.insert(attrs.m_linetype_index);
        if (categories&8) {
            if (const auto* hatch=ON_Hatch::Cast(object.Geometry(nullptr))) hatches.insert(hatch->PatternIndex());
            keep_section_hatch(attrs.CustomSectionStyle());
        }
        return true;
    })) return false;
    if (categories&24) {
        ONX_ModelComponentIterator layers(model,Type::Layer);
        for (auto* component=layers.FirstComponent(); component; component=layers.NextComponent()) {
            const auto* layer=ON_Layer::Cast(component);
            if (!layer) return false;
            if (categories&16) lines.insert(layer->LinetypeIndex());
            if (categories&8) keep_section_hatch(layer->CustomSectionStyle());
        }
    }
    if (categories&8) {
        ONX_ModelComponentIterator sections(model,Type::SectionStyle);
        for (auto* component=sections.FirstComponent(); component; component=sections.NextComponent())
            keep_section_hatch(ON_SectionStyle::Cast(component));
        bool removedHatches=false;
        if (!remove_unused(model,Type::HatchPattern,hatches,{model.m_settings.CurrentHatchPatternId()},removedHatches) ||
            (removedHatches && !remap_section_hatches_for_archive(model)))
            return false;
        changed=changed || removedHatches;
    }
    if ((categories&4) && !remove_unused(model,Type::Group,groups,{},changed)) return false;
    if ((categories&16) && !remove_unused(model,Type::LinePattern,lines,{model.m_settings.CurrentLinePatternId()},changed)) return false;
    return true;
}

void add_xml_references(const ON_wString& xml, Ids& ids) {
    const std::wstring_view text(static_cast<const wchar_t*>(xml),xml.Length());
    for (size_t i=0; i+36<=text.size(); ++i) {
        if (text[i+8]!=L'-' || text[i+13]!=L'-' || text[i+18]!=L'-' || text[i+23]!=L'-') continue;
        const auto token=text.substr(i,36);
        const auto id=ON_UuidFromString(std::wstring(token).c_str());
        if (!ON_UuidIsNil(id)) {
            ids.insert(id);
            i+=35;
        }
    }
}

// The SDK exposes stored RDK settings and per-object render references through
// these legacy readers. Exclude the library sections that define the resources.
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
bool add_document_render_references(const ONX_Model& model, Ids& roots, bool& keepLibrary) {
    for (int i=0;i<model.m_userdata_table.Count();++i) {
        const auto* entry=model.m_userdata_table[i];
        if (!entry || !ONX_Model::IsRDKDocumentInformation(*entry)) continue;
        ON_wString xml;
        ON_XMLRootNode root;
        if (!ONX_Model::GetRDKDocumentInformation(*entry,xml) ||
            root.ReadFromStream(xml)==ON_XMLNode::ReadError) return false;
        const auto* document=root.GetNamedChild(L"render-content-manager-document");
        if (!document) return false;
        for (auto* section=document->FirstChild();section;section=section->NextSibling()) {
            const auto& tag=section->TagName();
            if (tag==L"material-section" || tag==L"texture-section" || tag==L"environment-section") continue;
            add_xml_references(section->String(false),roots);
        }
        const auto* settings=document->GetNamedChild(L"settings");
        const auto* snapshots=settings ? settings->GetNamedChild(L"named-snapshots") : nullptr;
        if (snapshots) for (auto* child=snapshots->FirstChild();child;child=child->NextSibling())
            if (child->TagName()!=L"sort-mode") keepLibrary=true;
    }
    return true;
}

void add_object_render_references(const ON_Object& object, Ids& roots) {
    ON_wString xml;
    if (ONX_Model::GetRDKObjectInformation(object,xml)) add_xml_references(xml,roots);
}
#pragma clang diagnostic pop

bool remove_unused_render_resources(ONX_Model& model, int categories, bool& changed) {
    std::map<ON_UUID,Ids,UuidLess> dependencies;
    std::map<int,ON_UUID> materialIndices;
    std::vector<std::pair<Type,ON_UUID>> removable;
    Ids roots{model.m_settings.CurrentMaterialId()};
    bool keepLibrary=false;
    if (!add_document_render_references(model,roots,keepLibrary)) return false;
    if (keepLibrary) return true;
    using Usage=ON_3dmRenderSettings::EnvironmentUsage;
    using Purpose=ON_3dmRenderSettings::EnvironmentPurpose;
    for (const auto usage:{Usage::Background,Usage::Reflection,Usage::Skylighting})
        roots.insert(model.m_settings.m_RenderSettings.RenderEnvironmentId(usage,Purpose::Standard));

    ONX_ModelComponentIterator materials(model,Type::Material);
    for (auto* component=materials.FirstComponent();component;component=materials.NextComponent()) {
        const auto* material=ON_Material::Cast(component);
        if (!material) return false;
        const auto id=material->Id();
        materialIndices.emplace(material->Index(),id);
        auto& edges=dependencies[id];
        edges.insert(material->RdkMaterialInstanceId());
        for (int i=0;i<material->m_material_channel.Count();++i)
            edges.insert(material->m_material_channel[i].m_id);
        if ((categories&64) && !material->IsReferenceComponent()) removable.emplace_back(Type::Material,id);
        else roots.insert(id);
    }
    ONX_ModelComponentIterator library(model,Type::RenderContent);
    for (auto* component=library.FirstComponent();component;component=library.NextComponent()) {
        const auto* content=ON_RenderContent::Cast(component);
        if (!content) return false;
        const auto id=content->Id();
        const auto kind=content->Kind();
        const int category=kind==L"material" ? 64 : kind==L"texture" ? 128 : kind==L"environment" ? 256 : 0;
        add_xml_references(content->XML(true),dependencies[id]);
        std::vector<const ON_RenderContent*> children;
        if (const auto* child=content->FirstChild()) children.push_back(child);
        while (!children.empty()) {
            const auto* child=children.back();
            children.pop_back();
            dependencies[child->Id()].insert(id);
            if (const auto* next=child->NextSibling()) children.push_back(next);
            if (const auto* nested=child->FirstChild()) children.push_back(nested);
        }
        if ((categories&category) && !content->Reference() && !content->IsReferenceComponent())
            removable.emplace_back(Type::RenderContent,id);
        else roots.insert(id);
    }
    auto add_index=[&](int index) {
        const auto entry=materialIndices.find(index);
        if (entry!=materialIndices.end()) roots.insert(entry->second);
    };
    auto add_rendering=[&](const ON_RenderingAttributes& attrs) {
        for (int i=0;i<attrs.m_materials.Count();++i) {
            const auto& ref=attrs.m_materials[i];
            roots.insert(ref.m_material_id);
            roots.insert(ref.m_material_backface_id);
        }
    };
    add_index(model.m_settings.CurrentMaterialIndex());
    if (!visit_objects(model,[&](const auto& object,const auto& attrs) {
        add_index(attrs.m_material_index);
        add_rendering(attrs.m_rendering_attributes);
        for (int i=0;i<attrs.m_dmref.Count();++i) roots.insert(attrs.m_dmref[i].m_display_material_id);
        add_object_render_references(attrs,roots);
        if (const auto* geometry=object.Geometry(nullptr)) add_object_render_references(*geometry,roots);
        return true;
    })) return false;
    ONX_ModelComponentIterator layers(model,Type::Layer);
    for (auto* component=layers.FirstComponent();component;component=layers.NextComponent()) {
        const auto* layer=ON_Layer::Cast(component);
        if (!layer) return false;
        add_index(layer->RenderMaterialIndex());
        add_rendering(layer->m_rendering_attributes);
        roots.insert(layer->m_display_material_id);
        add_object_render_references(*layer,roots);
    }
    Ids used;
    std::vector<ON_UUID> pending(roots.begin(),roots.end());
    while (!pending.empty()) {
        const auto id=pending.back();
        pending.pop_back();
        if (!used.insert(id).second) continue;
        const auto edges=dependencies.find(id);
        if (edges!=dependencies.end()) pending.insert(pending.end(),edges->second.begin(),edges->second.end());
    }
    for (const auto& [type,id]:removable) {
        if (used.count(id)) continue;
        if (model.RemoveModelComponent(type,id).IsEmpty()) return false;
        changed=true;
    }
    return true;
}
}

bool remove_unused_linked_cache(ONX_Model& model,const ON_wString& owner) {
    bool changed=false;
    return remove_unused_blocks(model,changed,&owner);
}

extern "C" int purge_unused_components(void* document, int categories, const char* active_text) {
    auto& model=*static_cast<ONX_Model*>(document);
    bool changed=false;
    bool passChanged;
    do {
        passChanged=false;
        if ((categories&32) && !remove_unused_styles(model,passChanged)) return -1;
        if ((categories&1) && !remove_unused_blocks(model,passChanged)) return -1;
        changed=changed || passChanged;
    } while ((categories&33)==33 && passChanged);
    if ((categories&2) && !remove_unused_layers(model,ON_UuidFromString(active_text),changed)) return -1;
    if ((categories&28) && !remove_unused_object_resources(model,categories,changed)) return -1;
    if ((categories&448) && !remove_unused_render_resources(model,categories,changed)) return -1;
    return changed ? 1 : 0;
}
