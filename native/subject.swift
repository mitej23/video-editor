// Cuts the main thing out of a picture, on this Mac, with Apple's Vision, and gives it a white paper edge. subject <picture> <png>. Leaves with 4 when nothing stands out.
import AppKit
import CoreImage.CIFilterBuiltins
import Vision
let a = CommandLine.arguments, ctx = CIContext()
guard let img = NSImage(contentsOfFile: a[1])?.cgImage(forProposedRect: nil, context: nil, hints: nil) else { exit(2) }
let find = VNGenerateForegroundInstanceMaskRequest(), handler = VNImageRequestHandler(cgImage: img)
try handler.perform([find])
guard let seen = find.results?.first else { exit(4) }
/** How much of the picture a thing takes up. */
func area(_ i: Int) -> Double {
  guard let m = try? seen.generateMask(forInstances: IndexSet(integer: i)) else { return 0 }
  CVPixelBufferLockBaseAddress(m, .readOnly); defer { CVPixelBufferUnlockBaseAddress(m, .readOnly) }
  let w = CVPixelBufferGetWidth(m), h = CVPixelBufferGetHeight(m), row = CVPixelBufferGetBytesPerRow(m), base = CVPixelBufferGetBaseAddress(m)!; var n = 0
  for y in 0..<h { let line = (base + y * row).assumingMemoryBound(to: Float32.self); for x in 0..<w where line[x] > 0.5 { n += 1 } }
  return Double(n) / Double(w * h)
}
// Only the main thing, and what is nearly as large as it.
let sizes = seen.allInstances.map { ($0, area($0)) }, most = sizes.map(\.1).max() ?? 0
guard most > 0.008 else { exit(4) }
let cut = CIImage(cvPixelBuffer: try seen.generateMaskedImage(ofInstances: IndexSet(sizes.filter { $0.1 * 3 > most }.map(\.0)), from: handler, croppedToInstancesExtent: true))
let edge = max(3, max(cut.extent.width, cut.extent.height) * 0.014), room = cut.extent.insetBy(dx: -edge * 2, dy: -edge * 2)
let grow = CIFilter.morphologyMaximum(); grow.inputImage = cut.composited(over: CIImage(color: .clear).cropped(to: room)); grow.radius = Float(edge)
let white = CIFilter.colorMatrix(); white.inputImage = grow.outputImage!.cropped(to: room)
let none = CIVector(x: 0, y: 0, z: 0, w: 0); white.rVector = CIVector(x: 0, y: 0, z: 0, w: 1); white.gVector = white.rVector; white.bVector = white.rVector; white.aVector = CIVector(x: 0, y: 0, z: 0, w: 1); white.biasVector = none
let soft = white.outputImage!.applyingGaussianBlur(sigma: Double(edge) * 0.12).cropped(to: room), out = cut.composited(over: soft), k = min(1, 1100 / max(room.width, room.height))
try ctx.writePNGRepresentation(of: out.cropped(to: room).transformed(by: CGAffineTransform(scaleX: k, y: k)), to: URL(fileURLWithPath: a[2]), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
