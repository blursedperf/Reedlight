// Renders the app icons from docs/design/app-icon-source.jpeg (glowing aqua-teal reeds and cattails rising from calm
// marsh water on a deep nocturnal teal ground):
//   swift scripts/app-icon.swift docs/design/app-icon-source.jpeg \
//     packages/ios/Reedlight/App/Assets.xcassets/AppIcon.appiconset/icon-1024.png packages/app/packaging/icon.png 191,190,640 0.45,0.85
// The 640 px crop zooms in on the reeds and water (544 px square, centred, in the source) so they fill about 85% of the
// tile, as Apple's own icons fill theirs; with the full source they took up half of it, and with a 770 px crop 70%,
// and the icon looked smaller than its neighbours in the Dock and on the Home Screen. "0.45,0.85" brightens it.
// The iOS icon is full-bleed and opaque (iOS rounds the corners; App Store icons have no alpha). The desktop icon
// is an 896 px rounded square with a soft shadow on a 1024 px transparent canvas. An optional fourth argument
// "x,y,size" sets the square crop of the source (top-left origin); by default the full centred square is used.
import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers
import CoreImage
let a = CommandLine.arguments
let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: a[1]) as CFURL, nil)!
let raw = CGImageSourceCreateImageAtIndex(src, 0, nil)!
// An optional fifth argument "exposure,gamma" brightens the source: exposure in stops, and a gamma below 1 lifting
// the midtones (the dark teal ground) more than the already bright reeds.
let tone = a.count > 5 ? a[5].split(separator: ",").map { Double($0)! } : [0, 1]
let img: CGImage = {
	if tone[0] == 0 && tone[1] == 1 { return raw }
	var ci = CIImage(cgImage: raw)
	ci = ci.applyingFilter("CIExposureAdjust", parameters: [kCIInputEVKey: tone[0]])
	ci = ci.applyingFilter("CIGammaAdjust", parameters: ["inputPower": tone[1]])
	let ctx = CIContext(options: [.workingColorSpace: CGColorSpace(name: CGColorSpace.sRGB)!])
	return ctx.createCGImage(ci, from: CGRect(x: 0, y: 0, width: raw.width, height: raw.height))!
}()
let side = Double(min(img.width, img.height))
let n = a.count > 4 ? a[4].split(separator: ",").map { Double($0)! } : [(Double(img.width) - side) / 2, (Double(img.height) - side) / 2, side]
let crop = img.cropping(to: CGRect(x: n[0], y: n[1], width: n[2], height: n[2]))!
func write(_ ctx: CGContext, _ path: String) {
	let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, UTType.png.identifier as CFString, 1, nil)!
	CGImageDestinationAddImage(dest, ctx.makeImage()!, nil); CGImageDestinationFinalize(dest)
}
let cs = CGColorSpace(name: CGColorSpace.sRGB)!
// iOS: full-bleed, opaque
let ios = CGContext(data: nil, width: 1024, height: 1024, bitsPerComponent: 8, bytesPerRow: 0, space: cs, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
ios.interpolationQuality = .high
ios.draw(crop, in: CGRect(x: 0, y: 0, width: 1024, height: 1024))
write(ios, a[2])
// Desktop: 896px rounded square on a 1024 transparent canvas, like the old icon
let d = CGContext(data: nil, width: 1024, height: 1024, bitsPerComponent: 8, bytesPerRow: 0, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
d.interpolationQuality = .high
let r = CGRect(x: 64, y: 64, width: 896, height: 896)
d.saveGState()
d.setShadow(offset: CGSize(width: 0, height: -10), blur: 24, color: CGColor(gray: 0, alpha: 0.35))
d.addPath(CGPath(roundedRect: r, cornerWidth: 200, cornerHeight: 200, transform: nil)); d.setFillColor(CGColor(gray: 0, alpha: 1)); d.fillPath()
d.restoreGState()
d.addPath(CGPath(roundedRect: r, cornerWidth: 200, cornerHeight: 200, transform: nil)); d.clip()
d.draw(crop, in: r)
write(d, a[3])
