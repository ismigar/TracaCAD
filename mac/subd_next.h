// The C++ methods below are the public openNURBS 8 interfaces in the pinned
// arm64 Rhino3dm NuGet library. The numbers on the wire are little endian.
typedef struct { double x,y; } pack_uv;
typedef struct { uint64_t words[12]; } packing_hash; // sizeof(ON_SubDHash) = 96, alignment = 8.
extern unsigned int tag_vertices(void *,const component_index *,size_t,unsigned char) __asm__("__ZN7ON_SubD13SetVertexTagsEPK18ON_COMPONENT_INDEXm16ON_SubDVertexTag");
extern unsigned char ON_SubDVertex_GetVertexTag(const void *);
extern void set_pack_id(void *,unsigned int) __asm__("__ZN11ON_SubDFace19SetPackIdForExpertsEj");
extern bool set_pack_rect(void *,pack_uv,pack_uv,int) __asm__("__ZN11ON_SubDFace21SetPackRectForExpertsE10ON_2dPoint11ON_2dVectori");
extern packing_hash packing_topology(const void *) __asm__("__ZNK7ON_SubD23FacePackingTopologyHashEv");
extern packing_hash current_topology(unsigned char,const void *) __asm__("__ZN11ON_SubDHash6CreateE15ON_SubDHashTypeRK7ON_SubD");
extern geometry_uuid packing_uuid(const void *) __asm__("__ZNK7ON_SubD13FacePackingIdEv");
extern const geometry_uuid default_packing_uuid __asm__("__ZN7ON_SubD20DefaultFacePackingIdE");
extern uint32_t ON_CRC32(uint32_t,size_t,const void *);
extern bool write_hash(const packing_hash *,void *) __asm__("__ZNK11ON_SubDHash5WriteER16ON_BinaryArchive");
extern size_t buffer_count(const void *) __asm__("__ZNK24ON_Write3dmBufferArchive13SizeOfArchiveEv");
extern void clear_subd(void *) __asm__("__ZN7ON_SubD5ClearEv");
extern void *add_vertex_id(void *,unsigned,unsigned char,const double *,unsigned,unsigned) __asm__("__ZN7ON_SubD19AddVertexForExpertsEj16ON_SubDVertexTagPKdjj");
extern void *add_edge_id(void *,unsigned,unsigned char,void *,double,void *,double,unsigned) __asm__("__ZN7ON_SubD17AddEdgeForExpertsEj14ON_SubDEdgeTagP13ON_SubDVertexdS2_dj");
extern void *add_face_id(void *,unsigned,const uintptr_t *,unsigned) __asm__("__ZN7ON_SubD17AddFaceForExpertsEjPK14ON_SubDEdgePtrj");
extern bool face_tex_set(const void *) __asm__("__ZNK11ON_SubDFace19TexturePointsAreSetEv");
extern unsigned int face_pack_id(const void *) __asm__("__ZNK11ON_SubDFace6PackIdEv");
extern bool face_pack_is_set(const void *) __asm__("__ZNK11ON_SubDFace13PackRectIsSetEv");
extern pack_uv face_pack_origin(const void *) __asm__("__ZNK11ON_SubDFace14PackRectOriginEv");
extern pack_uv face_pack_size(const void *) __asm__("__ZNK11ON_SubDFace12PackRectSizeEv");
extern int face_pack_rotation(const void *) __asm__("__ZNK11ON_SubDFace23PackRectRotationDegreesEv");
extern int face_material(const void *) __asm__("__ZNK11ON_SubDFace20MaterialChannelIndexEv");
extern void set_face_material(void *,int) __asm__("__ZNK11ON_SubDFace23SetMaterialChannelIndexEi");
typedef struct { double x,y,z; } face_uvw;
extern face_uvw face_texture_point(const void *,unsigned) __asm__("__ZNK11ON_SubDFace12TexturePointEj");
extern bool add_face_texture(const void *,const void *,const face_uvw *,size_t) __asm__("__ZNK7ON_SubD20AddFaceTexturePointsEPK11ON_SubDFacePK10ON_3dPointm");
extern bool subd_has_material_channels(const void *) __asm__("__ZNK7ON_SubD32HasPerFaceMaterialChannelIndicesEv");
extern bool ON_SubDFace_GetPerFaceColor(const void *,int *);
extern void ON_SubDFace_SetPerFaceColor(void *,int);
extern bool in_symmetry_set(const void *) __asm__("__ZNK20ON_SubDComponentBase13InSymmetrySetEv");

