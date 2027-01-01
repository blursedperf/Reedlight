// Renders the app icons from docs/design/app-icon-source.png (a full-bleed square stylised # on deep forest green):
//   swift scripts/app-icon.swift docs/design/app-icon-source.png \
//     packages/ios/Ragstone/App/Assets.xcassets/AppIcon.appiconset/icon-1024.png packages/app/packaging/icon.png
// The website's logo.png (256 px) and favicon.png (64 px) are the Windows icon made smaller, and apple-touch-icon.png
// (180 px) the iOS one (`sips -z`).
// The iOS icon is full-bleed and opaque (iOS rounds the corners; App Store icons have no alpha). The desktop icon
// is a rounded 864 px tile with a soft shadow and subtle rim highlight on a 1024 px transparent canvas. An optional
// fourth argument "x,y,size" sets the square crop of the source (top-left origin); by default the full centred square is used.
import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers
import CoreImage
let a = CommandLine.arguments
let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: a[1]) as CFURL, nil)!
let raw = CGImageSourceCreateImageAtIndex(src, 0, nil)!
// An optional fifth argument "exposure,gamma" brightens the source: exposure in stops, and a gamma below 1 lifting
// the midtones more than the highlights.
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
// Desktop: rounded tile, 864 px, with a soft shadow and subtle rim on a 1024 px transparent canvas
let d = CGContext(data: nil, width: 1024, height: 1024, bitsPerComponent: 8, bytesPerRow: 0, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
d.interpolationQuality = .high
let r = CGRect(x: 80, y: 80, width: 864, height: 864)
let tile = CGPath(roundedRect: r, cornerWidth: 194, cornerHeight: 194, transform: nil)
d.saveGState()
d.setShadow(offset: CGSize(width: 0, height: -12), blur: 28, color: CGColor(gray: 0, alpha: 0.36))
d.setFillColor(CGColor(red: 0.05, green: 0.14, blue: 0.10, alpha: 1))
d.addPath(tile)
d.fillPath()
d.restoreGState()
d.saveGState()
d.addPath(tile)
d.clip()
d.draw(crop, in: r)
d.setStrokeColor(CGColor(red: 0.85, green: 0.96, blue: 0.90, alpha: 0.16))
d.setLineWidth(4)
d.addPath(tile)
d.strokePath()
d.restoreGState()
write(d, a[3])
