#include "opennurbs.h"
#include <cstdio>
#include <cmath>
#include <map>
#include <memory>
#include <set>
#include <vector>

namespace {
template<class Item>
const ON_SectionStyle* section_style(const ONX_Model& model, const Item& item) {
#ifdef TCODE_SECTION_STYLE_TABLE
    const int index=item.SectionStyleIndex();
    if (index >= 0) {
        const auto ref=model.SectionStyleFromIndex(index);
        if (const auto* named=ON_SectionStyle::Cast(ref.ModelComponent())) return named;
    }
#else
    (void)model;
#endif
    return item.CustomSectionStyle();
}

void rgb_json(const ON_Color& color) {
    if (color==ON_Color::UnsetColor) std::printf("null");
    else std::printf("\"#%02x%02x%02x\"", unsigned(color.Red()),unsigned(color.Green()),unsigned(color.Blue()));
}

void boundary_json(const ON_SectionStyle* style, std::set<int>& patterns) {
    if (!style) { std::printf("null"); return; }
    const double width=style->BoundaryWidthScale();
    std::printf("{\"visible\":%s,\"width\":%.17g,\"color\":",
                style->BoundaryVisible() ? "true" : "false", std::isfinite(width) && width>0 ? width : 1);
    rgb_json(style->BoundaryColor(false));
    const int index=style->HatchIndex();
    const double scale=style->HatchScale(), rotation=style->HatchRotation();
    if (index != ON_UNSET_INT_INDEX && std::isfinite(scale) && scale>0 && std::isfinite(rotation)) {
        patterns.insert(index);
        std::printf(",\"pattern\":%d,\"hatchScale\":%.17g,\"hatchRotation\":%.17g,\"hatchColor\":",
                    index,scale,rotation);
        rgb_json(style->HatchColor(false));
    }
    if (style->BackgroundFillMode()==ON_SectionStyle::SectionBackgroundFillMode::SolidColor) {
        std::printf(",\"background\":");
        rgb_json(style->BackgroundFillColor(false));
    }
    std::printf(",\"solidOnly\":%s",style->SectionFillRule()==ON::SectionFillRule::SolidObjects?"true":"false");
    std::putchar('}');
}

const ON_HatchPattern* system_pattern(int index) {
    const ON_HatchPattern* patterns[] = {
        &ON_HatchPattern::Solid,&ON_HatchPattern::Hatch1,&ON_HatchPattern::Hatch2,
        &ON_HatchPattern::Hatch3,&ON_HatchPattern::HatchDash,&ON_HatchPattern::Grid,
        &ON_HatchPattern::Grid60,&ON_HatchPattern::Plus,&ON_HatchPattern::Squares,
    };
    return index>=-9 && index<=-1 ? patterns[-index-1] : nullptr;
}

void pattern_json(const ON_HatchPattern& pattern, const ONX_Model& model) {
    double unit_scale=1;
    bool model_distances=false;
#ifdef TCODE_SECTION_STYLE_TABLE
    unit_scale=ON::UnitScale(pattern.PatternUnitSystem(),model.m_settings.m_ModelUnitsAndTolerances.m_unit_system);
    model_distances=pattern.AlwaysModelDistances();
#else
    (void)model;
#endif
    std::printf("{\"fill\":%u,\"unitScale\":%.17g,\"model\":%s,\"lines\":[",unsigned(pattern.FillType()),
                std::isfinite(unit_scale) && unit_scale>0?unit_scale:1,model_distances?"true":"false");
    bool comma=false;
    for (int i=0;i<pattern.HatchLineCount();++i) {
        const auto* line=pattern.HatchLine(i);
        if (!line || !line->IsValid()) continue;
        const auto base=line->Base();
        const auto offset=line->Offset();
        bool finite=std::isfinite(line->AngleRadians()) && std::isfinite(base.x) && std::isfinite(base.y) &&
            std::isfinite(offset.x) && std::isfinite(offset.y);
        for (int j=0;j<line->DashCount() && finite;++j) finite=std::isfinite(line->Dash(j));
        if (!finite) continue;
        std::printf("%s[%.17g,%.17g,%.17g,%.17g,%.17g",comma?",":"",line->AngleRadians(),
                    base.x,base.y,offset.x,offset.y);
        for (int j=0;j<line->DashCount();++j) std::printf(",%.17g",line->Dash(j));
        std::putchar(']');
        comma=true;
    }
    std::printf("]}");
}

void boundary_id(const ON_UUID& id, bool& comma) {
    char text[37]{};
    ON_UuidToString(id,text);
    std::printf("%s\"%s\":",comma?",":"",text);
    comma=true;
}
}