static bool get_id(uint32_t *v) { return fread(v,sizeof(*v),1,stdin)==1 && *v>0 && *v<=INT_MAX; }
static void *corner_vertices(const unsigned char *doc,int length,unsigned int count) {
    if (count!=2) return NULL;
    void *s=copy_document_object(doc,length,0x40000);
    if (!s) return NULL;
    component_index ci[2]; const void *vertices[2];
    for (unsigned i=0;i<count;i++) {
        uint32_t id;
        if (!get_id(&id)) goto failed;
        ci[i]=(component_index){71,(int)id};
        vertices[i]=ON_SubD_SubDVertexFromComponentIndex(s,ci[i],NULL);
        if (!vertices[i]) goto failed;
    }
    tag_vertices(s,ci,count,3);
    for (unsigned i=0;i<count;i++) if (ON_SubDVertex_GetVertexTag(vertices[i])!=3) goto failed;
    ON_SubD_UpdateAllTagsAndSectorCoefficients(s,false); ON_SubD_ClearEvaluationCache(s); return s;
failed:
    ON_Object_Delete(s);return NULL;
}

static void *pack_grid(const unsigned char *doc,int length,unsigned count) {
    void *s=copy_document_object(doc,length,0x40000);
    if (!s) return NULL;
    geometry_uuid algorithm=packing_uuid(s);
    // Existing custom and sphere-specific atlas identities require their own layouts.
    const geometry_uuid nil={0};
    if (memcmp(&algorithm,&nil,sizeof(algorithm))!=0 && memcmp(&algorithm,&default_packing_uuid,sizeof(algorithm))!=0) goto failed;
    unsigned int object_faces=0;
    for (const void *f=ON_SubD_FirstFace(s,NULL); f; f=ON_SubDFace_GetNext(f,NULL)) ++object_faces;
    if (count!=object_faces) goto failed;
    uint32_t prior=0;
    for (unsigned i=0;i<count;i++) {
        uint32_t face,id,rotation;pack_uv origin,size;
        if (!get_id(&face)||face<=prior||!get_id(&id)||fread(&origin,sizeof(origin),1,stdin)!=1||
            fread(&size,sizeof(size),1,stdin)!=1||fread(&rotation,sizeof(rotation),1,stdin)!=1||
            rotation!=0||!(origin.x>=0&&origin.y>=0&&size.x>0&&size.y>0&&
            origin.x+size.x<=1.000000001&&origin.y+size.y<=1.000000001)) goto failed;
        void *f=(void *)ON_SubD_SubDFaceFromComponentIndex(s,(component_index){73,(int)face},NULL);
        if (!f) goto failed;
        set_pack_id(f,id);
        if (!set_pack_rect(f,origin,size,(int)rotation)) goto failed;
        prior=face;
    }
    return s;
failed:
    ON_Object_Delete(s);return NULL;
}
static uint32_t uint_at(const unsigned char *p){uint32_t x;memcpy(&x,p,sizeof(x));return x;}
static size_t chunk_end(const unsigned char *b,size_t size,size_t start,uint32_t type){
    uint64_t n=0;
    if (start>size || size-start<12 || uint_at(b+start)!=type) return 0;
    memcpy(&n,b+start+4,sizeof(n));
    if(n>size-start-12)return 0;
    return start+12+(size_t)n;
}
static void grow_chunk(unsigned char *b,size_t start,size_t add){
    uint64_t length;memcpy(&length,b+start+4,sizeof(length));length+=add;memcpy(b+start+4,&length,sizeof(length));
}
static unsigned char *finish_packing(const void *s,void *writer,unsigned *count_ptr) {
    const size_t count=*count_ptr;
    const packing_hash old=packing_topology(s),fresh=current_topology(1,s);
    if (!write_hash(&old,writer)) return NULL;
    size_t mid=buffer_count(writer);
    if (!write_hash(&fresh,writer)) return NULL;
    size_t end=buffer_count(writer);
    if(mid<=count||end<=mid) return NULL;
    const size_t oldlen=mid-count,newlen=end-mid;
    if(oldlen>newlen || newlen>1024 || count>UINT_MAX-newlen) return NULL;
    const unsigned char *b=ON_WriteBufferArchive_Buffer(writer);
    // ON_SubD::Write v1 -> ON_SubDimple::Write 1.4. The final fields are the
    // packing UUID, a synchronization byte and the nested ON_SubDHash archive.
    const size_t outer=chunk_end(b,count,0,0x27ffa),class_data=chunk_end(b,count,12,0x2fffb);
    if(outer!=count || !class_data) return NULL;
    const size_t payload=class_data+12,ce=chunk_end(b,count,class_data,0x2fffc);
    if(!ce||ce<payload+25||b[payload]!=1) return NULL;
    const size_t sub=payload+1,subend=chunk_end(b,ce,sub,0x40008000);
    if(!subend||uint_at(b+sub+12)!=1||uint_at(b+sub+16)!=4||subend<sub+41+oldlen) return NULL;
    const size_t pos=subend-4-oldlen,add=newlen-oldlen,uuid_at=pos-17;
    const geometry_uuid original=packing_uuid(s);
    if(chunk_end(b,subend,pos,0x40008000)!=subend-4 || memcmp(b+pos,b+count,oldlen)!=0 ||
       memcmp(b+uuid_at,&original,sizeof(original))!=0 || b[pos-1]>1) return NULL;
    unsigned char *out=malloc(count+add);
    if(!out) return NULL;
    memcpy(out,b,pos);memcpy(out+pos,b+mid,newlen);memcpy(out+pos+newlen,b+pos+oldlen,count-pos-oldlen);
    if(add){grow_chunk(out,0,add);grow_chunk(out,class_data,add);grow_chunk(out,sub,add);}
    if(memcmp(b+uuid_at,&default_packing_uuid,sizeof(original))!=0){
        // openNURBS omits nested chunks from the parent's CRC. This 17-byte field
        // is the complete primitive suffix. Equal-length suffix CRC differences
        // do not depend on the common prefix.
        memcpy(out+uuid_at,&default_packing_uuid,sizeof(original));
        const uint32_t crc=uint_at(b+subend-4)^ON_CRC32(0,17,b+uuid_at)^ON_CRC32(0,17,out+uuid_at);
        memcpy(out+subend+add-4,&crc,sizeof(crc));
    }
    *count_ptr=(unsigned)(count+add);
    return out;
}

