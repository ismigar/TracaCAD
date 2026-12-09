#include "opennurbs.h"
#include <algorithm>
#include <array>
#include <cctype>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <fcntl.h>
#include <filesystem>
#include <limits>
#include <map>
#include <memory>
#include <set>
#include <string>
#include <string_view>
#ifndef TRACA_LAYOUT_BYTES_ONLY
#include <sys/stat.h>
#include <unistd.h>
#endif
#include <vector>

extern "C" void* ONX_Model_FromByteArray(int,const unsigned char*);
extern "C" void ONX_Model_Delete(void*);
#ifndef TRACA_LAYOUT_BYTES_ONLY
extern bool remove_unused_linked_cache(ONX_Model&,const ON_wString&);
#endif

extern "C" bool remap_block_member(void* raw, ON_UUID source, ON_UUID target) {
    if (source==target) return true;
    auto& model=*static_cast<ONX_Model*>(raw);
    auto type=ON_ModelComponent::Type::ModelGeometry;
    auto ref=model.ComponentFromId(type,source);
    if (ref.IsEmpty()) {
        type=ON_ModelComponent::Type::RenderLight;
        ref=model.ComponentFromId(type,source);
    }
    const auto* object=ON_ModelGeometryComponent::Cast(ref.ModelComponent());
    const auto* attributes=object ? object->Attributes(nullptr) : nullptr;
    const auto* geometry=object ? object->Geometry(nullptr) : nullptr;
    if (!attributes || !geometry) {
        std::fputs("Object cannot be reassigned to the block definition.\n",stderr);
        return false;
    }
    ON_3dmObjectAttributes copy(*attributes);
    copy.m_uuid=target;
    if (model.AddModelGeometryComponent(geometry,&copy,false).IsEmpty()) {
        std::fputs("The target block member identifier is unavailable.\n",stderr);
        return false;
    }
    return !model.RemoveModelComponent(type,source).IsEmpty();
}

namespace {
using Type=ON_ModelComponent::Type;
struct UuidLess {
    bool operator()(const ON_UUID& a,const ON_UUID& b) const {return ON_UuidCompare(a,b)<0;}
};
using IdMap=std::map<ON_UUID,ON_UUID,UuidLess>;
using Ids=std::set<ON_UUID,UuidLess>;
using IndexMap=std::map<std::pair<Type,int>,int>;
struct LinkedDocument {
    std::unique_ptr<void,decltype(&ONX_Model_Delete)> model{nullptr,ONX_Model_Delete};
    ON_ContentHash content;
    std::filesystem::path folder;
    std::map<ON_UUID,const LinkedDocument*,UuidLess> children;
};
ON_UUID fresh_id() {
    ON_UUID id=ON_nil_uuid;
    ON_CreateUuid(id);
    return id;
}
bool scale_viewport(ON_Viewport& vp,double factor) {
    if (factor==1) return true;
    double l,r,b,t,n,f;
    if (!vp.GetFrustum(&l,&r,&b,&t,&n,&f)) return false;
    const bool locked=vp.CameraLocationIsLocked();
    vp.SetCameraLocationLock(false);
    const auto location=vp.CameraLocation(), target=vp.TargetPoint();
    const auto scaled=[factor](const ON_3dPoint& p){return ON_3dPoint(p.x*factor,p.y*factor,p.z*factor);};
    const bool ok=vp.SetCameraLocation(scaled(location))&&
        (!target.IsValid()||vp.SetTargetPoint(scaled(target)))&&
        vp.SetFrustum(l*factor,r*factor,b*factor,t*factor,n*factor,f*factor);
    vp.SetCameraLocationLock(locked);
    return ok;
}

class Importer {
public:
    Importer(ONX_Model& target,const ONX_Model& origin,int outputVersion)
        : destination(target),source(origin),
          paperScale(ON::UnitScale(source.m_settings.m_PageUnitsAndTolerances,destination.m_settings.m_PageUnitsAndTolerances)),
          modelScale(ON::UnitScale(source.m_settings.m_ModelUnitsAndTolerances,destination.m_settings.m_ModelUnitsAndTolerances)),
          version(outputVersion)
#ifdef TCODE_SECTION_STYLE_TABLE
          ,preserveNamedStyles(outputVersion>=90)
#endif
    {
#ifndef TCODE_SECTION_STYLE_TABLE
        (void)outputVersion;
#endif
    }
    bool import(const Ids& selection);
    bool paste(const IdMap& selection,ON_UUID layer,const ON_3dVector& delta);
    int replace_linked_definition(ON_UUID id,const LinkedDocument& linked);

private:
    ONX_Model& destination;
    const ONX_Model& source;
    const double paperScale,modelScale;
    const int version;
#ifdef TCODE_SECTION_STYLE_TABLE
    const bool preserveNamedStyles;
#endif
    IdMap pages,viewports,definitions,dimStyles,copiedObjects;
    Ids resolvingLayers,resolvingStyles,resolvingDefinitions;
    IndexMap indices;
    IdMap renderMaterials;
    std::map<std::wstring,ON_wString> textureFiles;
    std::map<std::wstring,ON_wString> externalTextureHashes;
    std::filesystem::path textureFolder;
    size_t externalTextureBytes=0;
    size_t* textureBudget=&externalTextureBytes;
    const LinkedDocument* linkedSource=nullptr;
    unsigned linkedDepth=0;
    bool skipNested=false;
    bool fallbackNested=false;
    ON_wString cacheRoot;
    ON_wString nestedFingerprint;
    bool copyTextureAssets=false;
    bool failed=false;

