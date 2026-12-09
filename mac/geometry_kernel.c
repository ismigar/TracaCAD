// Public C ABI of the MIT-licensed Rhino3dm 8.6.0 NuGet runtime.
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <limits.h>
#include <errno.h>
#include <math.h>

extern void ON_Begin(void);
extern void *ON_ReadBufferArchive(int, unsigned int, int, const unsigned char *);
extern unsigned int ON_Object_ObjectType(const void *);
extern void ON_Object_Delete(void *);
extern bool ON_Object_IsValid(const void *, void *);
extern void *ON_ToSubDParameters_New(int);
extern void ON_ToSubDParameters_Delete(void *);
extern void *ON_SubD_CreateFromMesh(const void *, const void *);
extern void *ON_WriteBufferArchive_NewWriter(const void *, int *, bool, bool, bool, unsigned int *);
extern const unsigned char *ON_WriteBufferArchive_Buffer(void *);
extern unsigned int ON_WriteBufferArchive_OpenNURBSVersion(void *);
extern void ON_WriteBufferArchive_Delete(void *);

typedef struct { uint32_t a; uint16_t b, c; uint8_t d[8]; } geometry_uuid;
typedef struct { int type; int id; } component_index;
extern void *ONX_Model_FromByteArray(int, const unsigned char *);
extern void ONX_Model_Delete(void *);
extern const void *ONX_Model_ModelObjectGeometry(const void *, geometry_uuid);
extern void *ON_Object_Duplicate(const void *);
extern void *ON_ComponentIndexArray_New(void);
extern void ON_ComponentIndexArray_Add(void *, const component_index *);
extern void ON_ComponentIndexArray_Delete(void *);
extern bool ON_SubD_LocalSubdivide(void *, const void *);
extern void ON_SubD_SetEdgeTags(void *, unsigned char, const void *);
extern const void *ON_SubD_SubDEdgeFromComponentIndex(const void *, component_index, unsigned int *);
extern unsigned char ON_SubDEdge_GetEdgeTag(const void *);
extern unsigned int ON_SubD_UpdateAllTagsAndSectorCoefficients(void *, bool);
extern void ON_SubD_ClearEvaluationCache(void *);
extern int ON_Mesh_NgonCount(const void *);
extern void ON_Mesh_SetNgonCount(void *, int);
extern int ON_Mesh_AddPlanarNgons(void *, double, int, int, bool);
// Public openNURBS 8 C++ const methods on ON_SubD from the same arm64 dylib.
extern void subd_color_packs(const void *) __asm__("__ZNK7ON_SubD26SetPerFaceColorsFromPackIdEv");
extern bool subd_has_pack_colors(const void *) __asm__("__ZNK7ON_SubD26HasPerFaceColorsFromPackIdEv");

// ON_SubDEdgeSharpness stores the two endpoint values as an HFA of two floats.
typedef struct { float ends[2]; } subd_sharpness;
extern double sharpness_from_normalized(double) __asm__("__ZN20ON_SubDEdgeSharpness28SharpnessFromNormalizedValueEd");
extern subd_sharpness sharpness_interval(double, double) __asm__("__ZN20ON_SubDEdgeSharpness12FromIntervalEdd");
extern void set_edge_sharpness(void *, subd_sharpness) __asm__("__ZN11ON_SubDEdge22SetSharpnessForExpertsE20ON_SubDEdgeSharpness");
extern subd_sharpness edge_sharpness(const void *, bool) __asm__("__ZNK11ON_SubDEdge9SharpnessEb");

// Use a v8 document as input to preserve n-gons, color, UVs and SubD sharpness.
static void *copy_document_object(const unsigned char *data, int length, unsigned int type) {
    void *doc = ONX_Model_FromByteArray(length, data);
    if (!doc) return NULL;
    uint8_t bytes[16];
    if (fread(bytes, 1, sizeof(bytes), stdin) != sizeof(bytes)) { ONX_Model_Delete(doc); return NULL; }
    geometry_uuid id = { ((uint32_t)bytes[0]<<24) | ((uint32_t)bytes[1]<<16) | ((uint32_t)bytes[2]<<8) | bytes[3],
                         (uint16_t)((bytes[4]<<8) | bytes[5]), (uint16_t)((bytes[6]<<8) | bytes[7]), {0} };
    memcpy(id.d, bytes+8, 8);
    const void *source = ONX_Model_ModelObjectGeometry(doc, id);
    void *copy = source && ON_Object_ObjectType(source) == type ? ON_Object_Duplicate(source) : NULL;
    ONX_Model_Delete(doc);
    return copy;
}