static void *bevel_control_net(const unsigned char *doc,int length,unsigned nvertices,bool reflect) {
    void *original=copy_document_object(doc,length,0x40000);
    if (!original) return NULL;
    void *s=NULL,**vs=NULL,**es=NULL; bool ok=false;
    uint32_t ne,nf;
    if(!get_id(&ne)||!get_id(&nf)||ne>300000||nf>150000||(!reflect&&subd_has_material_channels(original)))goto done;
    for(const void *f=ON_SubD_FirstFace(original,NULL);f;f=ON_SubDFace_GetNext(f,NULL))
        if(!reflect&&(face_tex_set(f)||in_symmetry_set(f)))goto done;
    vs=calloc(nvertices,sizeof(*vs));es=calloc(ne,sizeof(*es));
    s=ON_Object_Duplicate(original);
    if(!vs||!es||!s)goto done;
    clear_subd(s);
    // Keep the old geometric object and its user data, then reconstruct the
    // control net with explicit component IDs. Only the selected edges change.
    for(unsigned i=0;i<nvertices;i++){
        uint32_t id;double p[3];
        if(!get_id(&id)||fread(p,sizeof(double),3,stdin)!=3||!isfinite(p[0])||!isfinite(p[1])||!isfinite(p[2]))goto done;
        uint32_t source=id;
        if(reflect&&!get_id(&source))goto done;
        const void *v=ON_SubD_SubDVertexFromComponentIndex(original,(component_index){71,(int)source},NULL);
        if(reflect&&!v)goto done;
        unsigned char tag=v?ON_SubDVertex_GetVertexTag(v):1;
        vs[i]=add_vertex_id(s,id,tag,p,0,0);
        if(!vs[i] || ON_SubD_SubDVertexFromComponentIndex(s,(component_index){71,(int)id},NULL)!=vs[i])goto done;
    }
    for(unsigned i=0;i<ne;i++){
        uint32_t row[4];
        if(fread(row,sizeof(row[0]),4,stdin)!=4||!row[0]||row[0]>INT_MAX||row[1]>=nvertices||
           row[2]>=nvertices||row[1]==row[2]||!(row[3]==1||row[3]==2))goto done;
        const void *source=NULL;
        unsigned char tag=row[3]==1?2:1;
        if(reflect){
            uint32_t eid;
            if(!get_id(&eid))goto done;
            source=ON_SubD_SubDEdgeFromComponentIndex(original,(component_index){72,(int)eid},NULL);
            if(!source)goto done;
            if(ON_SubDEdge_GetEdgeTag(source)==2&&ON_SubDEdge_FaceCount(source)==2)tag=2;
        }
        es[i]=add_edge_id(s,row[0],tag,vs[row[1]],-8883.,vs[row[2]],-8883.,row[3]);
        if(!es[i]||ON_SubD_SubDEdgeFromComponentIndex(s,(component_index){72,(int)row[0]},NULL)!=es[i])goto done;
        if(source&&tag==1)set_edge_sharpness(es[i],edge_sharpness(source,false));
    }
    for(unsigned i=0;i<nf;i++){
        uint32_t id,n;uintptr_t ptrs[4];
        if(!get_id(&id)||!get_id(&n)||(n!=3&&n!=4))goto done;
        uint32_t source=id;
        if(reflect&&(fread(&source,sizeof(source),1,stdin)!=1||source>INT_MAX))goto done;
        for(unsigned j=0;j<n;j++){
            int32_t e;
            if(fread(&e,sizeof(e),1,stdin)!=1||!e||e==INT32_MIN||(uint32_t)abs(e)>ne)goto done;
            // ON_SubDEdgePtr::Create(edge, direction) stores direction in bit 0.
            ptrs[j]=(uintptr_t)es[abs(e)-1]|(e<0?1u:0u);
        }
        void *f=add_face_id(s,id,ptrs,n);
        if(!f||ON_SubD_SubDFaceFromComponentIndex(s,(component_index){73,(int)id},NULL)!=f)goto done;
        const void *old=source?ON_SubD_SubDFaceFromComponentIndex(original,(component_index){73,(int)source},NULL):NULL;
        if(reflect&&source&&!old)goto done;
        if(reflect&&old){
            set_pack_id(f,face_pack_id(old));
            if(face_pack_is_set(old)&&!set_pack_rect(f,face_pack_origin(old),face_pack_size(old),face_pack_rotation(old)))goto done;
            set_face_material(f,face_material(old));
            if(face_tex_set(old)){
                face_uvw uv[4];
                for(unsigned j=0;j<n;j++)uv[j]=face_texture_point(old,j);
                if(!add_face_texture(s,f,uv,n))goto done;
            }
        }
        int argb;
        if(old&&ON_SubDFace_GetPerFaceColor(old,&argb))ON_SubDFace_SetPerFaceColor(f,argb);
    }
    ON_SubD_UpdateAllTagsAndSectorCoefficients(s,false);ON_SubD_ClearEvaluationCache(s);
    ok=ON_Object_IsValid(s,NULL);
done:
    free(es);free(vs);ON_Object_Delete(original);if(!ok&&s){ON_Object_Delete(s);s=NULL;}return s;
}
