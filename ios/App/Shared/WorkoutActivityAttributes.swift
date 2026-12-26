import ActivityKit
import Foundation

@available(iOS 16.2, *)
struct WorkoutActivityAttributes: ActivityAttributes {
    enum Mode: String, Codable, Hashable {
        case strength, rest, cardio, interval
    }

    struct ContentState: Codable, Hashable {
        var mode: Mode
        var title: String
        var subtitle: String
        var language: String
        var startedAt: Date
        var timerStartedAt: Date
        var timerEndsAt: Date?
        var pausedAt: Date?
        var intervalEndsAt: Date?
    }

    let sessionId: String
}