static void *edit_mesh_groups(const unsigned char *data, int length, int mode) {
    void *object = copy_document_object(data, length, mode == 3 ? 0x40000 : 32);
    if (!object) return NULL;
    bool ok = false;
    if (mode == 1) {
        double tolerance = 0.0;
        if (fread(&tolerance, sizeof(tolerance), 1, stdin) == 1 && isfinite(tolerance) && tolerance > 0.0) {
            ok = ON_Mesh_AddPlanarNgons(object, tolerance, 3, 2, true) > 0;
        }
    } else if (mode == 2) {
        if (ON_Mesh_NgonCount(object) > 0) {
            ON_Mesh_SetNgonCount(object, 0);
            ok = ON_Mesh_NgonCount(object) == 0;
        }
    } else {
        subd_color_packs(object);
        ok = subd_has_pack_colors(object);
    }
    if (!ok) { ON_Object_Delete(object); return NULL; }
    return object;
}

static void *edit_components(const unsigned char *data, int length, int count, unsigned char edge_tag) {
    void *subd = copy_document_object(data, length, 0x40000);
    if (!subd) return NULL;
    void *faces = ON_ComponentIndexArray_New();
    bool ok = faces != NULL;
    for (int i = 0; i < count && ok; i++) {
        uint32_t face;
        ok = fread(&face, sizeof(face), 1, stdin) == 1 && face > 0 && face <= INT_MAX;
        if (ok) {
            component_index ci = {edge_tag ? 72 : 73, (int)face}; // ON_COMPONENT_INDEX::subd_edge or subd_face
            if (edge_tag && !ON_SubD_SubDEdgeFromComponentIndex(subd, ci, NULL)) { ok = false; break; }
            ON_ComponentIndexArray_Add(faces, &ci);
        }
    }
    if (ok && edge_tag) {
        ON_SubD_SetEdgeTags(subd, edge_tag, faces);
        ON_SubD_UpdateAllTagsAndSectorCoefficients(subd, false);
        ON_SubD_ClearEvaluationCache(subd);
    } else if (ok) {
        ok = ON_SubD_LocalSubdivide(subd, faces);
    }
    if (faces) ON_ComponentIndexArray_Delete(faces);
    if (!ok) { ON_Object_Delete(subd); return NULL; }
    return subd;
}

static void *edit_edge_weights(const unsigned char *data, int length, int count) {
    void *subd = copy_document_object(data, length, 0x40000);
    if (!subd) return NULL;
    bool ok = true;
    for (int i = 0; i < count && ok; i++) {
        uint32_t id;
        double w[2];
        ok = fread(&id, sizeof(id), 1, stdin) == 1 && id > 0 && id <= INT_MAX &&
             fread(w, sizeof(double), 2, stdin) == 2 &&
             isfinite(w[0]) && w[0] >= 0 && w[0] <= 100 &&
             isfinite(w[1]) && w[1] >= 0 && w[1] <= 100;
        if (!ok) break;
        const void *e = ON_SubD_SubDEdgeFromComponentIndex(subd, (component_index){72, (int)id}, NULL);
        unsigned char tag = e ? ON_SubDEdge_GetEdgeTag(e) : 0;
        if (tag != 1 && tag != 4) { ok = false; break; } // Smooth or SmoothX
        subd_sharpness s = sharpness_interval(sharpness_from_normalized(w[0]/100), sharpness_from_normalized(w[1]/100));
        set_edge_sharpness((void *)e, s);
        subd_sharpness readback = edge_sharpness(e, false);
        ok = readback.ends[0] == s.ends[0] && readback.ends[1] == s.ends[1];
    }
    if (!ok) { ON_Object_Delete(subd); return NULL; }
    ON_SubD_ClearEvaluationCache(subd);
    return subd;
}

extern const void *ON_SubD_FirstEdge(const void *, unsigned int *);
extern const void *ON_SubDEdge_GetNext(const void *, unsigned int *);
extern int ON_SubDEdge_FaceCount(const void *);
extern const void *ON_SubD_FirstVertex(const void *, unsigned int *);
extern const void *ON_SubDVertex_PreviousOrNext(const void *, bool, unsigned int *);
extern const void *ON_SubD_FirstFace(const void *, unsigned int *);
extern const void *ON_SubDFace_GetNext(const void *, unsigned int *);
extern bool ON_SubD_ComponentStatusBool(const void *, int);
extern bool delete_subd_components(void *, const component_index *, size_t) __asm__("__ZN7ON_SubD16DeleteComponentsEPK18ON_COMPONENT_INDEXm");