    int component_index(Type type,int index);
    ON_wString copy_texture_file(const ON_wString& full,const ON_wString& relative);
    ON_UUID copy_render_material(ON_UUID id);
    bool remap_render_textures(ON_RenderContent& content);
    ON_SectionStyle section_style(const ON_SectionStyle& style);
    int layer_index(ON_UUID id);
    ON_UUID dimension_style(ON_UUID id);
    void remap_annotation_style(ON_Annotation& annotation);
    void remap_arrow_blocks(ON_DimStyle& style, bool overridesOnly);
    ON_UUID definition(ON_UUID id);
    bool omit_nested_object(const ON_ModelGeometryComponent& object) const;
    bool capture_members(const ON_3dmUnitsAndTolerances& units,ON_SimpleArray<ON_UUID>& members,ON_BoundingBox& bounds);
    ON_wString assets_fingerprint() const;
    ON_UUID add_object(const ON_ModelGeometryComponent& object,ON_UUID page,const Ids* clipViewports=nullptr,
                       ON_UUID requestedId=ON_nil_uuid,int forcedLayer=-1,const ON_Xform* blockTransform=nullptr);
    bool clipping_planes();
    bool layer_settings();
    void object_visibility();
};

static std::wstring texture_path(const ON_wString& input) {
    if (input.IsEmpty()) return {};
    std::wstring path(input.Array());
    std::replace(path.begin(),path.end(),L'\\',L'/');
    while (path.compare(0,2,L"./")==0) path.erase(0,2);
    return path;
}

static std::wstring_view texture_leaf(std::wstring_view path) {
    const auto slash=path.find_last_of(L'/');
    return slash==path.npos?path:path.substr(slash+1);
}

#ifndef TRACA_LAYOUT_BYTES_ONLY
static bool supported_bitmap(std::string extension,const unsigned char* data,size_t length) {
    std::transform(extension.begin(),extension.end(),extension.begin(),[](unsigned char c){return std::tolower(c);});
    const auto starts=[&](std::string_view header){
        return length>=header.size()&&std::equal(header.begin(),header.end(),reinterpret_cast<const char*>(data));
    };
    if (extension==".png") return starts("\x89PNG\r\n\x1a\n");
    if (extension==".jpg"||extension==".jpeg") return starts("\xff\xd8\xff");
    if (extension==".tif"||extension==".tiff") return starts(std::string_view("II*\0",4))||starts(std::string_view("MM\0*",4));
    if (extension==".bmp") return starts("BM");
    if (extension==".hdr") return starts("#?RADIANCE")||starts("#?RGBE");
    if (extension==".exr") return starts("\x76\x2f\x31\x01");
    if (extension==".webp") return starts("RIFF")&&length>=12&&std::string_view(reinterpret_cast<const char*>(data+8),4)=="WEBP";
    return false;
}

static bool load_texture_bitmap(const std::filesystem::path& folder,const std::wstring& full,
                                 const std::wstring& relative,ON_Buffer& destination,size_t& total) {
    if (folder.empty()) return false;
    std::vector<std::filesystem::path> candidates;
    const auto add=[&](const std::wstring& path) {
        if (path.empty()||path.compare(0,2,L"//")==0||path.find(L':')!=path.npos||
            std::any_of(path.begin(),path.end(),[](wchar_t c){return c<32;})) return;
        const ON_String utf8(ON_wString(path.c_str()));
        const std::filesystem::path item(utf8.Array());
        candidates.push_back(item.is_absolute()?item:folder/item);
    };
    add(relative);
    add(full);
    add(std::wstring(texture_leaf(relative.empty()?full:relative)));
    constexpr size_t perImage=24*1024*1024,totalImages=64*1024*1024;
    for (const auto& candidate:candidates) {
        const int file=open(candidate.c_str(),O_RDONLY|O_NONBLOCK|O_CLOEXEC);
        if (file<0) continue;
        struct stat info{};
        if (fstat(file,&info)!=0||!S_ISREG(info.st_mode)||info.st_size<=0||
            static_cast<size_t>(info.st_size)>perImage||total+static_cast<size_t>(info.st_size)>totalImages) {
            close(file);
            return false;
        }
        std::vector<unsigned char> data(static_cast<size_t>(info.st_size));
        size_t used=0;
        while (used<data.size()) {
            const auto count=read(file,data.data()+used,data.size()-used);
            if (count<=0) break;
            used+=static_cast<size_t>(count);
        }
        close(file);
        if (used!=data.size()||!supported_bitmap(candidate.extension().string(),data.data(),used)) return false;
        if (destination.Write(used,data.data())!=used) return false;
        total+=used;
        return true;
    }
    return false;
}

#else
// The portable helper imports byte-backed templates only; never resolve a file path.
static bool load_texture_bitmap(const std::filesystem::path&,const std::wstring&,
                                const std::wstring&,ON_Buffer&,size_t&) {return false;}
#endif

ON_wString Importer::copy_texture_file(const ON_wString& full,const ON_wString& relative) {
    const auto fullPath=texture_path(full), relativePath=texture_path(relative);
    const auto key=relativePath.empty()?fullPath:relativePath;
    if (key.empty()) return {};
    const auto existing=textureFiles.find(key);
    if (existing!=textureFiles.end()) return existing->second;
    const ON_EmbeddedFile* match=nullptr;
    const ON_EmbeddedFile* basename=nullptr;
    int basenameCount=0;
    ONX_ModelComponentIterator files(source,Type::EmbeddedFile);
    for (auto component=files.FirstComponent();component;component=files.NextComponent()) {
        const auto* file=ON_EmbeddedFile::Cast(component);
        if (!file) continue;
        const auto path=texture_path(file->Filename());
        if (path==fullPath||path==relativePath) {
            if (match) {failed=true;return {};}
            match=file;
        }
        if (texture_leaf(path)==texture_leaf(key)) {basename=file;++basenameCount;}
    }
    if (!match&&basenameCount==1) match=basename;
    ON_Buffer data;
    if ((!match&&!load_texture_bitmap(textureFolder,fullPath,relativePath,data,*textureBudget))||
        (match&&(match->Error()||!match->SaveToBuffer(data)||data.Size()==0))) {
        failed=true;
        return {};
    }
    ON_SHA1 digest;
    std::array<unsigned char,65536> bytes;
    if (!data.SeekFromStart(0)) {failed=true;return {};}
    while (!data.AtEnd()) {
        const auto count=data.Read(bytes.size(),bytes.data());
        if (!count) {failed=true;return {};}
        digest.AccumulateBytes(bytes.data(),static_cast<size_t>(count));
    }
    const auto leaf=texture_leaf(key);
    const auto dot=leaf.find_last_of(L'.');
    const auto extension=dot==leaf.npos?std::wstring_view{}:leaf.substr(dot);
    const auto hash=digest.Hash().ToString(false);
    if (!match) externalTextureHashes[key]=hash;
    ON_wString name(L"traca-block-");
    name+=hash;
    if (extension.size()<=12&&extension.find_first_not_of(L".0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz")==extension.npos)
        name+=std::wstring(extension).c_str();
    ONX_ModelComponentIterator placed(destination,Type::EmbeddedFile);
    for(auto component=placed.FirstComponent();component;component=placed.NextComponent()) {
        const auto* file=ON_EmbeddedFile::Cast(component);
        if (!file||file->Filename()!=name) continue;
        ON_Buffer current;
        if (!file->SaveToBuffer(current)||ON_Buffer::Compare(data,current)!=0) {failed=true;return {};}
        return textureFiles.emplace(key,name).first->second;
    }
    ON_EmbeddedFile copy;
    if (match) copy=*match;
    else {
        if (!data.SeekFromStart(0)||!copy.LoadFromBuffer(data)) {failed=true;return {};}
    }
    copy.SetFilename(name);
    if (destination.AddModelComponent(copy,true).IsEmpty()) {failed=true;return {};}
    return textureFiles.emplace(key,name).first->second;
}

bool Importer::remap_render_textures(ON_RenderContent& content) {
    if (auto* texture=ON_RenderTexture::Cast(&content)) {
        const auto file=texture->Filename();
        if (!file.IsEmpty()) {
            const auto mapped=copy_texture_file(file,{});
            if (failed||!texture->SetFilename(mapped)) return false;
        }
    }
    for (auto* child=content.FirstChild();child;child=child->NextSibling())
        if (!remap_render_textures(*child)) return false;
    return true;
}

ON_UUID Importer::copy_render_material(ON_UUID id) {
    if (ON_UuidIsNil(id)) return id;
    const auto cached=renderMaterials.find(id);
    if (cached!=renderMaterials.end()) return cached->second;
    const auto get=source.ComponentFromId(Type::RenderContent,id);
    const auto* original=ON_RenderMaterial::Cast(get.ModelComponent());
    if (!original) {failed=true;return ON_nil_uuid;}
    ON_RenderMaterial copy(*original);
    if (!remap_render_textures(copy)) {failed=true;return ON_nil_uuid;}
    const auto added=destination.AddModelComponent(copy,true);
    if (added.IsEmpty()) {failed=true;return ON_nil_uuid;}
    return renderMaterials.emplace(id,added.ModelComponent()->Id()).first->second;
}

int Importer::component_index(Type type,int index) {
    if (index<0 || failed) return index;
    const auto key=std::make_pair(type,index);
    const auto cached=indices.find(key);
    if (cached!=indices.end()) return cached->second;
    const auto ref=source.ComponentFromIndex(type,index);
    const auto* component=ref.ModelComponent();
    if (!component) {failed=true;return index;}
    if (type==Type::Layer) return layer_index(component->Id());
#ifdef TCODE_SECTION_STYLE_TABLE
    if (const auto* style=ON_SectionStyle::Cast(component)) {
        if (!preserveNamedStyles) {failed=true;return index;}
        const auto copy=section_style(*style);
        if (failed) return index;
        const auto added=destination.AddModelComponent(copy,true);
        if (added.IsEmpty()) {failed=true;return index;}
        return indices.emplace(key,added.ModelComponent()->Index()).first->second;
    }
#endif
    if (const auto* material=ON_Material::Cast(component);
        material&&(material->m_textures.Count()||material->RdkMaterialInstanceIdIsNotNil())) {
        if (!copyTextureAssets) {failed=true;return index;}
        ON_Material copy(*material);
        copy.SetRdkMaterialInstanceId(copy_render_material(material->RdkMaterialInstanceId()));
        for (int i=0;i<copy.m_textures.Count()&&!failed;++i) {
            auto& reference=copy.m_textures[i].m_image_file_reference;
            const auto name=copy_texture_file(reference.FullPath(),reference.RelativePath());
            if (name.IsEmpty()) continue;
            reference.ClearFullPath();
            reference.SetRelativePath(name);
        }
        if (failed) return index;
        const auto added=destination.AddModelComponent(copy,true);
        if (added.IsEmpty()) {failed=true;return index;}
        return indices.emplace(key,added.ModelComponent()->Index()).first->second;
    }
    const auto added=destination.AddModelComponent(*component,true);
    if (added.IsEmpty()) {failed=true;return index;}
    return indices.emplace(key,added.ModelComponent()->Index()).first->second;
}

ON_SectionStyle Importer::section_style(const ON_SectionStyle& style) {
    ON_SectionStyle copy(style);
    copy.SetHatchIndex(component_index(Type::HatchPattern,style.HatchIndex()));
    return copy;
}

int Importer::layer_index(ON_UUID id) {
    const auto found=source.ComponentFromId(Type::Layer,id);
    const auto* layer=ON_Layer::Cast(found.ModelComponent());
    if (!layer) {failed=true;return -1;}
    const auto key=std::make_pair(Type::Layer,layer->Index());
    const auto cached=indices.find(key);
    if (cached!=indices.end()) return cached->second;
    if (!resolvingLayers.insert(id).second) {failed=true;return -1;}
    ON_UUID parent=ON_nil_uuid;
    if (!ON_UuidIsNil(layer->ParentLayerId())) {
        const auto parentIndex=layer_index(layer->ParentLayerId());
        const auto parentRef=destination.ComponentFromIndex(Type::Layer,parentIndex);
        if (parentRef.IsEmpty()) {failed=true;return -1;}
        parent=parentRef.ModelComponent()->Id();
    }
    auto target=destination.ComponentFromName(Type::Layer,parent,layer->Name());
    if (target.IsEmpty()) {
        ON_Layer copy(*layer);
        copy.DeletePerViewportSettings(ON_nil_uuid);
        copy.SetParentLayerId(parent);
        copy.SetRenderMaterialIndex(component_index(Type::Material,layer->RenderMaterialIndex()));
        copy.SetLinetypeIndex(component_index(Type::LinePattern,layer->LinetypeIndex()));
        if (const auto* style=layer->CustomSectionStyle()) copy.SetCustomSectionStyle(section_style(*style));
#ifdef TCODE_SECTION_STYLE_TABLE
        copy.SetSectionStyleIndex(component_index(Type::SectionStyle,layer->SectionStyleIndex()));
#endif
        if (!failed) target=destination.AddModelComponent(copy,true);
    }
    resolvingLayers.erase(id);
    if (target.IsEmpty()) {failed=true;return -1;}
    return indices.emplace(key,target.ModelComponent()->Index()).first->second;
}

ON_UUID Importer::dimension_style(ON_UUID id) {
    if (ON_UuidIsNil(id)||failed) return id;
    const auto cached=dimStyles.find(id);
    if (cached!=dimStyles.end()) return cached->second;
    if (!resolvingStyles.insert(id).second) {failed=true;return id;}
    const auto ref=source.DimensionStyleFromId(id);
    const auto* style=ON_DimStyle::Cast(ref.ModelComponent());
    if (!style || style->Id()!=id) {failed=true;return id;}
    if (style->Index()<0) {
        resolvingStyles.erase(id);
        return id;
    }
    ON_DimStyle copy(*style);
    if (!ON_UuidIsNil(copy.ParentId())) copy.SetParentId(dimension_style(copy.ParentId()));
    remap_arrow_blocks(copy, false);
    if (failed) return id;
    const auto target=destination.AddModelComponent(copy,true);
    resolvingStyles.erase(id);
    if (target.IsEmpty()) {failed=true;return id;}
    return dimStyles.emplace(id,target.ModelComponent()->Id()).first->second;
}

void Importer::remap_arrow_blocks(ON_DimStyle& style, bool overridesOnly) {
    using Field = ON_DimStyle::field;
    const auto needsRemap = [&](Field field, ON_UUID id) {
        return !ON_UuidIsNil(id) && (!overridesOnly || style.IsFieldOverride(field));
    };
    if (needsRemap(Field::ArrowBlockId1, style.ArrowBlockId1()))
        style.SetArrowBlockId1(definition(style.ArrowBlockId1()));
    if (needsRemap(Field::ArrowBlockId2, style.ArrowBlockId2()))
        style.SetArrowBlockId2(definition(style.ArrowBlockId2()));
    if (needsRemap(Field::LeaderArrowBlock, style.LeaderArrowBlockId()))
        style.SetLeaderArrowBlockId(definition(style.LeaderArrowBlockId()));
}

void Importer::remap_annotation_style(ON_Annotation& annotation) {
    const auto sourceId = annotation.DimensionStyleId();
    const auto targetId = dimension_style(sourceId);
    if (failed || ON_UuidIsNil(sourceId)) return;
    annotation.SetDimensionStyleIdForExperts(targetId, true);
    if (!annotation.HasDimensionStyleOverrides()) return;

    const auto targetRef = destination.DimensionStyleFromId(targetId);
    const auto* parent = ON_DimStyle::Cast(targetRef.ModelComponent());
    if (!parent || parent->Id() != targetId) {failed=true;return;}
    ON_DimStyle overrides(annotation.DimensionStyle(*parent));
    if (!overrides.HasOverrides()) return;
    remap_arrow_blocks(overrides, true);
    if (failed) return;
    // The owning overload nulls the pointer when the annotation takes ownership.
    auto* transferred = new ON_DimStyle(overrides);
    if (!annotation.SetOverrideDimensionStyle(transferred)) failed = true;
    delete transferred;
}

ON_UUID Importer::definition(ON_UUID id) {
    if (failed) return ON_nil_uuid;
    const auto cached=definitions.find(id);
    if (cached!=definitions.end()) return cached->second;
    if (!resolvingDefinitions.insert(id).second) {failed=true;return ON_nil_uuid;}
    const auto ref=source.ComponentFromId(Type::InstanceDefinition,id);
    const auto* original=ON_InstanceDefinition::Cast(ref.ModelComponent());
    if (!original||(original->IsLinkedType()&&!linkedSource)) {failed=true;return ON_nil_uuid;}
    ON_SimpleArray<ON_UUID> members;
    ON_BoundingBox bounds;
    const LinkedDocument* child=nullptr;
    if (original->IsLinkedType()) {
        const auto found=linkedSource->children.find(id);
        if (found!=linkedSource->children.end()) child=found->second;
    }
    if (child) {
        if (linkedDepth>=16) {failed=true;return ON_nil_uuid;}
        Importer branch(destination,*static_cast<const ONX_Model*>(child->model.get()),version);
        branch.linkedSource=child;
        branch.linkedDepth=linkedDepth+1;
        branch.textureFolder=child->folder;
        branch.skipNested=original->SkipNestedLinkedDefinitions();
        branch.copyTextureAssets=true;
        branch.textureBudget=textureBudget;
        branch.cacheRoot=cacheRoot;
        if (!branch.capture_members(source.m_settings.m_ModelUnitsAndTolerances,members,bounds)) {
            failed=true;return ON_nil_uuid;
        }
        nestedFingerprint+=child->content.ContentHash().ToString(false);
        nestedFingerprint+=branch.assets_fingerprint();
        fallbackNested|=branch.fallbackNested;
    } else {
        const auto& originalMembers=original->InstanceGeometryIdList();
        for (int i=0;i<originalMembers.Count();++i) {
            const auto item=source.ModelGeometryFromId(originalMembers[i]);
            const auto* object=ON_ModelGeometryComponent::Cast(item.ModelComponent());
            if (!object) {failed=true;return ON_nil_uuid;}
            if (omit_nested_object(*object)) continue;
            const auto added=add_object(*object,ON_nil_uuid);
            if (ON_UuidIsNil(added)) {failed=true;return ON_nil_uuid;}
            members.Append(added);
            if (linkedSource) {
                const auto addedRef=destination.ModelGeometryFromId(added);
                const auto* member=ON_ModelGeometryComponent::Cast(addedRef.ModelComponent());
                if (!member||!member->Geometry(nullptr)||!bounds.Union(member->Geometry(nullptr)->BoundingBox())) {
                    failed=true;return ON_nil_uuid;
                }
            }
        }
        if (original->IsLinkedType()) {
            if (!members.Count()) {failed=true;return ON_nil_uuid;}
            fallbackNested=true;
        }
    }
    ON_InstanceDefinition copy(*original);
    if (original->IsLinkedType()) copy.ClearLinkedFileReference();
    copy.SetInstanceGeometryIdList(members);
    if (bounds.IsValid()) copy.SetBoundingBox(bounds);
    if (linkedSource&&!copy.SetUserString(L"tracacad.linked-cache-root",cacheRoot.Array())) {
        failed=true;return ON_nil_uuid;
    }
    const auto target=destination.AddModelComponent(copy,true);
    resolvingDefinitions.erase(id);
    if (target.IsEmpty()) {failed=true;return ON_nil_uuid;}
    return definitions.emplace(id,target.ModelComponent()->Id()).first->second;
}

ON_UUID Importer::add_object(const ON_ModelGeometryComponent& object,ON_UUID page,const Ids* clipViewports,
                            ON_UUID requestedId,int forcedLayer,const ON_Xform* blockTransform) {
    const bool paper=!ON_UuidIsNil(page);
    if (!paper) {
        const auto found=copiedObjects.find(object.Id());
        if (found!=copiedObjects.end()) return found->second;
    }
    const auto* attributes=object.Attributes(nullptr);
    const auto* geometry=object.Geometry(nullptr);
    if (!attributes||!geometry||bool(ON_ClippingPlaneSurface::Cast(geometry))!=bool(clipViewports))
        return ON_nil_uuid;
    std::unique_ptr<ON_Geometry> copy(geometry->Duplicate());
    if (!copy) return ON_nil_uuid;
    ON_3dmObjectAttributes attrs(*attributes);
    if (blockTransform) {
        if (!copy->Transform(*blockTransform)) return ON_nil_uuid;
        attrs.SetMode(ON::idef_object);
    }
    attrs.m_uuid=ON_UuidIsNil(requestedId)?fresh_id():requestedId;
    if (ON_UuidIsNil(attrs.m_uuid)) return ON_nil_uuid;
    attrs.m_viewport_id=page;
    attrs.m_space=paper?ON::page_space:ON::model_space;
    attrs.m_layer_index=forcedLayer>=0?forcedLayer:component_index(Type::Layer,attrs.m_layer_index);
    attrs.m_material_index=component_index(Type::Material,attrs.m_material_index);
    if (copyTextureAssets&&attributes->MaterialSource()==ON::material_from_layer) {
        const auto layerRef=source.LayerFromIndex(attributes->m_layer_index);
        const auto* layer=ON_Layer::FromModelComponentRef(layerRef,nullptr);
        if (layer&&layer->RenderMaterialIndex()>=0) {
            attrs.m_material_index=component_index(Type::Material,layer->RenderMaterialIndex());
            attrs.SetMaterialSource(ON::material_from_object);
        }
    }
    attrs.m_linetype_index=component_index(Type::LinePattern,attrs.m_linetype_index);
    if (const auto* style=attributes->CustomSectionStyle()) attrs.SetCustomSectionStyle(section_style(*style));
#ifdef TCODE_SECTION_STYLE_TABLE
    attrs.SetSectionStyleIndex(component_index(Type::SectionStyle,attributes->SectionStyleIndex()));
#endif
    for (int i=attrs.m_dmref.Count()-1;i>=0;--i) {
        auto& ref=attrs.m_dmref[i];
        if (ON_UuidIsNil(ref.m_viewport_id)) continue;
        const auto mapped=viewports.find(ref.m_viewport_id);
        if (mapped==viewports.end()) attrs.m_dmref.Remove(i);
        else ref.m_viewport_id=mapped->second;
    }
    ON_SimpleArray<int> groups;
    attrs.GetGroupList(groups);
    attrs.RemoveFromAllGroups();
    for (int i=0;i<groups.Count();++i) attrs.AddToGroup(component_index(Type::Group,groups[i]));
    auto* clip=ON_ClippingPlaneSurface::Cast(copy.get());
    if ((clip||!ON_UuidIsNil(requestedId))&&attributes->SectionAttributesSource()==ON::SectionAttributesSource::FromLayer) {
        const auto sourceLayerRef=source.LayerFromIndex(attributes->m_layer_index);
        const auto* sourceLayer=ON_Layer::FromModelComponentRef(sourceLayerRef,nullptr);
        const auto* style=sourceLayer?sourceLayer->CustomSectionStyle():nullptr;
        const auto targetLayerRef=destination.LayerFromIndex(attrs.m_layer_index);
        const auto* targetLayer=ON_Layer::FromModelComponentRef(targetLayerRef,nullptr);
#ifdef TCODE_SECTION_STYLE_TABLE
        if (sourceLayer && sourceLayer->SectionStyleIndex()>=0) {
            const int index=component_index(Type::SectionStyle,sourceLayer->SectionStyleIndex());
            if (!targetLayer || targetLayer->SectionStyleIndex()!=index) {
                attrs.RemoveCustomSectionStyle();
                attrs.SetSectionStyleIndex(index);
                attrs.SetSectionAttributesSource(ON::SectionAttributesSource::FromObject);
            }
        } else
#endif
        if (style) {
            const auto remapped=section_style(*style);
            const auto* targetStyle=targetLayer?targetLayer->CustomSectionStyle():nullptr;
            if (!targetStyle || *targetStyle!=remapped || targetStyle->HatchScale()!=remapped.HatchScale()) {
#ifdef TCODE_SECTION_STYLE_TABLE
                attrs.SetSectionStyleIndex(-1);
#endif
                attrs.SetCustomSectionStyle(remapped);
                attrs.SetSectionAttributesSource(ON::SectionAttributesSource::FromObject);
            }
        }
    }
    if (clip) {
        const auto depth=clip->m_clipping_plane.Depth();
        if (modelScale!=1&&!clip->Transform(ON_Xform::DiagonalTransformation(modelScale))) return ON_nil_uuid;
        auto& plane=clip->m_clipping_plane;
        plane.m_plane_id=attrs.m_uuid;
        plane.m_viewport_ids.Empty();
        for (const auto& viewport:*clipViewports) plane.m_viewport_ids.AddUuid(viewport);
        if (depth>0) {
            if (!std::isfinite(depth*modelScale)) return ON_nil_uuid;
            plane.SetDepth(depth*modelScale);
        }
        ON_SimpleArray<ON_UUID> objects;
        if (const auto* ids=plane.ObjectClipParticipationList()) ids->GetUuids(objects);
        ON_SimpleArray<int> layers;
        if (const auto* indices=plane.LayerClipParticipationList())
            for (int i=0;i<indices->Count();++i) {
                if (!source.ComponentFromIndex(Type::Layer,(*indices)[i]).IsEmpty())
                    layers.Append(component_index(Type::Layer,(*indices)[i]));
            }
        const bool enabled=plane.ParticipationListsEnabled();
        plane.SetParticipationLists(&objects,&layers,plane.ClipParticipationListsAreExclusionLists());
        plane.SetParticipationListsEnabled(enabled);
        attrs.SetUserString(L"tracacad.clip.v1",nullptr);
    } else if (auto* detail=ON_DetailView::Cast(copy.get())) {
        const auto found=viewports.find(detail->m_view.m_vp.ViewportId());
        if (!paper||found==viewports.end()||!scale_viewport(detail->m_view.m_vp,modelScale)) return ON_nil_uuid;
        // Rhino rebinds an imported detail viewport to the detail object's ID.
        // Store both under that ID so clipping and visibility survive reopening.
        attrs.m_uuid=found->second;
        detail->m_view.m_vp.ChangeViewportId(found->second);
    } else {
        if (auto* instance=ON_InstanceRef::Cast(copy.get())) {
            instance->m_instance_definition_uuid=definition(instance->m_instance_definition_uuid);
            if (linkedSource) {
                const auto def=destination.ComponentFromId(Type::InstanceDefinition,instance->m_instance_definition_uuid);
                const auto* imported=ON_InstanceDefinition::Cast(def.ModelComponent());
                if (!imported) return ON_nil_uuid;
                instance->m_bbox=imported->BoundingBox();
                if (!instance->m_bbox.Transform(instance->m_xform)) return ON_nil_uuid;
            }
        }
        if (auto* annotation=ON_Annotation::Cast(copy.get()))
            remap_annotation_style(*annotation);
        if (auto* hatch=ON_Hatch::Cast(copy.get()))
            hatch->SetPatternIndex(component_index(Type::HatchPattern,hatch->PatternIndex()));
        if (paper&&paperScale!=1&&!copy->Transform(ON_Xform::DiagonalTransformation(paperScale))) return ON_nil_uuid;
    }
    if (failed||destination.AddModelGeometryComponent(copy.get(),&attrs,false).IsEmpty()) return ON_nil_uuid;
    if (!paper) copiedObjects.emplace(object.Id(),attrs.m_uuid);
    return attrs.m_uuid;
}

bool Importer::omit_nested_object(const ON_ModelGeometryComponent& object) const {
    if (!skipNested) return false;
    const auto* instance=ON_InstanceRef::Cast(object.Geometry(nullptr));
    if (!instance) return false;
    const auto ref=source.ComponentFromId(Type::InstanceDefinition,instance->m_instance_definition_uuid);
    const auto* definition=ON_InstanceDefinition::Cast(ref.ModelComponent());
    return definition&&definition->IsLinkedType();
}

bool Importer::capture_members(const ON_3dmUnitsAndTolerances& units,ON_SimpleArray<ON_UUID>& members,ON_BoundingBox& bounds) {
    const auto base=source.m_settings.m_model_basepoint;
    const auto scale=ON::UnitScale(source.m_settings.m_ModelUnitsAndTolerances,units);
    if (!base.IsValid()||!std::isfinite(scale)||scale<=0) return false;
    const auto transform=ON_Xform::DiagonalTransformation(scale)*
        ON_Xform::TranslationTransformation(ON_3dVector(-base.x,-base.y,-base.z));
    ONX_ModelComponentIterator objects(source,Type::ModelGeometry);
    for (auto component=objects.FirstComponent();component;component=objects.NextComponent()) {
        const auto* object=ON_ModelGeometryComponent::Cast(component);
        const auto* attrs=object?object->Attributes(nullptr):nullptr;
        if (!attrs||attrs->IsInstanceDefinitionObject()||attrs->m_space==ON::page_space||omit_nested_object(*object)) continue;
        const auto added=add_object(*object,ON_nil_uuid,nullptr,ON_nil_uuid,-1,&transform);
        if (ON_UuidIsNil(added)) return false;
        const auto addedRef=destination.ModelGeometryFromId(added);
        const auto* member=ON_ModelGeometryComponent::Cast(addedRef.ModelComponent());
        const auto* geometry=member?member->Geometry(nullptr):nullptr;
        if (!geometry||!bounds.Union(geometry->BoundingBox())) return false;
        members.Append(added);
    }
    return members.Count()>0;
}

ON_wString Importer::assets_fingerprint() const {
    ON_wString fingerprint;
    for (const auto& [path,hash]:externalTextureHashes) {
        (void)path;
        fingerprint+=hash;
    }
    if (!nestedFingerprint.IsEmpty()) {
        fingerprint+=L"|";
        fingerprint+=nestedFingerprint;
    }
    return fingerprint;
}

#ifndef TRACA_LAYOUT_BYTES_ONLY
int Importer::replace_linked_definition(ON_UUID id,const LinkedDocument& linked) {
    const auto ref=destination.ComponentFromId(Type::InstanceDefinition,id);
    const auto* original=ON_InstanceDefinition::Cast(ref.ModelComponent());
    if (!original||original->InstanceDefinitionType()!=ON_InstanceDefinition::IDEF_UPDATE_TYPE::LinkedAndEmbedded)
        return -1;
    auto file=original->LinkedFileReference();
    linkedSource=&linked;
    textureFolder=linked.folder;
    skipNested=original->SkipNestedLinkedDefinitions();
    copyTextureAssets=true;
    ON_UuidToString(id,cacheRoot);
    ON_SimpleArray<ON_UUID> members;
    ON_BoundingBox bounds;
    if (!capture_members(destination.m_settings.m_ModelUnitsAndTolerances,members,bounds)) return -1;
    const auto textureFingerprint=assets_fingerprint();
    ON_wString oldFingerprint;
    constexpr auto fingerprintKey=L"tracacad.linked-textures.v1";
    original->GetUserString(fingerprintKey,oldFingerprint);
    if (fallbackNested&&oldFingerprint.Find(L'|')>=0) return -1;
    if (original->InstanceGeometryIdList().Count()&&ON_ContentHash::EqualContent(file.ContentHash(),linked.content)&&
        textureFingerprint==oldFingerprint) return 0;
    const auto old=original->InstanceGeometryIdList();
    Ids shared;
    bool hasCachedDefinitions=false;
    ONX_ModelComponentIterator definitionsInModel(destination,Type::InstanceDefinition);
    for (auto component=definitionsInModel.FirstComponent();component;component=definitionsInModel.NextComponent()) {
        const auto* other=ON_InstanceDefinition::Cast(component);
        if (!other||other->Id()==id) continue;
        ON_wString owner;
        hasCachedDefinitions|=other->GetUserString(L"tracacad.linked-cache-root",owner)&&owner==cacheRoot;
        const auto& ids=other->InstanceGeometryIdList();
        for (int i=0;i<ids.Count();++i) shared.insert(ids[i]);
    }
    auto* def=const_cast<ON_InstanceDefinition*>(original);
    file.SetContentHash(linked.content);
    // The setter drops a supplied relative path when a full path is present.
    // Keep the relative path so the block still resolves after moving the 3DM.
    if (!file.RelativePath().IsEmpty()) file.ClearFullPath();
    if (!def->SetLinkedFileReference(ON_InstanceDefinition::IDEF_UPDATE_TYPE::LinkedAndEmbedded,file)) return -1;
    if (textureFingerprint!=oldFingerprint&&
        !def->SetUserString(fingerprintKey,textureFingerprint.IsEmpty()?nullptr:textureFingerprint.Array())) return -1;
    def->SetInstanceGeometryIdList(members);
    def->SetBoundingBox(bounds);
    for (int i=0;i<old.Count();++i)
        if (!shared.count(old[i])) destination.RemoveModelComponent(Type::ModelGeometry,old[i]);
    return (!hasCachedDefinitions||remove_unused_linked_cache(destination,cacheRoot))?1:-1;
}

#endif

bool Importer::paste(const IdMap& selection,ON_UUID layer,const ON_3dVector& delta) {
    if (modelScale!=1||!delta.IsValid()) return false;
    int layerIndex=-1;
    if (!ON_UuidIsNil(layer)) {
        const auto ref=destination.LayerFromId(layer);
        const auto* active=ON_Layer::Cast(ref.ModelComponent());
        if (!active||active->Id()!=layer) return false;
        layerIndex=active->Index();
    }
    Ids targetViews;
    const auto& views=destination.m_settings.m_views;
    for (int i=0;i<views.Count();++i) targetViews.insert(views[i].m_vp.ViewportId());
    for (const auto& [originalId,newId]:selection) {
        const auto found=source.ModelGeometryFromId(originalId);
        const auto* object=ON_ModelGeometryComponent::Cast(found.ModelComponent());
        const auto* attrs=object?object->Attributes(nullptr):nullptr;
        const auto* geometry=object?object->Geometry(nullptr):nullptr;
        if (!attrs||!geometry||attrs->IsInstanceDefinitionObject()||attrs->m_space==ON::page_space||
            !destination.ModelGeometryFromId(newId).IsEmpty()) return false;
        auto* clip=ON_ClippingPlaneSurface::Cast(geometry);
        Ids targets;
        if (clip) {
            ON_SimpleArray<ON_UUID> assigned;
            clip->m_clipping_plane.m_viewport_ids.GetUuids(assigned);
            for (int i=0;i<assigned.Count();++i)
                if (targetViews.count(assigned[i])) targets.insert(assigned[i]);
        }
        if (add_object(*object,ON_nil_uuid,clip?&targets:nullptr,newId,layerIndex)!=newId) return false;
        if (!delta.IsZero()) {
            auto* added=destination.ModelGeometryComponentFromId(newId).ExclusiveGeometry();
            if (!added||!added->Transform(ON_Xform::TranslationTransformation(delta))) return false;
        }
    }
    for (const auto& entry:selection) {
        auto* clip=ON_ClippingPlaneSurface::Cast(destination.ModelGeometryComponentFromId(entry.second).ExclusiveGeometry());
        if (!clip) continue;
        auto& plane=clip->m_clipping_plane;
        ON_SimpleArray<ON_UUID> ids,remapped;
        if (const auto* participants=plane.ObjectClipParticipationList()) participants->GetUuids(ids);
        for (int i=0;i<ids.Count();++i) {
            const auto imported=selection.find(ids[i]);
            if (imported!=selection.end()) remapped.Append(imported->second);
        }
        ON_SimpleArray<int> layers;
        if (const auto* participants=plane.LayerClipParticipationList())
            for (int i=0;i<participants->Count();++i) layers.Append((*participants)[i]);
        const bool enabled=plane.ParticipationListsEnabled();
        plane.SetParticipationLists(&remapped,&layers,plane.ClipParticipationListsAreExclusionLists());
        plane.SetParticipationListsEnabled(enabled);
    }
    return !failed;
}

bool Importer::clipping_planes() {
    ONX_ModelComponentIterator objects(source,Type::ModelGeometry);
    for (auto component=objects.FirstComponent();component;component=objects.NextComponent()) {
        const auto* object=ON_ModelGeometryComponent::Cast(component);
        const auto* attrs=object?object->Attributes(nullptr):nullptr;
        const auto* clip=object?ON_ClippingPlaneSurface::Cast(object->Geometry(nullptr)):nullptr;
        if (!clip||!attrs||attrs->m_space!=ON::model_space||attrs->IsInstanceDefinitionObject()) continue;
        ON_SimpleArray<ON_UUID> ids;
        clip->m_clipping_plane.m_viewport_ids.GetUuids(ids);
        Ids targets;
        for (int i=0;i<ids.Count();++i) {
            const auto mapped=viewports.find(ids[i]);
            if (mapped!=viewports.end()) targets.insert(mapped->second);
        }
        if (!targets.empty()&&ON_UuidIsNil(add_object(*object,ON_nil_uuid,&targets))) return false;
    }
    return true;
}

bool Importer::layer_settings() {
    ONX_ModelComponentIterator layers(source,Type::Layer);
    for (auto component=layers.FirstComponent(); component; component=layers.NextComponent()) {
        const auto* sourceLayer=ON_Layer::Cast(component);
        if (!sourceLayer) return false;
        for (const auto& [from,to]:viewports) {
            if (!sourceLayer->HasPerViewportSettings(from)) continue;
            const auto idx=layer_index(sourceLayer->Id());
            const auto ref=destination.ComponentFromIndex(Type::Layer,idx);
            const auto* target=ON_Layer::Cast(ref.ModelComponent());
            if (!target||failed) return false;
            ON_Layer settings(*sourceLayer);
            settings.CopyPerViewportSettings(from,to);
            if (!const_cast<ON_Layer*>(target)->CopyPerViewportSettings(settings,to,ON_Layer::per_viewport_all_settings))
                return false;
        }
    }
    return true;
}

void Importer::object_visibility() {
    ONX_ModelComponentIterator objects(source,Type::ModelGeometry);
    for (auto component=objects.FirstComponent();component;component=objects.NextComponent()) {
        const auto* object=ON_ModelGeometryComponent::Cast(component);
        const auto* attrs=object?object->Attributes(nullptr):nullptr;
        if (!attrs||attrs->m_space!=ON::model_space||attrs->m_dmref.Count()==0) continue;
        const auto found=destination.ModelGeometryFromId(object->Id());
        const auto* match=ON_ModelGeometryComponent::Cast(found.ModelComponent());
        const auto* target=match?match->Attributes(nullptr):nullptr;
        if (!target||target->m_space!=ON::model_space) continue;
        for (int i=0;i<attrs->m_dmref.Count();++i) {
            auto ref=attrs->m_dmref[i];
            const auto mapped=viewports.find(ref.m_viewport_id);
            if (mapped==viewports.end()) continue;
            ref.m_viewport_id=mapped->second;
            const_cast<ON_3dmObjectAttributes*>(target)->AddDisplayMaterialRef(ref);
        }
    }
}

bool Importer::import(const Ids& selection) {
    if (!std::isfinite(paperScale)||!std::isfinite(modelScale)||paperScale<=0||modelScale<=0) return false;
    auto& targetPages=destination.m_settings.m_views;
    int number=0;
    for (int i=0;i<targetPages.Count();++i)
        if (targetPages[i].m_view_type==ON::page_view_type)
            number=std::max(number,targetPages[i].m_page_settings.m_page_number);
    if (selection.size()>static_cast<size_t>(std::numeric_limits<int>::max()-number)) return false;
    const auto& sourcePages=source.m_settings.m_views;
    for (int i=0;i<sourcePages.Count();++i) {
        const auto& before=sourcePages[i];
        const auto id=before.m_vp.ViewportId();
        if (before.m_view_type!=ON::page_view_type||!selection.count(id)) continue;
        auto page=before;
        const auto next=fresh_id();
        if (ON_UuidIsNil(next)||!scale_viewport(page.m_vp,paperScale)||!pages.emplace(id,next).second) return false;
        viewports.emplace(id,next);
        page.m_vp.ChangeViewportId(next);
        page.m_page_settings.m_page_number=++number;
        targetPages.Append(page);
    }
    if (pages.size()!=selection.size()) return false;
    ONX_ModelComponentIterator objects(source,Type::ModelGeometry);
    std::vector<std::pair<const ON_ModelGeometryComponent*,ON_UUID>> pageObjects;
    for (auto component=objects.FirstComponent();component;component=objects.NextComponent()) {
        const auto* object=ON_ModelGeometryComponent::Cast(component);
        const auto* attrs=object?object->Attributes(nullptr):nullptr;
        if (!attrs||attrs->m_space!=ON::page_space||attrs->IsInstanceDefinitionObject()) continue;
        const auto selected=pages.find(attrs->m_viewport_id);
        if (selected==pages.end()) continue;
        pageObjects.emplace_back(object,selected->second);
        if (const auto* detail=ON_DetailView::Cast(object->Geometry(nullptr))) {
            const auto id=detail->m_view.m_vp.ViewportId(), next=fresh_id();
            if (ON_UuidIsNil(id)||ON_UuidIsNil(next)||!viewports.emplace(id,next).second) return false;
            if (id!=object->Id()) viewports.emplace(object->Id(),next);
        }
    }
    for (const auto& [object,page]:pageObjects) if (ON_UuidIsNil(add_object(*object,page))) return false;
    if (!clipping_planes()||!layer_settings()) return false;
    object_visibility();
    return !failed;
}
}

