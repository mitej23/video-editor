// Looks at each frame of a sheet of stills, on this Mac: the largest person and any lettering, with Apple's Vision, and how much detail there is where.
// frames <sheet> <frame width> <frame height> <gap> <columns> <frames>: a JSON list. Boxes are [left, top, right, bottom] as parts of the frame. Detail is a grid of 10 by 10, row by row.
import AppKit
import Vision
let a = CommandLine.arguments, n = a.dropFirst(2).map { Int($0)! }
guard let whole = NSImage(contentsOfFile: a[1])?.cgImage(forProposedRect: nil, context: nil, hints: nil) else { exit(2) }
var out: [Any] = []
func short(_ x: Double) -> Double { (x * 1000).rounded() / 1000 }
func person(_ frame: CGImage) -> Any {
  let find = VNGeneratePersonInstanceMaskRequest(); try? VNImageRequestHandler(cgImage: frame).perform([find])
  guard let seen = find.results?.first else { return NSNull() }
  // One mask per person, so that a crowd does not count as one large figure.
  var best: [Int]? = nil, w = 1, h = 1
  for one in seen.allInstances {
    guard let m = try? seen.generateMask(forInstances: IndexSet(integer: one)) else { continue }
    CVPixelBufferLockBaseAddress(m, .readOnly); defer { CVPixelBufferUnlockBaseAddress(m, .readOnly) }
    w = CVPixelBufferGetWidth(m); h = CVPixelBufferGetHeight(m)
    let float = CVPixelBufferGetPixelFormatType(m) == kCVPixelFormatType_OneComponent32Float, row = CVPixelBufferGetBytesPerRow(m), base = CVPixelBufferGetBaseAddress(m)!
    var b = [w, h, 0, 0]
    for y in 0..<h { let line = base + y * row; for x in 0..<w where float ? line.assumingMemoryBound(to: Float32.self)[x] > 0.5 : line.assumingMemoryBound(to: UInt8.self)[x] > 127 { b[0] = min(b[0], x); b[1] = min(b[1], y); b[2] = max(b[2], x + 1); b[3] = max(b[3], y + 1) } }
    if b[2] > b[0], best == nil || (b[2] - b[0]) * (b[3] - b[1]) > (best![2] - best![0]) * (best![3] - best![1]) { best = b }
  }
  guard let b = best else { return NSNull() }
  return [Double(b[0]) / Double(w), Double(b[1]) / Double(h), Double(b[2]) / Double(w), Double(b[3]) / Double(h)].map(short)
}
func words(_ frame: CGImage) -> Any {
  let find = VNRecognizeTextRequest(); find.recognitionLevel = .accurate; find.automaticallyDetectsLanguage = true; find.minimumTextHeight = 0.04
  do { try VNImageRequestHandler(cgImage: frame).perform([find]) } catch { return NSNull() }
  return (find.results ?? []).filter { r in r.confidence >= 0.5 && (r.topCandidates(1).first?.string.filter(\.isLetter).count ?? 0) >= 3 }.map { r in let b = r.boundingBox; return [b.minX, 1 - b.maxY, b.maxX, 1 - b.minY].map { short(Double($0)) } }
}
/** How strongly the brightness changes from one point to the next, on average, in each part of the frame. */
func detail(_ frame: CGImage) -> [Double] {
  let w = frame.width, h = frame.height; var grey = [UInt8](repeating: 0, count: w * h), sum = [Double](repeating: 0, count: 100), count = sum
  CGContext(data: &grey, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0)!.draw(frame, in: CGRect(x: 0, y: 0, width: w, height: h))
  for y in 0..<h - 1 { for x in 0..<w - 1 { let k = y * w + x, c = (y * 10 / h) * 10 + x * 10 / w, p = Int(grey[k]); sum[c] += Double(abs(p - Int(grey[k + 1])) + abs(p - Int(grey[k + w]))); count[c] += 1 } }
  return zip(sum, count).map { ($0 / max(1, $1) * 10).rounded() / 10 }
}
for i in 0..<n[4] {
  guard let frame = whole.cropping(to: CGRect(x: (i % n[3]) * (n[0] + n[2]), y: (i / n[3]) * (n[1] + n[2]), width: n[0], height: n[1])) else { exit(3) }
  out.append(["box": person(frame), "words": words(frame), "detail": detail(frame)])
}
print(String(data: try! JSONSerialization.data(withJSONObject: out), encoding: .utf8)!)