static void *repair_subd(const unsigned char *data, int length, int flags) {
    void *s = copy_document_object(data, length, 0x40000);
    if (!s) return NULL;
    const size_t max = 150000;
    component_index *bad = malloc(max * sizeof(*bad));
    if (!bad) { ON_Object_Delete(s); return NULL; }
    size_t n = 0;
    unsigned int id;
    for (const void *e = ON_SubD_FirstEdge(s, &id); e && n < max; e = ON_SubDEdge_GetNext(e, &id)) {
        int faces = ON_SubDEdge_FaceCount(e);
        if (faces > 2 || ((flags & 2) && faces == 0) || ON_SubD_ComponentStatusBool(e, 5))
            bad[n++] = (component_index){72, (int)id};
    }
    for (const void *v = ON_SubD_FirstVertex(s, &id); v && n < max; v = ON_SubDVertex_PreviousOrNext(v, true, &id))
        if ((flags & 1) && ON_SubD_ComponentStatusBool(v, 5)) bad[n++] = (component_index){71, (int)id};
    for (const void *f = ON_SubD_FirstFace(s, &id); f && n < max; f = ON_SubDFace_GetNext(f, &id))
        if (ON_SubD_ComponentStatusBool(f, 5)) bad[n++] = (component_index){73, (int)id};
    bool ok = n < max && (!n || delete_subd_components(s, bad, n));
    free(bad);
    if (!ok) { ON_Object_Delete(s); return NULL; }
    ON_SubD_UpdateAllTagsAndSectorCoefficients(s, false);
    ON_SubD_ClearEvaluationCache(s);
    return s;
}

typedef struct { double x, y, z; } subd_point;
extern const void *ON_SubDEdge_GetVertex(const void *, bool, unsigned int *);
extern void ON_SubDVertex_ControlNetPoint(const void *, subd_point *);
extern const void *ON_SubD_SubDFaceFromComponentIndex(const void *, component_index, unsigned int *);
extern const void *ON_SubD_SubDVertexFromComponentIndex(const void *, component_index, unsigned int *);
extern const void *split_subd_edge(void *, void *, subd_point) __asm__("__ZN7ON_SubD9SplitEdgeEP11ON_SubDEdge10ON_3dPoint");
extern const void *split_subd_face(void *, void *, const void *, const void *) __asm__("__ZN7ON_SubD9SplitFaceEP11ON_SubDFacePK13ON_SubDVertexS4_");