extern "C" int import_layout_views(void* document,int count,int outputVersion) {
    uint32_t length;
    if (std::fread(&length,sizeof(length),1,stdin)!=1||length<32||length>64*1024*1024) return -1;
    Ids ids;
    for (int i=0;i<count;++i) {
        char text[37]={};
        if (std::fread(text,1,36,stdin)!=36) return -1;
        const auto id=ON_UuidFromString(text);
        if (ON_UuidIsNil(id)||!ids.insert(id).second) return -1;
    }
    std::vector<unsigned char> bytes(length);
    if (std::fread(bytes.data(),1,length,stdin)!=length||std::fgetc(stdin)!=EOF) return -1;
    std::unique_ptr<void,decltype(&ONX_Model_Delete)> source(ONX_Model_FromByteArray(length,bytes.data()),ONX_Model_Delete);
    if (!source) return -1;
    auto& target=*static_cast<ONX_Model*>(document);
#ifdef TCODE_SECTION_STYLE_TABLE
    if (outputVersion<90 && target.ActiveComponentCount(Type::SectionStyle)>0) return -1;
#else
    if (outputVersion>=90) return -1;
#endif
    Importer task(target,*static_cast<const ONX_Model*>(source.get()),outputVersion);
    return task.import(ids)?1:-1;
}

