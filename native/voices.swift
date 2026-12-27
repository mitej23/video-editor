// Finds human voices in sound files, on this Mac, with Apple's sound classifier. One line of JSON per file: when somebody is heard, in seconds.
import AVFoundation
import Foundation
import SoundAnalysis
let HUMAN: Set<String> = ["speech", "shout", "yell", "screaming", "children_shouting", "whispering", "laughter", "singing", "crowd", "chatter", "cheering", "battle_cry", "babble"]
final class Ear: NSObject, SNResultsObserving {
  var heard: [[Double]] = []
  func request(_ request: SNRequest, didProduce result: SNResult) {
    guard let r = result as? SNClassificationResult, r.classifications.contains(where: { HUMAN.contains($0.identifier) && $0.confidence > 0.3 }) else { return }
    heard.append([(r.timeRange.start.seconds * 100).rounded() / 100, (r.timeRange.end.seconds * 100).rounded() / 100])
  }
}
for file in CommandLine.arguments.dropFirst() {
  let ear = Ear()
  do {
    let sound = try SNAudioFileAnalyzer(url: URL(fileURLWithPath: file)), find = try SNClassifySoundRequest(classifierIdentifier: .version1)
    find.windowDuration = CMTime(seconds: 1, preferredTimescale: 600); find.overlapFactor = 0.5
    try sound.add(find, withObserver: ear); sound.analyze()
    print(String(data: try JSONSerialization.data(withJSONObject: ear.heard), encoding: .utf8)!)
  } catch { print("null") }
}
