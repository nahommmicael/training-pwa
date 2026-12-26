import SwiftUI

struct WorkoutActivityTimer: View {
    let display: WorkoutActivityDisplay

    var body: some View {
        timer
            .monospacedDigit()
            .foregroundStyle(.white)
            .lineLimit(1)
            .minimumScaleFactor(0.75)
            .multilineTextAlignment(.trailing)
    }

    @ViewBuilder private var timer: some View {
        let state = display.state
        if display.restComplete {
            Text(state.startedAt, style: .timer)
        } else if display.intervalStale, let end = state.intervalEndsAt {
            countdown(from: state.startedAt, to: end, pauseTime: nil)
        } else if let end = state.timerEndsAt {
            countdown(from: state.timerStartedAt, to: end, pauseTime: state.pausedAt)
        } else if let pauseTime = state.pausedAt {
            Text(timerInterval: state.timerStartedAt...max(state.timerStartedAt, pauseTime),
                 pauseTime: pauseTime, countsDown: false)
        } else {
            Text(state.timerStartedAt, style: .timer)
        }
    }

    @ViewBuilder private func countdown(from start: Date, to end: Date, pauseTime: Date?) -> some View {
        if end > start {
            Text(timerInterval: start...end, pauseTime: pauseTime, countsDown: true)
        } else {
            Text("0:00")
        }
    }
}
