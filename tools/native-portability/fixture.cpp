#include "opennurbs.h"
#include <cstring>

int main(int argc, char** argv) {
    if (argc != 3) return 2;
    ON::Begin();
    ONX_Model model;
    if (std::strcmp(argv[1], "create") == 0) {
        ON_Point point(ON_3dPoint(2, 3, 5));
        ON_3dmObjectAttributes attributes;
        attributes.m_layer_index = model.AddDefaultLayer(L"Proof", ON_Color(0, 0, 0));
        if (attributes.m_layer_index < 0 ||
            model.AddModelGeometryComponent(&point, &attributes).IsEmpty()) return 3;
        return model.Write(argv[2], 80) ? 0 : 4;
    }
    if (std::strcmp(argv[1], "create-section") == 0) {
        ON_ClippingPlaneSurface clip(ON_Plane::World_xy);
        clip.SetDomain(0, -20.0, 20.0);
        clip.SetDomain(1, -20.0, 20.0);
        ON_3dmObjectAttributes attributes;
        attributes.m_uuid = ON_UuidFromString("15cb40ac-3316-443a-bda0-6a36fa4cc002");
        attributes.m_layer_index = model.AddDefaultLayer(L"Proof", ON_Color(0, 0, 0));
        clip.m_clipping_plane.m_plane_id = attributes.m_uuid;
        clip.m_clipping_plane.m_plane = clip.m_plane;
        clip.m_clipping_plane.m_bEnabled = true;
        ON_3dmView view;
        view.m_name = L"Seccio sintetica";
        model.m_settings.m_named_views.Append(view);
        if (attributes.m_layer_index < 0 ||
            model.AddModelGeometryComponent(&clip, &attributes).IsEmpty()) return 3;
        return model.Write(argv[2], 80) ? 0 : 4;
    }
    if (std::strcmp(argv[1], "verify") != 0 || !model.Read(argv[2])) return 2;
    ONX_ModelComponentIterator objects(model, ON_ModelComponent::Type::ModelGeometry);
    const auto* component = ON_ModelGeometryComponent::Cast(objects.FirstComponent());
    const auto* point = component ? ON_Point::Cast(component->Geometry(nullptr)) : nullptr;
    return point && point->point == ON_3dPoint(2, 3, 5) && !objects.NextComponent() ? 0 : 5;
}
