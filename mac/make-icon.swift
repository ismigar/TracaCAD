import AppKit
let folder = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
for base in [16,32,128,256,512] {
    for scale in [1,2] {
        let n = base * scale
        let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: n, pixelsHigh: n, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        let context = NSGraphicsContext(bitmapImageRep: rep)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = context
        let cg = context.cgContext
        cg.scaleBy(x: CGFloat(n)/100, y: CGFloat(n)/100)
        NSColor(srgbRed: 0.13, green: 0.35, blue: 0.36, alpha: 1).setFill()
        NSBezierPath(roundedRect: NSRect(x: 5, y: 5, width: 90, height: 90), xRadius: 20, yRadius: 20).fill()
        let path = NSBezierPath()
        path.move(to: NSPoint(x: 19,y: 28)); path.line(to: NSPoint(x: 41,y: 72));path.line(to: NSPoint(x: 65,y: 72));path.line(to: NSPoint(x: 45,y: 28));path.close()
        path.move(to: NSPoint(x: 45,y: 28));path.line(to: NSPoint(x: 65,y: 72));path.line(to: NSPoint(x: 77,y: 48));path.line(to: NSPoint(x: 67,y: 28));path.close()
        NSColor(srgbRed: 0.91, green: 0.96, blue: 0.88, alpha: 1).setStroke();path.lineWidth=2.8;path.lineJoinStyle = .round;path.stroke()
        NSGraphicsContext.restoreGraphicsState()
        let fname = "icon_\(base)x\(base)"+(scale == 2 ? "@2x" : "")+".png"
        try rep.representation(using: .png, properties: [:])!.write(to: folder.appendingPathComponent(fname))
    }
}