static void *split_subd_panels(const unsigned char *data, int length, int count, bool knife) {
    void *s = copy_document_object(data, length, 0x40000);
    if (!s) return NULL;
    const void **cuts = calloc((size_t)count, sizeof(*cuts));
    bool ok = cuts != NULL;
    for (int i=0; ok && i<count; ++i) {
        uint32_t id;
        double t;
        ok = fread(&id,sizeof(id),1,stdin)==1 && id>0 && id<=INT_MAX &&
             fread(&t,sizeof(t),1,stdin)==1 && isfinite(t);
        if (!ok) break;
        if (knife && t == -1) {
            cuts[i] = ON_SubD_SubDVertexFromComponentIndex(s,(component_index){71,(int)id},NULL);
            ok = cuts[i] != NULL;
            continue;
        }
        if (knife ? (t<=0 || t>=1) : (t<0.05-1e-12 || t>0.95+1e-12)) { ok=false; break; }
        const void *edge=ON_SubD_SubDEdgeFromComponentIndex(s,(component_index){72,(int)id},NULL);
        const void *v0=edge?ON_SubDEdge_GetVertex(edge,true,NULL):NULL;
        const void *v1=edge?ON_SubDEdge_GetVertex(edge,false,NULL):NULL;
        if (!v0 || !v1) {ok=false;break;}
        subd_point a,b;
        ON_SubDVertex_ControlNetPoint(v0,&a); ON_SubDVertex_ControlNetPoint(v1,&b);
        subd_point xyz={a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t};
        const void *tail=split_subd_edge(s,(void *)edge,xyz);
        cuts[i]=tail?ON_SubDEdge_GetVertex(tail,true,NULL):NULL;
        ok=cuts[i]!=NULL;
    }
    uint32_t panels=0;
    ok=ok && fread(&panels,sizeof(panels),1,stdin)==1 && panels>0 && panels<=150000;
    unsigned int total_bends=0;
    for(uint32_t i=0;ok && i<panels;i++) {
        uint32_t p[3];
        ok=fread(p,sizeof(*p),3,stdin)==3 && p[0]>0 && p[0]<=INT_MAX &&
           p[1]<(unsigned)count && p[2]<(unsigned)count && p[1]!=p[2];
        if (!ok) break;
        const void *face=ON_SubD_SubDFaceFromComponentIndex(s,(component_index){73,(int)p[0]},NULL);
        const void *new_edge=face?split_subd_face(s,(void *)face,cuts[p[1]],cuts[p[2]]):NULL;
        ok=new_edge!=NULL;
        if (!knife || !ok) continue;
        uint32_t bends;
        ok=fread(&bends,sizeof(bends),1,stdin)==1 && bends<=4096 && total_bends<=150000-bends;
        if (!ok) break;
        total_bends+=bends;
        const void *end=cuts[p[2]];
        for(uint32_t j=0;ok && j<bends;j++) {
            subd_point xyz;
            ok=fread(&xyz,sizeof(xyz),1,stdin)==1 && isfinite(xyz.x)&&isfinite(xyz.y)&&isfinite(xyz.z);
            if (!ok) break;
            const void *tail=split_subd_edge(s,(void *)new_edge,xyz);
            ok=tail!=NULL;
            if(ok && (ON_SubDEdge_GetVertex(tail,true,NULL)==end || ON_SubDEdge_GetVertex(tail,false,NULL)==end)) new_edge=tail;
        }
    }
    free(cuts);
    if(!ok) {ON_Object_Delete(s);return NULL;}
    ON_SubD_UpdateAllTagsAndSectorCoefficients(s,false);
    ON_SubD_ClearEvaluationCache(s);
    return s;
}

static bool read_integer(const char *input, long long min, long long max, long long *value) {
    char *end = NULL;
    errno = 0;
    *value = strtoll(input, &end, 10);
    return *input && *end == '\0' && errno != ERANGE && *value >= min && *value <= max;
}

#include "workflow_model20.h"
#include "hatch_patterns.h"
#include "subd_next.h"

extern int ON_Brep_GetInt(const void *,int);
extern bool valid_brep_face(const void *,int,void *) __asm__("__ZNK7ON_Brep11IsValidFaceEiP10ON_TextLog");

extern void *change_surface_seam(const void *, unsigned, const double *);
extern int divide_surface_creases(const void *, unsigned, double, void **);
static int edit_surface(char **argv, bool creases) {
    long long version, library, length, directions;
    if (!read_integer(argv[2],2,90,&version) || !read_integer(argv[3],INT32_MIN,UINT_MAX,&library) ||
        !read_integer(argv[4],creases?0:1,3,&directions) || !read_integer(argv[5],1,128*1024*1024,&length)) return 2;
    unsigned char *bytes=malloc((size_t)length);
    if (!bytes) return 3;
    ON_Begin();
    void *geometry=fread(bytes,1,(size_t)length,stdin)==(size_t)length
        ? ON_ReadBufferArchive((int)version,(unsigned int)library,(int)length,bytes) : NULL;
    free(bytes);
    if (!geometry) return 4;
    void *result=NULL;
    int status=0;
    if (creases) {
        double angle;
        status=fread(&angle,sizeof angle,1,stdin)==1 && fgetc(stdin)==EOF
            ? divide_surface_creases(geometry,(unsigned)directions,angle,&result) : -1;
    } else {
        double uv[2];
        if (fread(uv,sizeof uv,1,stdin)==1 && isfinite(uv[0]) && isfinite(uv[1]) && fgetc(stdin)==EOF)
            result=change_surface_seam(geometry,(unsigned)directions,uv);
    }
    ON_Object_Delete(geometry);
    if (!result) return creases && status==0 ? 0 : creases && status==-2 ? 10 : 5;
    int archive=80;
    unsigned count=0;
    void *writer=ON_WriteBufferArchive_NewWriter(result,&archive,true,false,false,&count);
    bool ok=writer && count && fprintf(stdout,"%d %d\n",archive,(int32_t)ON_WriteBufferArchive_OpenNURBSVersion(writer))>0 &&
        fwrite(ON_WriteBufferArchive_Buffer(writer),1,count,stdout)==count;
    if (writer) ON_WriteBufferArchive_Delete(writer);
    ON_Object_Delete(result);
    return ok ? 0 : 6;
}