#ifndef TRACA_LAYOUT_BYTES_ONLY
static bool linked_source_archive(LinkedDocument& linked,uint32_t length) {
    if (length<32||length>64*1024*1024) return false;
    std::vector<unsigned char> bytes(length);
    if (std::fread(bytes.data(),1,length,stdin)!=length) return false;
    linked.model.reset(ONX_Model_FromByteArray(length,bytes.data()));
    linked.content=ON_ContentHash::CreateFromBuffer(ON_SHA1_Hash::EmptyContentHash,bytes.data(),bytes.size());
    return bool(linked.model);
}

static bool linked_source_folder(LinkedDocument& linked) {
    uint32_t length;
    if (std::fread(&length,sizeof(length),1,stdin)!=1||length==0||length>4096) return false;
    std::string path(length,'\0');
    if (std::fread(path.data(),1,length,stdin)!=length||path.find('\0')!=path.npos) return false;
    linked.folder=path;
    return linked.folder.is_absolute();
}

extern "C" int refresh_embedded_block(void* document,int outputVersion) {
    uint32_t length;
    char text[37]{};
    if (std::fread(&length,sizeof(length),1,stdin)!=1||std::fread(text,1,36,stdin)!=36) return -1;
    const auto id=ON_UuidFromString(text);
    if (ON_UuidIsNil(id)) return -1;
    LinkedDocument root;
    if (!linked_source_archive(root,length)) return -1;
    std::vector<std::unique_ptr<LinkedDocument>> nested;
    if (std::ungetc(std::fgetc(stdin),stdin)!=EOF) {
        if (!linked_source_folder(root)) return -1;
        if (std::ungetc(std::fgetc(stdin),stdin)!=EOF) {
            uint32_t count;
            if (std::fread(&count,sizeof(count),1,stdin)!=1||count>=128) return -1;
            size_t total=length;
            for (uint32_t i=0;i<count;++i) {
                if (std::fread(&length,sizeof(length),1,stdin)!=1||total+length>128*1024*1024) return -1;
                auto child=std::make_unique<LinkedDocument>();
                if (!linked_source_archive(*child,length)||!linked_source_folder(*child)) return -1;
                total+=length;
                nested.push_back(std::move(child));
            }
            size_t totalEdges=0;
            for (uint32_t i=0;i<=count;++i) {
                uint32_t edges;
                if (std::fread(&edges,sizeof(edges),1,stdin)!=1||totalEdges+edges>4096) return -1;
                totalEdges+=edges;
                auto& node=i?*nested[i-1]:root;
                for (uint32_t j=0;j<edges;++j) {
                    uint32_t target;
                    if (std::fread(text,1,36,stdin)!=36||std::fread(&target,sizeof(target),1,stdin)!=1||
                        !target||target>count||target==i) return -1;
                    const auto definition=ON_UuidFromString(text);
                    if (ON_UuidIsNil(definition)||!node.children.emplace(definition,nested[target-1].get()).second)
                        return -1;
                }
            }
            if (std::fgetc(stdin)!=EOF) return -1;
        }
    }
    Importer task(*static_cast<ONX_Model*>(document),*static_cast<const ONX_Model*>(root.model.get()),outputVersion);
    return task.replace_linked_definition(id,root);
}