extern "C" void write_section_boundaries(const ONX_Model* model) {
    using Type=ON_ModelComponent::Type;
    std::set<int> patterns;
    bool comma=false;
    std::printf("{\"layers\":{");
    ONX_ModelComponentIterator layers(*model,Type::Layer);
    for (auto item=layers.FirstComponent(); item; item=layers.NextComponent()) {
        const auto* layer=ON_Layer::Cast(item);
        if (!layer) continue;
        const auto* style=section_style(*model,*layer);
        if (!style) continue;
        boundary_id(layer->Id(),comma);
        boundary_json(style,patterns);
    }
    std::printf("},\"objects\":{");
    comma=false;
    ONX_ModelComponentIterator objects(*model,Type::ModelGeometry);
    for (auto item=objects.FirstComponent(); item; item=objects.NextComponent()) {
        const auto* geometry=ON_ModelGeometryComponent::Cast(item);
        const auto* attributes=geometry ? geometry->Attributes(nullptr) : nullptr;
        if (!attributes) continue;
        const auto source=attributes->SectionAttributesSource();
        const auto* style=section_style(*model,*attributes);
        if (source==ON::SectionAttributesSource::FromLayer && !style) continue;
        boundary_id(attributes->m_uuid,comma);
        std::printf("{\"source\":%u,\"style\":",unsigned(source));
        boundary_json(style,patterns);
        std::putchar('}');
    }
    std::printf("},\"patterns\":{");
    comma=false;
    for (const int index:patterns) {
        const auto ref=index>=0 ? model->ComponentFromIndex(Type::HatchPattern,index) : ON_ModelComponentReference::Empty;
        const auto* pattern=index>=0 ? ON_HatchPattern::Cast(ref.ModelComponent()) : system_pattern(index);
        if (!pattern) continue;
        std::printf("%s\"%d\":",comma?",":"",index);
        pattern_json(*pattern,*model);
        comma=true;
    }
    std::printf("}}");
}

#ifdef TCODE_SECTION_STYLE_TABLE
extern "C" void* ONX_Model_FromByteArray(int, const unsigned char*);
extern "C" void ONX_Model_Delete(void*);

