import ActivityKit
import Capacitor
import Foundation

@objc(WorkoutLiveActivityPlugin)
final class WorkoutLiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "WorkoutLiveActivityPlugin"
    let jsName = "WorkoutLiveActivity"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startWorkoutActivity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateWorkoutActivity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endWorkoutActivity", returnType: CAPPluginReturnPromise)
    ]

    @objc func startWorkoutActivity(_ call: CAPPluginCall) {
        synchronize(call)
    }

    @objc func updateWorkoutActivity(_ call: CAPPluginCall) {
        synchronize(call)
    }

    @objc func endWorkoutActivity(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve()
            return
        }
        Task { @MainActor in
            for activity in Activity<WorkoutActivityAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            call.resolve()
        }
    }

    private func synchronize(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve()
            return
        }
        guard let sessionId = call.getString("sessionId"), !sessionId.isEmpty,
              let rawMode = call.getString("mode"),
              let mode = WorkoutActivityAttributes.Mode(rawValue: rawMode),
              let startedAt = date(call, "startedAt"),
              let timerStartedAt = date(call, "timerStartedAt") else {
            call.reject("Invalid workout activity state")
            return
        }
        let state = WorkoutActivityAttributes.ContentState(
            mode: mode,
            title: call.getString("title") ?? "Training",
            subtitle: call.getString("subtitle") ?? "",
            language: call.getString("language") ?? "de",
            startedAt: startedAt,
            timerStartedAt: timerStartedAt,
            timerEndsAt: date(call, "timerEndsAt"),
            pausedAt: date(call, "pausedAt"),
            intervalEndsAt: date(call, "intervalEndsAt")
        )
        Task { @MainActor in
            do {
                try await upsert(sessionId: sessionId, state: state)
                call.resolve()
            } catch {
                call.reject("Could not start workout Live Activity", nil, error)
            }
        }
    }

    private func date(_ call: CAPPluginCall, _ key: String) -> Date? {
        guard let milliseconds = call.getDouble(key), milliseconds.isFinite else { return nil }
        return Date(timeIntervalSince1970: milliseconds / 1000)
    }

    @available(iOS 16.2, *)
    @MainActor
    private func upsert(sessionId: String, state: WorkoutActivityAttributes.ContentState) async throws {
        let activities = Activity<WorkoutActivityAttributes>.activities
        let current = activities.first {
            $0.attributes.sessionId == sessionId &&
            ($0.activityState == .active || $0.activityState == .stale)
        }
        for activity in activities where activity.id != current?.id {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            if let current { await current.end(nil, dismissalPolicy: .immediate) }
            return
        }
        let content = ActivityContent(
            state: state,
            staleDate: state.pausedAt == nil ? state.timerEndsAt : nil,
            relevanceScore: state.mode == .rest ? 100 : 50
        )
        if let current {
            await current.update(content)
        } else {
            _ = try Activity.request(
                attributes: WorkoutActivityAttributes(sessionId: sessionId),
                content: content,
                pushType: nil
            )
        }
    }
}