static int invalid_brep_faces(char **argv) {
    long long version, library, length;
    if (!read_integer(argv[2],2,90,&version) || !read_integer(argv[3],INT32_MIN,UINT_MAX,&library) ||
        !read_integer(argv[5],1,128*1024*1024,&length)) return 2;
    unsigned char *bytes=malloc((size_t)length);
    if (!bytes) return 3;
    ON_Begin();
    void *brep=fread(bytes,1,(size_t)length,stdin)==(size_t)length
        ? ON_ReadBufferArchive((int)version,(unsigned int)library,(int)length,bytes) : NULL;
    free(bytes);
    if (!brep) return 4;
    if (ON_Object_ObjectType(brep)!=16 || fgetc(stdin)!=EOF) {ON_Object_Delete(brep);return 5;}
    const int count=ON_Brep_GetInt(brep,1); // idxFaceCount in the public rhino3dm C API.
    bool first=true;
    fputc('[',stdout);
    for (int i=0;i<count;i++) if (!valid_brep_face(brep,i,NULL)) {
        fprintf(stdout,"%s%d",first?"":",",i);first=false;
    }
    fputc(']',stdout);
    ON_Object_Delete(brep);
    return ferror(stdout)?6:0;
}

extern bool ONX_Model_RemoveModelComponent_Id(void *, unsigned char, geometry_uuid);

extern int edit_texture_channel(void *, geometry_uuid, int, bool, const double *,const geometry_uuid *);

extern int extract_mapping_geometry(void *, geometry_uuid, int, int);
extern int match_texture_channels(void *, geometry_uuid, geometry_uuid, int);

static int edit_document_resources(char **argv) {
    const bool materials = strcmp(argv[1],"remove-render-contents")==0;
    const bool remove_channel = strcmp(argv[1],"remove-mapping-channel")==0;
    long long length, count;
    if (!read_integer(argv[5],32,128*1024*1024,&length) ||
        !read_integer(argv[4],1,150000,&count)) return 2;
    unsigned char *bytes=malloc((size_t)length);
    if (!bytes) return 3;
    ON_Begin();
    void *doc=fread(bytes,1,(size_t)length,stdin)==(size_t)length ?
        ONX_Model_FromByteArray((int)length,bytes):NULL;
    free(bytes);
    if (!doc) return 4;
    bool changed=false, ok=true;
    const bool ocs=strcmp(argv[1],"apply-ocs-mapping")==0;
    const bool match=strcmp(argv[1],"match-mapping")==0;
    const bool custom=strcmp(argv[1],"apply-custom-mapping")==0;
    const bool extract=strcmp(argv[1],"extract-custom-mapping")==0;
    int32_t layer=0;
    geometry_uuid source;
    double frame[9];
    int32_t channel=0;
    if (!materials) ok=fread(&channel,sizeof(channel),1,stdin)==1 && (channel>0 || (match && channel==0));
    if (extract && ok) ok=fread(&layer,sizeof(layer),1,stdin)==1 && layer>=0;
    if ((custom || match) && ok) ok=workflow_uuid20(&source);
    if (ocs && ok) {
        ok=fread(frame,sizeof(double),9,stdin)==9;
        for (int i=0; i<9 && ok; i++) ok=isfinite(frame[i]);
    }
    for (long long i=0; i<count && ok; i++) {
        geometry_uuid id;
        if (!workflow_uuid20(&id)) {ok=false; break;}
        if (materials) {
            // ON_ModelComponent::Type::RenderContent in openNURBS 8.
            ok=ONX_Model_RemoveModelComponent_Id(doc,14,id);
            changed=ok;
        } else {
            int result=extract ? extract_mapping_geometry(doc,id,channel,layer) : match ? match_texture_channels(doc,id,source,channel) : edit_texture_channel(doc,id,channel,remove_channel,ocs?frame:NULL,custom?&source:NULL);
            ok=result>=0;
            if (result>0) changed=true;
        }
    }
    ok=ok && fgetc(stdin)==EOF;
    if (ok && !changed) { ONX_Model_Delete(doc); return 0; }
    void *archive=ok?ON_WriteBufferArchive_NewMemoryWriter(80):NULL;
    ok=archive && ONX_Model_ToByteArray(doc,archive,80,UINT_MAX,UINT_MAX,true);
    if (ok) {
        const unsigned char *out=ON_WriteBufferArchive_Buffer(archive);
        unsigned int size=ON_WriteBufferArchive_SizeOfArchive(archive);
        ok=out && size>=32 && fwrite(out,1,size,stdout)==size;
    }
    if (archive) ON_WriteBufferArchive_Delete(archive);
    ONX_Model_Delete(doc);
    return ok?0:5;
}