namespace {
using Type = ON_ModelComponent::Type;
using IndexMap = std::map<int, int>;
struct UuidLess {
    bool operator()(const ON_UUID& a, const ON_UUID& b) const { return ON_UuidCompare(a,b)<0; }
};
using CopyMap = std::multimap<ON_UUID,ON_UUID,UuidLess>;

template<class Function>
bool for_each_style_link(ONX_Model& model, Function update) {
    for (const auto type : {Type::Layer, Type::ModelGeometry, Type::RenderLight}) {
        ONX_ModelComponentIterator components(model, type);
        for (auto item = components.FirstComponent(); item; item = components.NextComponent()) {
            const auto& ref = model.ComponentFromRuntimeSerialNumber(item->RuntimeSerialNumber());
            if (const auto* layer = ON_Layer::Cast(item)) {
                if (layer->SectionStyleIndex() < 0) continue;
                auto* writable = ON_Layer::Cast(ref.ExclusiveModelComponent());
                if (!writable || !update(type, layer->Id(), *writable)) return false;
            } else {
                const auto* geometry = ON_ModelGeometryComponent::Cast(item);
                const auto* attributes = geometry ? geometry->Attributes(nullptr) : nullptr;
                if (!attributes || attributes->SectionStyleIndex() < 0) continue;
                auto* writable = geometry->ExclusiveAttributes();
                if (!writable || !update(type, item->Id(), *writable)) return false;
            }
        }
    }
    return true;
}

bool detach(ONX_Model& model) {
    const auto removeLink = [&](Type, ON_UUID, auto& item) {
        const int index = item.SectionStyleIndex();
        const auto ref = model.SectionStyleFromIndex(index);
        const auto* style = ON_SectionStyle::Cast(ref.ModelComponent());
        if (!style || style->Index() != index) return false;
        item.SetSectionStyleIndex(-1);
        return true;
    };
    if (!for_each_style_link(model, removeLink)) return false;
    std::vector<ON_UUID> ids;
    ONX_ModelComponentIterator styles(model, Type::SectionStyle);
    for (auto item = styles.FirstComponent(); item; item = styles.NextComponent())
        ids.push_back(item->Id());
    for (const auto id : ids)
        if (model.RemoveModelComponent(Type::SectionStyle, id).IsEmpty()) return false;
    return !ids.empty();
}

bool restore(ONX_Model& edited, ONX_Model& original, const CopyMap& copies) {
    if (edited.ActiveComponentCount(Type::SectionStyle) != 0 ||
        !for_each_style_link(edited, [](Type, ON_UUID, auto&) { return false; })) return false;

    IndexMap styles;
    ONX_ModelComponentIterator entries(original, Type::SectionStyle);
    for (auto item = entries.FirstComponent(); item; item = entries.NextComponent()) {
        const auto* style = ON_SectionStyle::Cast(item);
        if (!style) return false;
        ON_SectionStyle copy(*style);
        const int hatchIndex = copy.HatchIndex();
        if (hatchIndex >= 0) {
            const auto origin = original.ComponentFromIndex(Type::HatchPattern, hatchIndex);
            const auto* hatch = ON_HatchPattern::Cast(origin.ModelComponent());
            if (!hatch) return false;
            auto current = edited.ComponentFromId(Type::HatchPattern, hatch->Id());
            if (current.IsEmpty()) current = edited.AddModelComponent(*hatch, true);
            if (current.IsEmpty() || current.ModelComponent()->Id() != hatch->Id()) return false;
            copy.SetHatchIndex(current.ModelComponent()->Index());
        }
        const auto added = edited.AddModelComponent(copy, false);
        if (added.IsEmpty()) return false;
        if (!styles.emplace(style->Index(), added.ModelComponent()->Index()).second) return false;
    }
    if (styles.empty()) return false;

    const auto setLink = [&](Type type, ON_UUID id, int index) {
        ON__UINT64 serial;
        {
            const auto ref = edited.ComponentFromId(type, id);
            if (ref.IsEmpty()) return true; // An edit can remove the object or layer.
            serial = ref.ModelComponent()->RuntimeSerialNumber();
        }
        const auto& ref = edited.ComponentFromRuntimeSerialNumber(serial);
        if (type == Type::Layer) {
            auto* layer = ON_Layer::Cast(ref.ExclusiveModelComponent());
            if (!layer) return false;
            layer->SetSectionStyleIndex(index);
        } else {
            const auto* component = ON_ModelGeometryComponent::Cast(ref.ModelComponent());
            auto* attributes = component ? component->ExclusiveAttributes() : nullptr;
            if (!attributes) return false;
            attributes->SetSectionStyleIndex(index);
        }
        return true;
    };
    const bool linked=for_each_style_link(original, [&](Type type, ON_UUID id, auto& item) {
        const auto style = styles.find(item.SectionStyleIndex());
        if (style == styles.end() || !setLink(type,id,style->second)) return false;
        if (type != Type::ModelGeometry) return true;
        const auto [first,last] = copies.equal_range(id);
        for (auto copy=first; copy!=last; ++copy)
            if (!setLink(type,copy->second,style->second)) return false;
        return true;
    });
    if (!linked) return false;
    for (const auto& entry : copies) {
        const auto id=entry.second;
        const auto& object=edited.ModelGeometryComponentFromId(id);
        if (!ON_ClippingPlaneSurface::Cast(object.Geometry(nullptr))) continue;
        auto* clip=ON_ClippingPlaneSurface::Cast(object.ExclusiveGeometry());
        if (!clip) return false;
        clip->m_clipping_plane.m_plane_id=id;
    }
    return true;
}
}
#endif

