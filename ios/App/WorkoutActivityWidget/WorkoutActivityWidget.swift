import ActivityKit
import SwiftUI
import WidgetKit

@main
struct WorkoutActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutActivityAttributes.self) { context in
            let display = WorkoutActivityDisplay(context: context)
            WorkoutLockScreenView(display: display)
                .activityBackgroundTint(.init(red: 8 / 255, green: 9 / 255, blue: 12 / 255))
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            let display = WorkoutActivityDisplay(context: context)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(display.status, systemImage: display.symbol)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white.opacity(0.82))
                        .lineLimit(1)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    WorkoutActivityTimer(display: display)
                        .font(.title2.weight(.semibold))
                        .frame(maxWidth: 100)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(display.state.title)
                            .font(.headline)
                            .foregroundStyle(.white)
                            .lineLimit(2)
                        if !display.detail.isEmpty {
                            Text(display.detail)
                                .font(.subheadline)
                                .foregroundStyle(.white.opacity(0.72))
                                .lineLimit(1)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 4)
                }
            } compactLeading: {
                HStack(spacing: 3) {
                    Image(systemName: display.symbol)
                    Text(display.state.title)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
                .font(.caption.weight(.semibold))
                .foregroundStyle(.white)
                .accessibilityLabel("\(display.status), \(display.state.title)")
            } compactTrailing: {
                WorkoutActivityTimer(display: display)
                    .font(.caption.weight(.semibold))
                    .frame(maxWidth: 58)
            } minimal: {
                Image(systemName: display.symbol)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.white)
                    .accessibilityLabel(display.status)
            }
            .keylineTint(.white.opacity(0.22))
        }
    }
}