extern int write_custom_mesh_primitive(void *, const char *);

static int read_custom_meshes(int argc, char **argv) {
    long long length;
    if (!read_integer(argv[2],32,128*1024*1024,&length)) return 2;
    unsigned char *bytes=malloc((size_t)length);
    if (!bytes) return 3;
    ON_Begin();
    void *doc=fread(bytes,1,(size_t)length,stdin)==(size_t)length && fgetc(stdin)==EOF ?
        ONX_Model_FromByteArray((int)length,bytes):NULL;
    free(bytes);
    if (!doc) return 4;
    int status=0;
    fputc('[',stdout);
    for (int i=3;i<argc && !status;++i) {
        if (i>3) fputc(',',stdout);
        status=write_custom_mesh_primitive(doc,argv[i]);
    }
    fputc(']',stdout);
    ONX_Model_Delete(doc);
    return status;
}

extern int read_layout_views(const void *);
extern int sign_layout_views(const void *);
extern int purge_unused_components(void *, int, const char *);
extern int append_layout_views(void *, int);
extern int write_section_views(void *, int);
extern int write_section_clip_settings(void *, int);
extern int export_layout_views(void *, int);
extern int import_layout_views(void *, int, int);
extern int change_layout_space(void *, int);
extern int named_section_styles(void *, bool);
extern int transfer_named_section_styles(void *, bool, int);
extern int paste_named_section_objects(void *, int);
extern int refresh_embedded_block(void *, int);
extern int rebuild_brep_edges(void *, int);
static int edit_or_read_document(char **argv) {
    long long length;
    if(!read_integer(argv[5],32,128*1024*1024,&length))return 2;
    unsigned char *bytes=malloc((size_t)length);
    if(!bytes)return 3;
    ON_Begin();
    void *doc=fread(bytes,1,(size_t)length,stdin)==(size_t)length?
        ONX_Model_FromByteArray((int)length,bytes):NULL;
    free(bytes);
    if(!doc)return 4;
    int status=0;
    const bool layouts=strcmp(argv[1],"layout-write")==0;
    const bool sections=strcmp(argv[1],"section-views-write")==0;
    const bool clip_settings=strcmp(argv[1],"section-clip-write")==0;
    const bool export_pages=strcmp(argv[1],"layout-export")==0;
    const bool import_pages=strcmp(argv[1],"layout-import")==0;
    const bool detach_styles=strcmp(argv[1],"section-styles-detach")==0;
    const bool attach_styles=strcmp(argv[1],"section-styles-attach")==0;
    const bool transfer_styles=detach_styles||attach_styles;
    const bool list_styles=strcmp(argv[1],"section-styles-read")==0;
    const bool edit_style=strcmp(argv[1],"section-styles-edit")==0;
    const bool purge=strcmp(argv[1],"purge-unused")==0;
    const bool paste=strcmp(argv[1],"paste-named-section-objects")==0;
    const bool refresh_block=strcmp(argv[1],"refresh-embedded-block")==0;
    const bool rebuild_edges=strcmp(argv[1],"rebuild-brep-edges")==0;
    const int version=(rebuild_edges || import_pages || transfer_styles || edit_style || purge || paste || refresh_block) && strcmp(argv[2],"90")==0 ? 90 : 80;
    const bool change_space=strcmp(argv[1],"layout-change-space")==0;
    if (layouts || sections || clip_settings || export_pages || import_pages || change_space || transfer_styles || edit_style || purge || paste || refresh_block || rebuild_edges) {
        long long categories;
        char active[37]={0};
        const bool page_operation=layouts||sections||clip_settings||export_pages||import_pages||change_space||paste||refresh_block;
        const bool valid=rebuild_edges ? read_integer(argv[4],1,4096,&categories) : paste ? version==90 && read_integer(argv[4],1,65536,&categories) :
            edit_style ? version==90 && read_integer(argv[4],1,1,&categories) :
            transfer_styles ? version==90 && read_integer(argv[4],0,attach_styles?65536:0,&categories) :
            read_integer(argv[4],1,(sections||clip_settings)?8192:change_space?1024:page_operation?128:511,&categories) &&
            (page_operation || (fread(active,1,36,stdin)==36 && fgetc(stdin)==EOF));
        const int result=!valid?-1:rebuild_edges?rebuild_brep_edges(doc,(int)categories):refresh_block?refresh_embedded_block(doc,version):paste?paste_named_section_objects(doc,(int)categories):
            edit_style?named_section_styles(doc,true):transfer_styles?transfer_named_section_styles(doc,attach_styles,(int)categories):layouts?append_layout_views(doc,(int)categories):
            sections?write_section_views(doc,(int)categories):
            clip_settings?write_section_clip_settings(doc,(int)categories):
            export_pages?export_layout_views(doc,(int)categories):import_pages?import_layout_views(doc,(int)categories,version):
            change_space?change_layout_space(doc,(int)categories):purge_unused_components(doc,(int)categories,active);
        if (result<0) status=5;
        if (result>0) {
            void *archive=ON_WriteBufferArchive_NewMemoryWriter(version);
            bool ok=archive && ONX_Model_ToByteArray(doc,archive,version,UINT_MAX,UINT_MAX,true);
            if (ok) {
                const unsigned char *out=ON_WriteBufferArchive_Buffer(archive);
                unsigned int size=ON_WriteBufferArchive_SizeOfArchive(archive);
                ok=out && size>=32 && fwrite(out,1,size,stdout)==size;
            }
            if (archive) ON_WriteBufferArchive_Delete(archive);
            if (!ok) status=5;
        }
    } else {
        status=list_styles?(named_section_styles(doc,false)==0?0:5):strcmp(argv[1],"layout-signatures")==0?sign_layout_views(doc):read_layout_views(doc);
    }
    ONX_Model_Delete(doc);
    return status;
}

