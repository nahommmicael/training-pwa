import Capacitor
import CoreHaptics
import UIKit

@objc(TextureHapticsPlugin)
final class TextureHapticsPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TextureHapticsPlugin"
    let jsName = "TextureHaptics"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]

    private var engine: CHHapticEngine?
    private var player: CHHapticPatternPlayer?
    private var playerID: String?
    private var lastStart: TimeInterval = -.infinity
    private var protectedUntil: TimeInterval = 0

    override public func load() {
        NotificationCenter.default.addObserver(
            self, selector: #selector(backgrounded),
            name: UIApplication.willResignActiveNotification, object: nil
        )
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    @objc private func backgrounded() {
        stopPlayer()
        engine?.stop(completionHandler: nil)
    }

    @objc func play(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self,
                  let name = call.getString("preset"),
                  let preset = Preset(rawValue: name),
                  CHHapticEngine.capabilitiesForHardware().supportsHaptics else {
                call.resolve(["handled": false])
                return
            }
            guard UIApplication.shared.applicationState == .active else {
                call.resolve(["handled": true])
                return
            }

            let now = ProcessInfo.processInfo.systemUptime
            // Consume very rapid taps without triggering the UIKit fallback.
            guard now - self.lastStart >= 0.065,
                  now >= self.protectedUntil || preset == .goldPulse else {
                call.resolve(["handled": true])
                return
            }
            do {
                self.stopPlayer()
                let engine = try self.prepareEngine()
                let player = try engine.makePlayer(with: preset.pattern())
                try player.start(atTime: CHHapticTimeImmediate)
                self.player = player
                self.playerID = call.getString("id")
                self.lastStart = now
                self.protectedUntil = now + (preset == .goldPulse ? 0.78 : 0)
                call.resolve(["handled": true])
            } catch {
                self.stopPlayer()
                call.resolve(["handled": false])
            }
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            if let self, call.getString("id") == nil || self.playerID == call.getString("id") {
                self.stopPlayer()
            }
            call.resolve()
        }
    }

    private func stopPlayer() {
        try? player?.stop(atTime: CHHapticTimeImmediate)
        player = nil
        playerID = nil
        protectedUntil = 0
    }

    // All engine and player state is confined to the main queue.
    private func prepareEngine() throws -> CHHapticEngine {
        if let engine {
            try engine.start()
            return engine
        }
        let created = try CHHapticEngine()
        created.playsHapticsOnly = true
        created.isAutoShutdownEnabled = true
        created.stoppedHandler = { [weak self, weak created] _ in
            DispatchQueue.main.async {
                guard let self, self.engine === created else { return }
                self.stopPlayer()
                self.engine = nil
            }
        }
        created.resetHandler = { [weak self, weak created] in
            DispatchQueue.main.async {
                guard let self, self.engine === created else { return }
                self.stopPlayer()
                // Media-server reset invalidates existing players. Recreate lazily
                // on the next foreground request instead of playing stale feedback.
                self.engine = nil
            }
        }
        try created.start()
        engine = created
        return created
    }

    // MARK: - Signature presets (tune intensities and sharpness here)

    private enum Preset: String {
        case sandShift, stoneClick, goldPulse, weightLock, restDone, detent

        func pattern() throws -> CHHapticPattern {
            switch self {
            case .sandShift:
                let duration = 0.19
                let grains: [(Double, Float, Float)] = [
                    (0.012, 0.074, 0.82), (0.029, 0.115, 0.89),
                    (0.051, 0.148, 0.85), (0.069, 0.098, 0.92),
                    (0.094, 0.156, 0.84), (0.116, 0.131, 0.88),
                    (0.143, 0.107, 0.84), (0.166, 0.066, 0.90)
                ]
                return try CHHapticPattern(
                    events: [Self.continuous(duration, intensity: 0.132, sharpness: 0.63)] +
                        grains.map { Self.transient($0.0, $0.1, $0.2) },
                    parameterCurves: [Self.envelope([(0, 0), (0.018, 0.45), (0.04, 0.86), (0.085, 1.0), (0.13, 0.72), (0.17, 0.25), (duration, 0)])]
                )
            case .stoneClick:
                return try CHHapticPattern(events: [Self.transient(0, 0.56, 0.78)], parameters: [])
            case .goldPulse:
                return try CHHapticPattern(
                    events: [
                        Self.continuous(0.78, sharpness: 0.42),
                        Self.transient(0.375, 0.18, 0.88)
                    ],
                    parameterCurves: [
                        Self.envelope([(0, 0), (0.09, 0.07), (0.20, 0.30), (0.36, 0.60), (0.46, 0.54), (0.60, 0.22), (0.72, 0.04), (0.78, 0)])
                    ]
                )
            case .weightLock:
                return try CHHapticPattern(events: [
                    Self.transient(0, 0.78, 0.30),
                    Self.transient(0.135, 0.67, 0.35)
                ], parameters: [])
            case .detent:
                return try CHHapticPattern(events: [Self.transient(0, 0.40, 0.80)], parameters: [])
            case .restDone:
                return try CHHapticPattern(events: [
                    Self.transient(0, 0.58, 0.56),
                    Self.transient(0.22, 0.51, 0.62)
                ], parameters: [])
            }
        }

        private static func transient(_ time: Double, _ intensity: Float, _ sharpness: Float) -> CHHapticEvent {
            CHHapticEvent(eventType: .hapticTransient, parameters: [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness)
            ], relativeTime: time)
        }

        private static func continuous(_ duration: Double, intensity: Float = 1, sharpness: Float) -> CHHapticEvent {
            CHHapticEvent(eventType: .hapticContinuous, parameters: [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness)
            ], relativeTime: 0, duration: duration)
        }

        private static func envelope(_ points: [(Double, Float)]) -> CHHapticParameterCurve {
            CHHapticParameterCurve(parameterID: .hapticIntensityControl, controlPoints:
                points.map { CHHapticParameterCurve.ControlPoint(relativeTime: $0.0, value: $0.1) },
                relativeTime: 0
            )
        }
    }
}
