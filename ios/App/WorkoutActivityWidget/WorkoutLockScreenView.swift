import SwiftUI

struct WorkoutLockScreenView: View {
    let display: WorkoutActivityDisplay

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .center, spacing: 12) {
                details
                Spacer(minLength: 4)
                timer.frame(maxWidth: 115)
            }
            VStack(alignment: .leading, spacing: 10) {
                details
                timer.frame(maxWidth: .infinity, alignment: .trailing)
            }
        }
        .padding(16)
        .foregroundStyle(.white)
    }

    private var details: some View {
        VStack(alignment: .leading, spacing: 5) {
            Label(display.status, systemImage: display.symbol)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.white.opacity(0.8))
            Text(display.state.title)
                .font(.headline)
                .lineLimit(2)
            if !display.detail.isEmpty {
                Text(display.detail)
                    .font(.subheadline)
                    .foregroundStyle(.white.opacity(0.72))
                    .lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var timer: some View {
        WorkoutActivityTimer(display: display)
            .font(.title.weight(.semibold))
    }
}
