#include "opennurbs.h"
#include <cstring>

int main(int argc, char **argv) {
    const bool empty=argc==3 && std::strcmp(argv[2],"empty")==0;
    if (argc != 2 && !(argc==3 && (empty || std::strcmp(argv[2],"inherited")==0))) return 2;
    ON::Begin();
    ONX_Model model;
    ON_DimStyle annotations(ON_DimStyle::Default);
    annotations.SetId(ON_UuidFromString("15cb40ac-3316-443a-bda0-6a36fa4cc003"));
    annotations.SetName(L"Explicit annotation style");
    auto dimref=model.AddModelComponent(annotations, false);
    if (dimref.IsEmpty()) return 6;
    model.m_settings.SetCurrentDimensionStyleId(dimref.ModelComponent()->Id());
    ON_SectionStyle style;
    style.SetId(ON_UuidFromString("15cb40ac-3316-443a-bda0-6a36fa4cc001"));
    style.SetName(L"Secció de prova");
    if (argc==2) style.SetBoundaryColor(ON_Color(12, 34, 56), false);
    style.SetBoundaryWidthScale(2.5);
    style.SetHatchIndex(-2);
    style.SetHatchScale(2.0);
    const auto ref=empty?ON_ModelComponentReference::Empty:model.AddModelComponent(style,true);
    const auto* saved=ON_SectionStyle::Cast(ref.ModelComponent());
    if (!empty && !saved) return 3;
    ON_3dmObjectAttributes attr;
    attr.m_uuid = ON_UuidFromString("15cb40ac-3316-443a-bda0-6a36fa4cc002");
    attr.m_layer_index = model.AddDefaultLayer(L"Proof", ON_Color(0,0,0));
    const auto layer=model.LayerFromIndex(attr.m_layer_index);
    auto* mutableLayer=const_cast<ON_Layer*>(ON_Layer::Cast(layer.ModelComponent()));
    if(!mutableLayer) return 7;
    if (saved) {
        mutableLayer->SetSectionStyleIndex(saved->Index());
        attr.SetSectionStyleIndex(saved->Index());
        attr.SetSectionAttributesSource(ON::SectionAttributesSource::FromObject);
    }
    ON_Point p(ON_3dPoint(2,3,5));
    if (model.AddModelGeometryComponent(&p,&attr).IsEmpty()) return 4;
    return model.Write(argv[1], 90) ? 0 : 5;
}
