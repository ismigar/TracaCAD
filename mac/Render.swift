import Foundation

import ImageIO

func renderTextureURL(_ path: String, modelURL: URL?) throws -> URL {
    let plain=path.replacingOccurrences(of:"\\",with:"/")
    guard let directory=modelURL?.deletingLastPathComponent().resolvingSymlinksInPath(),
          let name=plain.split(separator:"/").last else { throw RenderFileError.missing(path) }
    let candidates=[directory.appendingPathComponent(plain),directory.appendingPathComponent(String(name))]
    let allowed:Set<String>=["png","jpg","jpeg","tif","tiff","bmp","exr","hdr","tga","webp"]
    guard let file=candidates.map({$0.standardizedFileURL.resolvingSymlinksInPath()}).first(where:{
        $0.path.hasPrefix(directory.path+"/") && allowed.contains($0.pathExtension.lowercased())
        && (try? $0.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile)==true
    }), let length=try file.resourceValues(forKeys:[.fileSizeKey]).fileSize,length<=24*1024*1024
    else { throw RenderFileError.missing(path) }
    return file
}

func viewportTexturePNG(_ path: String, modelURL: URL?) -> Data? {
    guard let file=try? renderTextureURL(path,modelURL:modelURL),
          let source=CGImageSourceCreateWithURL(file as CFURL,nil),
          let image=CGImageSourceCreateThumbnailAtIndex(source,0,[
            kCGImageSourceCreateThumbnailFromImageAlways:true,
            kCGImageSourceCreateThumbnailWithTransform:true,
            kCGImageSourceThumbnailMaxPixelSize:2048,
          ] as CFDictionary) else { return nil }
    let data=NSMutableData()
    guard let writer=CGImageDestinationCreateWithData(data,"public.png" as CFString,1,nil) else { return nil }
    CGImageDestinationAddImage(writer,image,nil)
    return CGImageDestinationFinalize(writer) ? data as Data : nil
}

final class CyclesRenderer {
    let resources: URL
    private var active: (id: String, process: Process)?
    init(resources: URL) { self.resources = resources }

    func cancel(_ id: String? = nil) {
        guard let job=active, id == nil || job.id == id else { return }
        active=nil
        if job.process.isRunning { job.process.terminate() }
    }
    func start(id: String, json: String, modelURL: URL? = nil, result: @escaping (String,String,String)->Void) {
        guard UUID(uuidString:id) != nil else { return }
        if let job=active { cancel(); result(job.id,"cancelled","") }
        let fm=FileManager.default
        let folder=fm.temporaryDirectory.appendingPathComponent("traca-cycles-"+UUID().uuidString,isDirectory:true)
        do {
            let blender=try systemBlender()
            var bytes=Data(json.utf8)
            guard bytes.count <= 180*1024*1024 else { throw NSError(domain:"Traça",code:1,userInfo:[NSLocalizedDescriptionKey:"L’escena supera els 180 MiB."]) }
            try fm.createDirectory(at:folder,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
            let input=folder.appendingPathComponent("scene.json"), png=folder.appendingPathComponent("image.png")
            if var scene = try JSONSerialization.jsonObject(with:bytes) as? [String:Any],
               var textures = scene["textures"] as? [String:[String:String]] {
                for (key, entry) in textures {
                    guard let path = entry["local"] else { continue }
                    let file=try renderTextureURL(path,modelURL:modelURL)
                    textures[key]=["data":try Data(contentsOf:file).base64EncodedString()]
                }
                scene["textures"]=textures
                bytes=try JSONSerialization.data(withJSONObject:scene)
                guard bytes.count<=180*1024*1024 else {throw RenderFileError.tooLarge}
            }
            try bytes.write(to:input)
            let log=folder.appendingPathComponent("cycles.log")
            fm.createFile(atPath:log.path,contents:nil)
            let handle=try FileHandle(forWritingTo:log), p=Process()
            p.executableURL=blender
            p.currentDirectoryURL=folder
            let allowed = Set(["HOME","PATH","USER","LOGNAME","LANG","LC_ALL","LC_CTYPE","__CF_USER_TEXT_ENCODING"])
            var env=ProcessInfo.processInfo.environment.filter { allowed.contains($0.key) }
            for key in ["BLENDER_USER_RESOURCES","BLENDER_USER_CONFIG","BLENDER_USER_SCRIPTS","BLENDER_USER_EXTENSIONS","BLENDER_USER_DATAFILES","XDG_CACHE_HOME","TMPDIR"] {
                env[key]=folder.path
            }
            env["PYTHONDONTWRITEBYTECODE"]="1"
            env["PYTHONNOUSERSITE"]="1"
            env["PYTHONPYCACHEPREFIX"]=folder.appendingPathComponent("pycache").path
            p.environment=env
            p.arguments=["--background","--factory-startup","--disable-autoexec","--offline-mode","--python-use-system-env","--threads","4","--python-exit-code","2","--python",resources.appendingPathComponent("render_cycles.py").path,"--",input.path,png.path]
            p.standardOutput=handle
            p.standardError=handle
            p.terminationHandler={ [weak self] process in
                try? handle.close()
                let rendered=(try? Data(contentsOf:png))?.base64EncodedString()
                let diagnostic=(try? String(contentsOf:log,encoding:.utf8))?.components(separatedBy:.newlines).filter{ !$0.isEmpty }.suffix(8).joined(separator:"\n") ?? ""
                try? fm.removeItem(at:folder)
                DispatchQueue.main.async {
                    guard let self, self.active?.id==id else { return }
                    self.active=nil
                    if process.terminationStatus==0, let image=rendered { result(id,"ready",image) }
                    else { result(id,"error",diagnostic.isEmpty ? "Cycles ha finalitzat amb codi \(process.terminationStatus)." : diagnostic) }
                }
            }
            active=(id,p)
            do { try p.run() } catch { active=nil; try? handle.close(); throw error }
        } catch {
            try? fm.removeItem(at:folder)
            result(id,"error",error.localizedDescription)
        }
    }
}

func systemBlender() throws -> URL {
    let fm=FileManager.default
    let bundle="Blender.app/Contents/MacOS/Blender"
    let candidates=[URL(fileURLWithPath:"/Applications").appendingPathComponent(bundle),
        fm.homeDirectoryForCurrentUser.appendingPathComponent("Applications").appendingPathComponent(bundle)]
    if let url=candidates.first(where:{ fm.isExecutableFile(atPath:$0.path) &&
        (try? $0.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile)==true }) { return url }
    throw RenderFileError.noBlender
}
enum RenderFileError: LocalizedError {
    case missing(String), tooLarge, noBlender
    var errorDescription:String? {
        switch self {
        case .missing(let name): return "No s’ha trobat la textura al 3DM ni a la carpeta del model: " + name
        case .noBlender: return "Instal·la Blender 4.5 o posterior a Aplicacions per renderitzar amb Cycles."
        case .tooLarge: return "L’escena amb les textures supera els 180 MiB."
        }
    }
}
