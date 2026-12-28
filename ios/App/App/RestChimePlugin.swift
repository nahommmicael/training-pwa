import AVFoundation
import Capacitor
import Foundation
import UIKit

/// Native AVAudioPlayer one-shot for `rest_chime.wav`:
/// - Immune to iOS WKWebView AudioContext 'interrupted' hangs after screen lock.
/// - On headphones/Bluetooth: briefly ducks music (`[.mixWithOthers, .duckOthers]`) and restores
///   smoothly via `setActive(false, options: .notifyOthersOnDeactivation)` on completion.
/// - On internal speaker: uses `.ambient` with `[.mixWithOthers]` so the hardware silent switch
///   is strictly respected and Spotify/Apple Music never stops.
@objc(RestChimePlugin)
final class RestChimePlugin: CAPPlugin, CAPBridgedPlugin, AVAudioPlayerDelegate {
    let identifier = "RestChimePlugin"
    let jsName = "RestChime"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise)
    ]

    private let externalAudioPorts: Set<AVAudioSession.Port> = [
        .headphones,
        .bluetoothA2DP,
        .bluetoothHFP,
        .bluetoothLE,
        .usbAudio,
    ]
    private var player: AVAudioPlayer?
    private var deactivateWorkItem: DispatchWorkItem?

    private func resolveChimeURL() -> URL? {
        if let url = Bundle.main.url(forResource: "rest_chime", withExtension: "wav", subdirectory: "public") {
            return url
        }
        return Bundle.main.url(forResource: "rest_chime", withExtension: "wav")
    }

    @objc func play(_ call: CAPPluginCall) {
        let foregroundOnly = call.getBool("foregroundOnly") ?? false
        let rawVolume = call.getFloat("volume") ?? 0.45
        let clampedVolume = max(0.05, min(1.0, rawVolume))

        DispatchQueue.main.async { [weak self] in
            if foregroundOnly && UIApplication.shared.applicationState != .active {
                call.resolve(["played": false, "foregroundRejected": true]); return
            }
            guard let self, let url = self.resolveChimeURL() else {
                call.resolve(["played": false])
                return
            }

            self.deactivateWorkItem?.cancel()
            self.player?.stop()

            let session = AVAudioSession.sharedInstance()
            let hasExternalAudio = session.currentRoute.outputs.contains {
                self.externalAudioPorts.contains($0.portType)
            }

            do {
                if hasExternalAudio {
                    try session.setCategory(.playback, options: [.mixWithOthers, .duckOthers])
                } else {
                    try session.setCategory(.ambient, options: [.mixWithOthers])
                }
                try session.setActive(true)

                let audioPlayer = try AVAudioPlayer(contentsOf: url)
                audioPlayer.delegate = self
                audioPlayer.volume = clampedVolume
                audioPlayer.prepareToPlay()
                self.player = audioPlayer

                if audioPlayer.play() {
                    let fallbackDelay = max(0.8, audioPlayer.duration + 0.25)
                    let work = DispatchWorkItem { [weak self] in
                        self?.restoreAudioSession(hadExternalAudio: hasExternalAudio)
                    }
                    self.deactivateWorkItem = work
                    DispatchQueue.main.asyncAfter(deadline: .now() + fallbackDelay, execute: work)
                    call.resolve(["played": true, "ducked": hasExternalAudio])
                } else {
                    self.restoreAudioSession(hadExternalAudio: hasExternalAudio)
                    call.resolve(["played": false])
                }
            } catch {
                self.restoreAudioSession(hadExternalAudio: hasExternalAudio)
                call.resolve(["played": false])
            }
        }
    }

    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        deactivateWorkItem?.cancel()
        deactivateWorkItem = nil
        let session = AVAudioSession.sharedInstance()
        let hasExternalAudio = session.currentRoute.outputs.contains {
            externalAudioPorts.contains($0.portType)
        }
        restoreAudioSession(hadExternalAudio: hasExternalAudio)
    }

    private func restoreAudioSession(hadExternalAudio: Bool) {
        let session = AVAudioSession.sharedInstance()
        try? session.setActive(false, options: [.notifyOthersOnDeactivation])
        let category: AVAudioSession.Category = hadExternalAudio ? .playback : .ambient
        try? session.setCategory(category, options: [.mixWithOthers])
        player = nil
    }
}
