#include "opennurbs.h"
#include "opennurbs_worksession.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <string>

namespace {
constexpr unsigned max_models=129;
constexpr unsigned max_layers=16384;
constexpr unsigned visibility_flag=1, lock_flag=2, color_flag=4;

const char* json_bool(bool value) { return value ? "true" : "false"; }

void json_color(const ON_Color& color) {
    std::printf(",\"color\":\"#%02x%02x%02x\"",unsigned(color.Red()),unsigned(color.Green()),unsigned(color.Blue()));
}

void json_string(const ON_wString& value) {
    const ON_String utf8(value);
    std::putchar('"');
    for (const unsigned char* p=reinterpret_cast<const unsigned char*>(utf8.Array());p && *p;++p) {
        if (*p=='"' || *p=='\\') std::printf("\\%c",*p);
        else if (*p<32) std::printf("\\u%04x",*p);
        else std::putchar(*p);
    }
    std::putchar('"');
}

bool read_session(const ON_wString& path) {
    ON_WorksessionFile session;
    if (!session.Read(path) || session.ModelCount()<1 || session.ModelCount()>static_cast<int>(max_models) ||
        session.ActiveModelIndex()<0) return false;
    for (int i=0;i<session.ModelCount();++i)
        if (session.Model(i)->LayerOverrideCount()>static_cast<int>(max_layers)) return false;
    std::printf("{\"version\":%u,\"active\":%d,\"models\":[",session.Version(),session.ActiveModelIndex());
    for (int i=0;i<session.ModelCount();++i) {
        const auto& model=*session.Model(i);
        std::printf("%s{\"full\":",i?",":"");
        json_string(model.FullPath());
        std::fputs(",\"relative\":",stdout);
        json_string(model.RelativePath());
        const auto& parent=model.ParentLayerValues();
        std::printf(",\"visible\":%s,\"locked\":%s",json_bool(parent.Visible()),json_bool(parent.Locked()));
        if (parent.Color()!=ON_Color::UnsetColor) json_color(parent.Color());
        std::fputs(",\"layers\":[",stdout);
        bool first=true;
        for (int j=0;j<model.LayerOverrideCount();++j) {
            const auto& layer=*model.LayerOverride(j);
            const auto& original=layer.FileValues();
            const auto& current=layer.WorksessionValues();
            const bool visibility=original.Visible()!=current.Visible(), lock=original.Locked()!=current.Locked(),
                color=original.Color()!=current.Color() && current.Color()!=ON_Color::UnsetColor;
            if (!visibility && !lock && !color) continue;
            char guid[37];
            ON_UuidToString(layer.LayerId(),guid);
            std::printf("%s{\"id\":\"%s\"",first?"":",",guid);
            if (visibility) std::printf(",\"visible\":%s",json_bool(current.Visible()));
            if (lock) std::printf(",\"locked\":%s",json_bool(current.Locked()));
            if (color) json_color(current.Color());
            std::putchar('}');
            first=false;
        }
        std::fputs("]}",stdout);
    }
    return std::fputs("]}\n",stdout)>=0 && !std::ferror(stdout);
}

bool number(std::istream& stream, unsigned& result) {
    unsigned char bytes[4];
    if (!stream.read(reinterpret_cast<char*>(bytes),4)) return false;
    result=bytes[0] | (unsigned(bytes[1])<<8) | (unsigned(bytes[2])<<16) | (unsigned(bytes[3])<<24);
    return true;
}

bool path_text(std::istream& stream, ON_wString& value) {
    unsigned size;
    if (!number(stream,size) || size>16384) return false;
    std::string utf8(size,'\0');
    if (!stream.read(utf8.data(),size) || utf8.find('\0')!=std::string::npos) return false;
    value=ON_wString(utf8.c_str());
    return true;
}

bool apply_style(std::istream& stream, ON_WorksessionLayerValues& settings) {
    unsigned char edit[6];
    if (!stream.read(reinterpret_cast<char*>(edit),sizeof(edit)) ||
        edit[0]>(visibility_flag|lock_flag|color_flag) || edit[1]>1 || edit[2]>1) return false;
    if (edit[0]&visibility_flag) settings.SetVisible(edit[1]!=0);
    if (edit[0]&lock_flag) settings.SetLocked(edit[2]!=0);
    if (edit[0]&color_flag) {
        const ON_Color old=settings.Color();
        if (old==ON_Color::UnsetColor || old.Red()!=edit[3] || old.Green()!=edit[4] || old.Blue()!=edit[5])
            settings.SetColor(ON_Color(edit[3],edit[4],edit[5]));
    }
    return true;
}

bool change_layer(std::istream& stream, ON_WorksessionModel& model) {
    char guid[37]={};
    unsigned char values[5];
    if (!stream.read(guid,36) || !stream.read(reinterpret_cast<char*>(values),sizeof(values)) ||
        values[0]>1 || values[1]>1) return false;
    const ON_UUID id=ON_UuidFromString(guid);
    if (id==ON_nil_uuid) return false;
    for (int i=0;i<model.LayerOverrideCount();++i) {
        const auto& layer=*model.LayerOverride(i);
        if (layer.LayerId()!=id) continue;
        ON_WorksessionLayerOverride edited(layer);
        ON_WorksessionLayerValues settings(layer.WorksessionValues());
        if (!apply_style(stream,settings)) return false;
        edited.SetWorksessionValues(settings);
        return model.SetLayerOverride(i,edited);
    }
    ON_WorksessionLayerValues original;
    original.SetVisible(values[0]!=0);
    original.SetLocked(values[1]!=0);
    original.SetColor(ON_Color(values[2],values[3],values[4]));
    ON_WorksessionLayerValues edited(original);
    if (!apply_style(stream,edited)) return false;
    ON_WorksessionLayerOverride layer;
    layer.SetLayerId(id);
    layer.SetFileValues(original);
    layer.SetWorksessionValues(edited);
    model.AppendLayerOverride(layer);
    return true;
}

bool write_session(const char* manifest, const ON_wString& output, const char* baseline_path) {
    std::ifstream stream(manifest,std::ios::binary);
    ON_WorksessionFile baseline, session;
    if (std::strcmp(baseline_path,"-")!=0 && !baseline.Read(ON_wString(baseline_path))) return false;
    unsigned count;
    if (!number(stream,count) || count<1 || count>max_models) return false;
    for (unsigned i=0;i<count;++i) {
        unsigned index, layer_count;
        ON_wString full,relative;
        if (!number(stream,index) || index>max_models || !path_text(stream,full) || full.IsEmpty() ||
            !path_text(stream,relative)) return false;
        ON_WorksessionModel model;
        if (index>0) {
            const auto* previous=baseline.Model(static_cast<int>(index)-1);
            if (!previous) return false;
            model=*previous;
        }
        model.SetActive(i==0);
        model.SetFullPath(full);
        model.SetRelativePath(relative);
        if (i==0) model.RemoveAllLayerOverrides();
        ON_WorksessionLayerValues parent(model.ParentLayerValues());
        if (!apply_style(stream,parent) || !number(stream,layer_count) || layer_count>max_layers) return false;
        model.SetParentLayerValues(parent);
        for (unsigned j=0;j<layer_count;++j) if (!change_layer(stream,model)) return false;
        session.AppendModel(model);
    }
    return stream.peek()==std::char_traits<char>::eof() && session.Write(output);
}
}

int main(int argc,char** argv) {
    ON::Begin();
    int status=2;
    if (argc==3 && std::strcmp(argv[1],"read")==0) status=read_session(ON_wString(argv[2])) ? 0 : 1;
    if (argc==5 && std::strcmp(argv[1],"write")==0) status=write_session(argv[2],ON_wString(argv[3]),argv[4]) ? 0 : 1;
    std::fflush(stdout);
    std::_Exit(status);
}
