// Adds existing instance-definition objects in a temporary 3DM to an embedded
// definition. OpenNURBS retains its GUID, incoming references and other tables.
extern const void *ONX_Model_GetInstanceDefinitionPointer(const void *, geometry_uuid);
extern bool ONX_Model_ToByteArray(const void *,void *,int,unsigned int,unsigned int,bool);
extern void *ON_WriteBufferArchive_NewMemoryWriter(int);
extern unsigned int ON_WriteBufferArchive_SizeOfArchive(const void *);
extern bool workflow_add_member(void *,geometry_uuid) __asm__("__ZN21ON_InstanceDefinition21AddInstanceGeometryIdE14ON_UUID_struct");
extern bool workflow_has_member(const void *,geometry_uuid) __asm__("__ZNK21ON_InstanceDefinition20IsInstanceGeometryIdE14ON_UUID_struct");
extern void workflow_clear_members(void *) __asm__("__ZN21ON_InstanceDefinition27ClearInstanceGeometryIdListEv");
extern bool remap_block_member(void *, geometry_uuid, geometry_uuid);
typedef struct { double min[3],max[3]; } workflow_bounds;
extern workflow_bounds workflow_get_bounds(const void *) __asm__("__ZNK21ON_InstanceDefinition11BoundingBoxEv");
extern void workflow_set_bounds(void *,workflow_bounds) __asm__("__ZN21ON_InstanceDefinition14SetBoundingBoxE14ON_BoundingBox");

static bool workflow_uuid20(geometry_uuid *out) {
    uint8_t bytes[16];
    if(fread(bytes,1,sizeof(bytes),stdin)!=sizeof(bytes)) return false;
    out->a=((uint32_t)bytes[0]<<24)|((uint32_t)bytes[1]<<16)|((uint32_t)bytes[2]<<8)|bytes[3];
    out->b=(uint16_t)((bytes[4]<<8)|bytes[5]);out->c=(uint16_t)((bytes[6]<<8)|bytes[7]);
    memcpy(out->d,bytes+8,8);
    return true;
}
static int workflow_block_members20(char **argv, bool replace) {
    long long length,count,extracted=0;
    if (!read_integer(argv[2],32,128*1024*1024,&length) || !read_integer(argv[3],1,150000,&count)) return 2;
    if(replace && !read_integer(argv[4],0,150000,&extracted)) return 2;
    unsigned char *bytes=malloc((size_t)length);
    if(!bytes) return 3;
    ON_Begin();
    void *model=fread(bytes,1,(size_t)length,stdin)==(size_t)length ? ONX_Model_FromByteArray((int)length,bytes):NULL;
    free(bytes);
    if(!model) return 4;
    geometry_uuid id;
    void *definition = workflow_uuid20(&id)?(void*)ONX_Model_GetInstanceDefinitionPointer(model,id):NULL;
    bool ok=definition!=NULL;
    if(!ok) fputs("Missing block definition.\n",stderr);
    workflow_bounds add;
    if(ok)ok=fread(&add,sizeof(add),1,stdin)==1;
    for(int j=0;j<3&&ok;j++)ok=isfinite(add.min[j])&&isfinite(add.max[j])&&add.min[j]<=add.max[j];
    if(ok && replace) workflow_clear_members(definition);
    for(long long i=0; i<count && ok; i++){
        ok=workflow_uuid20(&id) && ONX_Model_ModelObjectGeometry(model,id);
        if(!ok) fputs("Missing geometry for block member.\n",stderr);
        if(ok && replace){
            geometry_uuid target;
            ok=workflow_uuid20(&target) && remap_block_member(model,id,target);
            if(!ok) fputs("Could not preserve the edited block member identifier.\n",stderr);
            if(ok)id=target;
        }
        if(ok){
            ok=(replace || !workflow_has_member(definition,id)) && workflow_add_member(definition,id);
            if(!ok) fprintf(stderr,"Could not register block member %lld.\n",i+1);
        }
    }
    for(long long i=0; i<extracted && ok; i++){
        geometry_uuid target;
        ok=workflow_uuid20(&id) && workflow_uuid20(&target) && remap_block_member(model,id,target);
    }
    ok=ok && fgetc(stdin)==EOF;
    if(ok){
        if(!replace){
            workflow_bounds existing=workflow_get_bounds(definition);
            for(int j=0;j<3;j++){
                if(!isfinite(existing.min[j])||!isfinite(existing.max[j])||existing.min[j]>existing.max[j]) continue;
                add.min[j]=fmin(add.min[j],existing.min[j]);add.max[j]=fmax(add.max[j],existing.max[j]);
            }
        }
        workflow_set_bounds(definition,add);
    }
    void *archive=ok?ON_WriteBufferArchive_NewMemoryWriter(80):NULL;
    ok=archive && ONX_Model_ToByteArray(model,archive,80,UINT_MAX,UINT_MAX,true);
    if(!ok) fputs("Could not write the edited block archive.\n",stderr);
    if(ok){
        unsigned int size=ON_WriteBufferArchive_SizeOfArchive(archive);
        const unsigned char *out=ON_WriteBufferArchive_Buffer(archive);
        ok=out&&size>=32&&fwrite(out,1,size,stdout)==size;
    }
    if(archive)ON_WriteBufferArchive_Delete(archive);
    ONX_Model_Delete(model);
    return ok?0:5;
}
