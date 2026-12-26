import ActivityKit
import Foundation
import WidgetKit

struct WorkoutActivityDisplay {
    let state: WorkoutActivityAttributes.ContentState
    let isStale: Bool

    init(context: ActivityViewContext<WorkoutActivityAttributes>) {
        state = context.state
        isStale = context.isStale
    }

    var isEnglish: Bool { state.language == "en" }
    var restComplete: Bool { state.mode == .rest && isStale }
    var intervalStale: Bool { state.mode == .interval && isStale }

    var status: String {
        if restComplete { return isEnglish ? "Ready" : "Bereit" }
        if state.pausedAt != nil && state.timerStartedAt != state.timerEndsAt {
            return isEnglish ? "Paused" : "Pausiert"
        }
        switch state.mode {
        case .strength: return isEnglish ? "Workout" : "Training"
        case .rest: return isEnglish ? "Rest" : "Satzpause"
        case .cardio: return "Cardio"
        case .interval: return isEnglish ? "Intervals" : "Intervalle"
        }
    }

    var detail: String {
        if intervalStale { return isEnglish ? "Total remaining" : "Verbleibende Gesamtzeit" }
        return state.subtitle
    }

    var symbol: String {
        if restComplete { return "checkmark.circle" }
        if state.pausedAt != nil && state.timerStartedAt != state.timerEndsAt { return "pause.fill" }
        switch state.mode {
        case .strength: return "dumbbell.fill"
        case .rest: return "timer"
        case .cardio, .interval: return "figure.run"
        }
    }
}