extern "C" int paste_named_section_objects(void* document,int count) {
#ifdef TCODE_SECTION_STYLE_TABLE
    uint32_t length;
    char layer[37]{};
    double delta[3];
    if (std::fread(&length,sizeof(length),1,stdin)!=1||length<32||length>64*1024*1024||
        std::fread(layer,1,36,stdin)!=36||std::fread(delta,sizeof(double),3,stdin)!=3) return -1;
    const auto layerId=ON_UuidFromString(layer);
    if (ON_UuidIsNil(layerId)&&std::string_view(layer)!="00000000-0000-0000-0000-000000000000") return -1;
    IdMap selection;
    Ids newIds;
    for (int i=0;i<count;++i) {
        char origin[37]{},copy[37]{};
        if (std::fread(origin,1,36,stdin)!=36||std::fread(copy,1,36,stdin)!=36) return -1;
        const auto from=ON_UuidFromString(origin),to=ON_UuidFromString(copy);
        if (ON_UuidIsNil(from)||ON_UuidIsNil(to)||!selection.emplace(from,to).second||!newIds.insert(to).second) return -1;
    }
    std::vector<unsigned char> bytes(length);
    if (std::fread(bytes.data(),1,length,stdin)!=length||std::fgetc(stdin)!=EOF) return -1;
    std::unique_ptr<void,decltype(&ONX_Model_Delete)> source(ONX_Model_FromByteArray(length,bytes.data()),ONX_Model_Delete);
    if (!source) return -1;
    Importer task(*static_cast<ONX_Model*>(document),*static_cast<const ONX_Model*>(source.get()),90);
    return task.paste(selection,layerId,ON_3dVector(delta[0],delta[1],delta[2]))?1:-1;
#else
    (void)document;
    (void)count;
    return -1;
#endif
}

#endif
