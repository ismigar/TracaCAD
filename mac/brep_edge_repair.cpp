#include "opennurbs.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <memory>
#include <vector>

namespace {
using Cubic = std::array<ON_3dPoint, 4>;
struct Span {
    double end;
    Cubic points;
};

bool lifted_point(const ON_BrepTrim& trim, const ON_Surface& surface, double t,
                  ON_3dPoint& point, ON_3dVector& tangent, int side = 0) {
    ON_3dPoint uv;
    ON_3dVector direction, du, dv;
    if (!trim.Ev1Der(t, uv, direction, side) ||
        !surface.Ev1Der(uv.x, uv.y, point, du, dv)) return false;
    tangent = direction.x * du + direction.y * dv;
    return point.IsValid() && tangent.IsValid();
}

bool fit_span(const ON_BrepTrim& trim, const ON_Surface& surface, double a, double b,
              double tolerance, unsigned depth, std::vector<Span>& spans) {
    ON_3dVector first, last;
    Cubic p;
    if (!lifted_point(trim, surface, a, p[0], first, 1) ||
        !lifted_point(trim, surface, b, p[3], last, -1)) return false;
    p[1] = p[0] + ((b-a)/3) * first;
    p[2] = p[3] - ((b-a)/3) * last;
    for (unsigned sample = 1; sample < 8; ++sample) {
        const double s = sample/8.0, r = 1-s;
        const ON_3dPoint estimate = (r*r*r)*p[0] + (3*r*r*s)*p[1] + (3*r*s*s)*p[2] + (s*s*s)*p[3];
        ON_3dPoint exact;
        ON_3dVector tangent;
        if (!lifted_point(trim, surface, a+s*(b-a), exact, tangent)) return false;
        if (exact.DistanceTo(estimate) > tolerance) {
            const double mid = a+(b-a)/2;
            return depth < 16 && mid > a && mid < b &&
                fit_span(trim, surface, a, mid, tolerance, depth+1, spans) &&
                fit_span(trim, surface, mid, b, tolerance, depth+1, spans);
        }
    }
    if (spans.size() >= 4096) return false;
    spans.push_back({b,p});
    return true;
}

std::unique_ptr<ON_Curve> lift_trim(const ON_BrepTrim& trim, const ON_Surface& surface,
                                    double tolerance) {
    if (ON_PlaneSurface::Cast(&surface)) {
        auto curve = std::make_unique<ON_NurbsCurve>();
        ON_3dPoint origin;
        ON_3dVector du, dv;
        if (!surface.Ev1Der(0,0,origin,du,dv) || !trim.GetNurbForm(*curve) ||
            !curve->ChangeDimension(3)) return {};
        ON_Xform matrix(1.0);
        for (int i = 0; i < 3; ++i) {
            matrix[i][0] = du[i];
            matrix[i][1] = dv[i];
            matrix[i][3] = origin[i];
        }
        if (!curve->Transform(matrix)) return {};
        return curve;
    }
    const int count = trim.SpanCount();
    if (count < 1 || count > 4096) return {};
    std::vector<double> knots(count+1);
    if (!trim.GetSpanVector(knots.data())) return {};
    std::vector<Span> spans;
    for (int i = 0; i < count; ++i)
        if (!fit_span(trim, surface, knots[i], knots[i+1], tolerance/4, 0, spans)) return {};
    auto curve = std::make_unique<ON_NurbsCurve>(3, false, 4, 3*int(spans.size())+1);
    if (!curve->SetCV(0, spans.front().points[0])) return {};
    for (int j = 0; j < 3; ++j)
        if (!curve->SetKnot(j, knots.front())) return {};
    for (size_t i = 0; i < spans.size(); ++i) {
        for (int j = 0; j < 3; ++j)
            if (!curve->SetCV(3*int(i)+j+1, spans[i].points[j+1]) ||
                !curve->SetKnot(3*int(i)+j+3, spans[i].end)) return {};
    }
    return curve;
}

int rebuild_edges(ON_Brep& brep, double tolerance) {
    struct Replacement {
        int edge;
        std::unique_ptr<ON_Curve> curve;
    };
    std::vector<Replacement> replacements;
    std::vector<bool> touched(brep.m_V.Count());
    for (int edgeIndex = 0; edgeIndex < brep.m_E.Count(); ++edgeIndex) {
        auto& edge = brep.m_E[edgeIndex];
        if (edge.m_edge_index < 0 || edge.m_ti.Count() != 1) continue;
        const auto* trim = brep.Trim(edge.m_ti[0]);
        const auto* face = trim ? trim->Face() : nullptr;
        const auto* surface = face ? face->SurfaceOf() : nullptr;
        if (!surface) return -1;

        // Leave an edge alone when its samples already track the original trim.
        bool changed = false;
        const auto domain = edge.Domain();
        const auto trimDomain = trim->Domain();
        for (unsigned i = 0; i <= 32; ++i) {
            ON_3dPoint point;
            ON_3dVector tangent;
            const double fraction = i/32.0;
            if (!lifted_point(*trim, *surface, trimDomain.ParameterAt(trim->m_bRev3d ? 1-fraction : fraction),
                              point, tangent)) return -1;
            if (point.DistanceTo(edge.PointAt(domain.ParameterAt(fraction))) > tolerance) {
                changed = true;
                break;
            }
        }
        if (!changed) continue;
        auto curve = lift_trim(*trim, *surface, tolerance);
        if (!curve || (trim->m_bRev3d && !curve->Reverse()) ||
            !curve->SetDomain(domain.Min(), domain.Max())) return -1;
        for (int index : edge.m_vi) {
            if (index < 0 || index >= brep.m_V.Count()) return -1;
            touched[index] = true;
        }
        replacements.push_back({edge.m_edge_index,std::move(curve)});
    }
    if (replacements.empty()) return 0;
    for (auto& replacement : replacements) {
        auto& edge = brep.m_E[replacement.edge];
        const int index = brep.AddEdgeCurve(replacement.curve.release());
        if (!brep.SetEdgeCurve(edge, index)) return -1;
        edge.m_tolerance = tolerance;
    }
    for (int vertexIndex = 0; vertexIndex < brep.m_V.Count(); ++vertexIndex) {
        auto& vertex = brep.m_V[vertexIndex];
        if (vertex.m_vertex_index < 0 || !touched[vertex.m_vertex_index]) continue;
        ON_3dPoint location;
        bool assigned = false;
        for (int i = 0; i < vertex.m_ei.Count(); ++i) {
            const auto* edge = brep.Edge(vertex.m_ei[i]);
            if (!edge) return -1;
            // A closed edge can contribute both endpoints to this vertex.
            for (int end = 0; end < 2; ++end) {
                if (edge->m_vi[end] != vertex.m_vertex_index) continue;
                const auto point = end == 0 ? edge->PointAtStart() : edge->PointAtEnd();
                if (!point.IsValid()) return -1;
                if (!assigned) { location = point; assigned = true; }
                else if (location.DistanceTo(point) > tolerance) return -1;
            }
        }
        if (!assigned) return -1;
        vertex.point = location;
        if (!brep.SetVertexTolerance(vertex)) return -1;
    }
    brep.CullUnused3dCurves();
    brep.DestroyRuntimeCache();
    return int(replacements.size());
}
}

extern "C" int rebuild_brep_edges(void* document, int count) {
    auto& model = *static_cast<ONX_Model*>(document);
    double tolerance;
    if (std::fread(&tolerance, sizeof tolerance, 1, stdin) != 1 ||
        !std::isfinite(tolerance) || tolerance <= 0) return -1;
    int total = 0;
    for (int i = 0; i < count; ++i) {
        char id[37]{};
        if (std::fread(id, 1, 36, stdin) != 36) return -1;
        const auto& object = model.ModelGeometryComponentFromId(ON_UuidFromString(id));
        if (object.IsEmpty()) return -1;
        auto* brep = ON_Brep::Cast(object.ExclusiveGeometry());
        if (!brep) continue;
        const int result = rebuild_edges(*brep, tolerance);
        if (result < 0) return -1;
        total += result;
    }
    return std::fgetc(stdin) == EOF ? total : -1;
}
