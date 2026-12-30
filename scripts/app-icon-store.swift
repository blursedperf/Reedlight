// Makes the Microsoft Store package's pictures (packages/app/packaging/appx/) from the Windows icon:
//   swift scripts/app-icon-store.swift packages/app/packaging/icon-win.png packages/app/packaging/appx
// Tiles have the icon in the middle of a transparent square; the taskbar and Start list use the "unplated" sizes, which
// fill theirs, so Windows draws no coloured plate behind them.
import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers
let a = CommandLine.arguments
let icon = CGImageSourceCreateImageAtIndex(CGImageSourceCreateWithURL(URL(fileURLWithPath: a[1]) as CFURL, nil)!, 0, nil)!
func write(_ name: String, _ w: Int, _ h: Int, _ size: Double) {
	let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
	ctx.interpolationQuality = .high
	ctx.draw(icon, in: CGRect(x: (Double(w) - size) / 2, y: (Double(h) - size) / 2, width: size, height: size))
	let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: a[2] + "/" + name + ".png") as CFURL, UTType.png.identifier as CFString, 1, nil)!
	CGImageDestinationAddImage(dest, ctx.makeImage()!, nil)
	guard CGImageDestinationFinalize(dest) else { fatalError("could not write \(name)") }
}
for scale in [100, 200] {
	let s = Double(scale) / 100
	func px(_ n: Double) -> Int { Int((n * s).rounded()) }
	write("StoreLogo.scale-\(scale)", px(50), px(50), 50 * s)
	write("Square44x44Logo.scale-\(scale)", px(44), px(44), 44 * s)
	write("Square150x150Logo.scale-\(scale)", px(150), px(150), 84 * s)
	write("Wide310x150Logo.scale-\(scale)", px(310), px(150), 84 * s)
}
for n in [16, 24, 32, 48, 256] {
	write("Square44x44Logo.targetsize-\(n)", n, n, Double(n))
	write("Square44x44Logo.targetsize-\(n)_altform-unplated", n, n, Double(n))
}
