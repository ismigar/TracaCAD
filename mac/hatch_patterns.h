// Public OpenNURBS HatchPattern and HatchLine APIs. Coordinates in each line
// are local to its direction. Both sides of this protocol use little endian.
extern void *hatch_cast(void *) __asm__("__ZN15ON_HatchPattern4CastEP9ON_Object");
extern void *ON_HatchLine_New(const void *);
extern bool ON_HatchLine_IsValid(const void *);
extern void ON_HatchLine_Delete(void *);
extern void ON_HatchLine_GetSetAngle(void *,double *,bool);
extern void ON_HatchLine_GetSetBasePoint(void *,double *,bool);
extern void ON_HatchLine_GetSetOffset(void *,double *,bool);
extern void ON_HatchLine_AppendDash(void *,double);
extern int ON_HatchLine_DashCount(const void *);
extern double ON_HatchLine_Dash(const void *,int);
extern int ON_HatchPattern_HatchLineCount(const void *);
extern int ON_HatchPattern_AddHatchLine(void *,const void *);
extern void *ON_HatchPattern_HatchLine(const void *,int);
extern void ON_HatchPattern_SetFillType(void *,int);
extern void ON_HatchPattern_RemoveAllHatchLines(void *);

static bool hatch_add_lines(void *pattern, int count) {
    ON_HatchPattern_SetFillType(pattern,1);
    ON_HatchPattern_RemoveAllHatchLines(pattern);
    for(int i=0;i<count;i++) {
        uint32_t dashes;
        double coords[5];
        if(fread(&dashes,sizeof(dashes),1,stdin)!=1 || dashes>256 ||
           fread(coords,sizeof(double),5,stdin)!=5) return false;
        for(int j=0;j<5;j++) if(!isfinite(coords[j])) return false;
        void *line=ON_HatchLine_New(NULL);
        if(!line)return false;
        ON_HatchLine_GetSetAngle(line,&coords[0],true);
        ON_HatchLine_GetSetBasePoint(line,&coords[1],true);
        ON_HatchLine_GetSetOffset(line,&coords[3],true);
        bool ok=true;
        for(uint32_t j=0;j<dashes;j++){
            double value;
            if(fread(&value,sizeof(value),1,stdin)!=1 || !isfinite(value)){ok=false;break;}
            ON_HatchLine_AppendDash(line,value);
        }
        if(ok && ON_HatchLine_IsValid(line))ON_HatchPattern_AddHatchLine(pattern,line);
        ON_HatchLine_Delete(line);
        if(!ok || ON_HatchPattern_HatchLineCount(pattern)!=i+1)return false;
    }
    return fgetc(stdin)==EOF && ON_Object_IsValid(pattern,NULL);
}

static bool hatch_read_lines(const void *pattern) {
    int count=ON_HatchPattern_HatchLineCount(pattern);
    if(count<0 || count>8192 || fgetc(stdin)!=EOF)return false;
    fputc('[',stdout);
    for(int i=0;i<count;i++){
        void *line=ON_HatchPattern_HatchLine(pattern,i);
        if(!line)return false;
        double coords[5];
        ON_HatchLine_GetSetAngle(line,&coords[0],false);
        ON_HatchLine_GetSetBasePoint(line,&coords[1],false);
        ON_HatchLine_GetSetOffset(line,&coords[3],false);
        int dashes=ON_HatchLine_DashCount(line);
        bool ok=dashes>=0 && dashes<=256 && ON_HatchLine_IsValid(line);
        if(ok){
            fputs(i?",[":"[",stdout);
            for(int j=0;j<5+dashes;j++){
                double value=j<5?coords[j]:ON_HatchLine_Dash(line,j-5);
                if(!isfinite(value)){ok=false;break;}
                fprintf(stdout,j?",%.17g":"%.17g",value);
            }
            fputc(']',stdout);
        }
        ON_HatchLine_Delete(line);
        if(!ok)return false;
    }
    return fputc(']',stdout)!=EOF;
}

static int hatch_command(char **argv,bool write_lines) {
    long long version, library, count, length;
    if(!read_integer(argv[2],2,90,&version) || !read_integer(argv[3],INT32_MIN,UINT_MAX,&library) ||
       !read_integer(argv[4],write_lines?1:0,write_lines?8192:0,&count) ||
       !read_integer(argv[5],1,32*1024*1024,&length))return 2;
    ON_Begin();
    unsigned char *input=malloc((size_t)length);
    if(!input)return 3;
    void *object=fread(input,1,(size_t)length,stdin)==(size_t)length ?
        ON_ReadBufferArchive((int)version,(unsigned int)library,(int)length,input):NULL;
    free(input);
    if(!object)return 4;
    void *pattern=hatch_cast(object);
    bool ok=false;
    if(pattern && !write_lines)ok=hatch_read_lines(pattern);
    if(pattern && write_lines && hatch_add_lines(pattern,(int)count)){
        int archive=80;
        unsigned int size=0;
        void *writer=ON_WriteBufferArchive_NewWriter(pattern,&archive,true,false,false,&size);
        if(writer && size){
            const unsigned char *data=ON_WriteBufferArchive_Buffer(writer);
            ok=data && fprintf(stdout,"%d %d\n",archive,(int32_t)ON_WriteBufferArchive_OpenNURBSVersion(writer))>0 &&
                 fwrite(data,1,size,stdout)==size;
        }
        if(writer)ON_WriteBufferArchive_Delete(writer);
    }
    ON_Object_Delete(object);
    return ok?0:5;
}
