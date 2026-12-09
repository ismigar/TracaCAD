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
    if (std::strcmp(argv[1], "verify") != 0 || !model.Read(argv[2])) return 2;
    ONX_ModelComponentIterator objects(model, ON_ModelComponent::Type::ModelGeometry);
    const auto* component = ON_ModelGeometryComponent::Cast(objects.FirstComponent());
    const auto* point = component ? ON_Point::Cast(component->Geometry(nullptr)) : nullptr;
    return point && point->point == ON_3dPoint(2, 3, 5) && !objects.NextComponent() ? 0 : 5;
}
