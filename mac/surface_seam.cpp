#include "opennurbs.h"
#include <memory>

extern "C" void* change_surface_seam(const void* input, unsigned directions, const double* uv) {
    const auto* object = static_cast<const ON_Object*>(input);
    const auto* brep = ON_Brep::Cast(object);
    const auto* surface = ON_Surface::Cast(object);
    if (brep && brep->IsSurface()) surface = brep->m_F[0].SurfaceOf();
    if (!surface) return nullptr;

    auto changed = std::make_unique<ON_NurbsSurface>();
    if (!surface->GetNurbForm(*changed)) return nullptr;
    for (int direction = 0; direction < 2; ++direction) {
        if (!(directions & (1u << direction))) continue;
        const auto interval = changed->Domain(direction);
        if (!changed->IsClosed(direction) || !interval.Includes(uv[direction])) return nullptr;
        if (interval.Includes(uv[direction], true) && !changed->ChangeSurfaceSeam(direction, uv[direction]))
            return nullptr;
    }
    changed->CopyUserData(*surface);
    if (!changed->IsValid()) return nullptr;
    if (!brep) return changed.release();

    auto replacement = std::make_unique<ON_Brep>();
    ON_NurbsSurface* owned = changed.release();
    if (!replacement->Create(owned)) {
        if (owned && replacement->m_S.Count() == 0) delete owned;
        return nullptr;
    }
    replacement->CopyUserData(*brep);
    const auto& originalFace = brep->m_F[0];
    auto& face = replacement->m_F[0];
    face.m_bRev = originalFace.m_bRev;
    face.m_face_uuid = originalFace.m_face_uuid;
    face.SetMaterialChannelIndex(originalFace.MaterialChannelIndex());
    face.SetPerFaceColor(originalFace.PerFaceColor());
    face.CopyUserData(originalFace);
    if (!replacement->IsValid()) return nullptr;
    return replacement.release();
}
