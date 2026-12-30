// Renders the app icons from docs/design/app-icon-source.png (a # carved in a wall of ragstone, 2048 px; its
// rounded corners and edges are part of the picture, 201 to 1848 px each way, and nothing is outside them):
//   swift scripts/app-icon.swift docs/design/app-icon-source.png \
//     packages/ios/Ragstone/App/Assets.xcassets/AppIcon.appiconset/icon-1024.png packages/app/packaging/icon.png 201,201,1647
// The crop is the whole stone. Where its corners are clear the iOS icon has more of the stone behind them. The
// website's logo.png (256 px) and favicon.png (64 px) are the Windows icon made smaller, and apple-touch-icon.png
// (180 px) the iOS one (`sips -z`).
// The iOS icon is full-bleed and opaque (iOS rounds the corners; App Store icons have no alpha). The desktop icon
// is the stone at 896 px with a soft shadow on a 1024 px transparent canvas. An optional fourth argument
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
// the midtones (the stone) more than the already bright edges of the carving.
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
// The middle of the stone, larger, shows only where the picture's own corners are clear.
ios.draw(crop.cropping(to: CGRect(x: n[2] * 0.12, y: n[2] * 0.12, width: n[2] * 0.76, height: n[2] * 0.76))!, in: CGRect(x: 0, y: 0, width: 1024, height: 1024))
// A little over the edge, so the stone's own edges are not seen inside the corners iOS cuts.
ios.draw(crop, in: CGRect(x: -20, y: -20, width: 1064, height: 1064))
write(ios, a[2])
// Desktop: the stone in its own shape, 896 px, on a 1024 px transparent canvas
let d = CGContext(data: nil, width: 1024, height: 1024, bitsPerComponent: 8, bytesPerRow: 0, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
d.interpolationQuality = .high
let r = CGRect(x: 64, y: 64, width: 896, height: 896)
d.setShadow(offset: CGSize(width: 0, height: -10), blur: 24, color: CGColor(gray: 0, alpha: 0.35))
d.draw(crop, in: r)
write(d, a[3])
