// Finds the people in a video, on this Mac, with Apple's Vision. Writes one grey picture per frame to stdout: white is a person.
import AVFoundation
import Vision
let asset = AVURLAsset(url: URL(fileURLWithPath: CommandLine.arguments[1])), done = DispatchSemaphore(value: 0), out = FileHandle.standardOutput
Task {
  do {
    guard let track = try await asset.loadTracks(withMediaType: .video).first else { exit(2) }
    let reader = try AVAssetReader(asset: asset)
    let frames = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
    reader.add(frames); reader.startReading()
    let find = VNGeneratePersonSegmentationRequest(), handler = VNSequenceRequestHandler()
    find.qualityLevel = .accurate; find.outputPixelFormat = kCVPixelFormatType_OneComponent8
    while let sample = frames.copyNextSampleBuffer() {
      guard let picture = CMSampleBufferGetImageBuffer(sample) else { continue }
      try handler.perform([find], on: picture)
      guard let m = find.results?.first?.pixelBuffer else { exit(3) }
      CVPixelBufferLockBaseAddress(m, .readOnly)
      let w = CVPixelBufferGetWidth(m), h = CVPixelBufferGetHeight(m), row = CVPixelBufferGetBytesPerRow(m), p = CVPixelBufferGetBaseAddress(m)!
      var pgm = Data("P5\n\(w) \(h)\n255\n".utf8)
      for y in 0..<h { pgm.append(Data(bytes: p + y * row, count: w)) }
      CVPixelBufferUnlockBaseAddress(m, .readOnly)
      try out.write(contentsOf: pgm)
    }
    if reader.status == .failed { exit(4) }
  } catch { FileHandle.standardError.write(Data("\(error)\n".utf8)); exit(1) }
  done.signal()
}
done.wait()