// A minimal independent editor. Only section boundary color and width change;
// logical style identity, links, hatch, fill and other properties are untouched.
extern "C" int named_section_styles(void* document, bool edit) {
#ifdef TCODE_SECTION_STYLE_TABLE
    auto& model = *static_cast<ONX_Model*>(document);
    using Type = ON_ModelComponent::Type;
    if (edit) {
        char id[37]{};
        double width;
        unsigned char color[4];
        if (std::fread(id,1,36,stdin)!=36 || std::fread(&width,sizeof(width),1,stdin)!=1 ||
            std::fread(color,1,4,stdin)!=4 || color[0]>1 ||
            (!color[0] && (color[1] || color[2] || color[3])) || std::fgetc(stdin)!=EOF ||
            !std::isfinite(width) || width<0.01 || width>100) return -1;
        const auto uuid=ON_UuidFromString(id);
        if (ON_UuidIsNil(uuid)) return -1;
        ON__UINT64 serial;
        {
            const auto ref=model.ComponentFromId(Type::SectionStyle,uuid);
            if (ref.IsEmpty()) return -1;
            serial=ref.ModelComponent()->RuntimeSerialNumber();
        }
        const auto& ref=model.ComponentFromRuntimeSerialNumber(serial);
        auto* style=ON_SectionStyle::Cast(ref.ExclusiveModelComponent());
        if (!style || style->Id()!=uuid) return -1;
        style->SetBoundaryWidthScale(width);
        if (color[0]) style->SetBoundaryColor(ON_Color(color[1],color[2],color[3]),false);
        return 1;
    }
    if (std::fgetc(stdin)!=EOF) return -1;
    std::printf("{\"styles\":[");
    bool comma=false;
    std::set<int> patterns;
    ONX_ModelComponentIterator styles(model,Type::SectionStyle);
    for (auto item=styles.FirstComponent(); item; item=styles.NextComponent()) {
        auto* style=ON_SectionStyle::Cast(item);
        if (!style) return -1;
        char id[37]{};
        ON_UuidToString(style->Id(),id);
        std::printf("%s{\"id\":\"%s\",\"name\":\"",comma?",":"",id);
        const ON_String text(style->Name());
        for (const auto* c=reinterpret_cast<const unsigned char*>(text.Array()); c&&*c; ++c) {
            if (*c=='"' || *c=='\\') std::putchar('\\');
            if (*c<32) std::printf("\\u%04x",static_cast<unsigned int>(*c));
            else std::putchar(*c);
        }
        std::printf("\",\"style\":");
        boundary_json(style,patterns);
        std::putchar('}');
        comma=true;
    }
    std::printf("]}");
    return std::ferror(stdout)?-1:0;
#else
    (void)document;
    (void)edit;
    return -1;
#endif
}

extern "C" int transfer_named_section_styles(void* document, bool attach, int copyCount) {
#ifdef TCODE_SECTION_STYLE_TABLE
    auto& model = *static_cast<ONX_Model*>(document);
    if (!attach) return std::fgetc(stdin) == EOF && detach(model) ? 1 : -1;
    uint32_t length;
    if (std::fread(&length, sizeof(length), 1, stdin) != 1 || length < 32 || length > 64*1024*1024) return -1;
    std::vector<unsigned char> bytes(length);
    if (std::fread(bytes.data(), 1, length, stdin) != length) return -1;
    CopyMap copies;
    std::map<ON_UUID,ON_UUID,UuidLess> sources;
    for (int i=0; i<copyCount; ++i) {
        char origin[37]{}, copy[37]{};
        if (std::fread(origin,1,36,stdin)!=36 || std::fread(copy,1,36,stdin)!=36) return -1;
        const auto from=ON_UuidFromString(origin), to=ON_UuidFromString(copy);
        if (ON_UuidIsNil(from) || ON_UuidIsNil(to) || from==to || !sources.emplace(to,from).second) return -1;
        copies.emplace(from,to);
    }
    if (std::fgetc(stdin)!=EOF) return -1;
    std::unique_ptr<void, decltype(&ONX_Model_Delete)> source(ONX_Model_FromByteArray(length, bytes.data()), ONX_Model_Delete);
    return source && restore(model, *static_cast<ONX_Model*>(source.get()),copies) ? 1 : -1;
#else
    (void)document;
    (void)attach;
    (void)copyCount;
    return -1;
#endif
}