int main(int argc, char **argv) {
    if(argc==6 && (strcmp(argv[1],"layout-read")==0 || strcmp(argv[1],"layout-signatures")==0 ||
       strcmp(argv[1],"layout-write")==0 || strcmp(argv[1],"section-views-write")==0 || strcmp(argv[1],"section-clip-write")==0 ||
       strcmp(argv[1],"layout-export")==0 || strcmp(argv[1],"layout-import")==0 ||
       strcmp(argv[1],"section-styles-detach")==0 || strcmp(argv[1],"section-styles-attach")==0 ||
       strcmp(argv[1],"section-styles-read")==0 || strcmp(argv[1],"section-styles-edit")==0 ||
       strcmp(argv[1],"paste-named-section-objects")==0 || strcmp(argv[1],"refresh-embedded-block")==0 ||
       strcmp(argv[1],"layout-change-space")==0 || strcmp(argv[1],"purge-unused")==0 ||
       strcmp(argv[1],"rebuild-brep-edges")==0))
        return edit_or_read_document(argv);
    if(argc>=4 && strcmp(argv[1],"read-custom-meshes")==0) return read_custom_meshes(argc,argv);
    if(argc==6 && (strcmp(argv[1],"remove-render-contents")==0 ||
       strcmp(argv[1],"remove-mapping-channel")==0 || strcmp(argv[1],"apply-surface-mapping")==0 || strcmp(argv[1],"apply-ocs-mapping")==0 || strcmp(argv[1],"apply-custom-mapping")==0 || strcmp(argv[1],"match-mapping")==0 || strcmp(argv[1],"extract-custom-mapping")==0))
        return edit_document_resources(argv);
    if(argc==6 && strcmp(argv[1],"surface-seam")==0)return edit_surface(argv,false);
    if(argc==6 && strcmp(argv[1],"divide-surface-creases")==0)return edit_surface(argv,true);
    if(argc==6 && strcmp(argv[1],"brep-invalid-faces")==0)return invalid_brep_faces(argv);
    if(argc==6 && strcmp(argv[1],"hatch-write-lines")==0)return hatch_command(argv,true);
    if(argc==6 && strcmp(argv[1],"hatch-read-lines")==0)return hatch_command(argv,false);
    if(argc==4 && strcmp(argv[1],"block-add-20")==0) return workflow_block_members20(argv,false);
    if(argc==5 && strcmp(argv[1],"block-replace-20")==0) return workflow_block_members20(argv,true);
    long long version, library, preset, length;
    if (argc != 6) return 2;
    bool refine = strcmp(argv[1], "refine-subd") == 0;
    unsigned char edge_tag = strcmp(argv[1], "crease-subd") == 0 ? 2 : strcmp(argv[1], "smooth-subd") == 0 ? 1 : 0;
    bool weights = strcmp(argv[1], "subd-edge-weights") == 0;
    bool repair = strcmp(argv[1], "subd-repair") == 0;
    bool knife = strcmp(argv[1], "subd-knife") == 0;
    bool expand = knife || strcmp(argv[1], "subd-expand-strip") == 0;
    bool corners = strcmp(argv[1], "subd-corner-vertices") == 0;
    bool packing = strcmp(argv[1], "subd-pack-grid") == 0;
    bool reflect = strcmp(argv[1], "subd-reflect-net") == 0;
    bool bevel = reflect || strcmp(argv[1], "subd-bevel-net") == 0;
    bool edit = refine || edge_tag || weights || expand || corners || packing || bevel;
    int groups = strcmp(argv[1], "mesh-add-ngons") == 0 ? 1 : strcmp(argv[1], "mesh-delete-ngons") == 0 ? 2 : strcmp(argv[1], "subd-color-packs") == 0 ? 3 : 0;
    if ((!edit && !groups && !repair && strcmp(argv[1], "mesh-to-subd") != 0) ||
        !read_integer(argv[2], 2, 90, &version) ||
        !read_integer(argv[3], INT32_MIN, UINT_MAX, &library) ||
        !read_integer(argv[4], edit ? 1 : 0, edit ? 150000 : 3, &preset) ||
        !read_integer(argv[5], 1, 128 * 1024 * 1024, &length)) return 2;

    unsigned char *data = malloc((size_t)length);
    if (!data) return 3;
    if (fread(data, 1, (size_t)length, stdin) != (size_t)length) {
        free(data);
        return 3;
    }

    ON_Begin();
    void *subd = NULL;
    if (corners) subd = corner_vertices(data,(int)length,(unsigned)preset);
    else if (packing) subd = pack_grid(data,(int)length,(unsigned)preset);
    else if (bevel) subd = bevel_control_net(data,(int)length,(unsigned)preset,reflect);
    else if (expand) {
        subd = split_subd_panels(data, (int)length, (int)preset, knife);
    } else if (repair) {
        subd = repair_subd(data, (int)length, (int)preset);
    } else if (groups) {
        subd = edit_mesh_groups(data, (int)length, groups);
    } else if (weights) {
        subd = edit_edge_weights(data, (int)length, (int)preset);
    } else if (edit) {
        subd = edit_components(data, (int)length, (int)preset, edge_tag);
    } else {
        void *mesh = ON_ReadBufferArchive((int)version, (unsigned int)library, (int)length, data);
        if (mesh && ON_Object_ObjectType(mesh) == 32 && ON_Object_IsValid(mesh, NULL)) {
            void *parameters = ON_ToSubDParameters_New((int)preset);
            subd = ON_SubD_CreateFromMesh(mesh, parameters);
            ON_ToSubDParameters_Delete(parameters);
        }
        if (mesh) ON_Object_Delete(mesh);
    }
    free(data);
    if (!subd || ((bevel || packing || corners) && fgetc(stdin)!=EOF) || !ON_Object_IsValid(subd, NULL)) {
        if (subd) ON_Object_Delete(subd);
        return 5;
    }

    int archive = 80;
    unsigned int count = 0;
    void *writer = ON_WriteBufferArchive_NewWriter(subd, &archive, true, false, false, &count);
    if (!writer || !count) {
        if (writer) ON_WriteBufferArchive_Delete(writer);
        ON_Object_Delete(subd);
        return 6;
    }
    unsigned char *packed = packing ? finish_packing(subd,writer,&count) : NULL;
    if (packing && !packed) { ON_WriteBufferArchive_Delete(writer);ON_Object_Delete(subd);return 8; }
    int header = fprintf(stdout, "%d %d\n", archive, (int32_t)ON_WriteBufferArchive_OpenNURBSVersion(writer));
    size_t written = 0;
    if (header > 0) written = fwrite(packed ? packed : ON_WriteBufferArchive_Buffer(writer), 1, count, stdout);
    free(packed);
    ON_WriteBufferArchive_Delete(writer);
    ON_Object_Delete(subd);
    return written == count ? 0 : 7;
}
