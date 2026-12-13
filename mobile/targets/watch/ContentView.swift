import SwiftUI

struct ContentView: View {
    @EnvironmentObject var model: WorkoutMirror

    var body: some View {
        ScrollView {
            VStack(spacing: 6) {
                if let message = model.errorMessage {
                    Text(message).font(.footnote).foregroundStyle(.red).multilineTextAlignment(.center)
                }
                if !model.active {
                    Text("No active workout")
                        .font(.headline)
                    Text("Start one on your iPhone.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                } else if let end = model.restEndsAt, end > Date() {
                    Text("REST").font(.caption).foregroundStyle(.secondary)
                    Text(timerInterval: Date()...end, countsDown: true)
                        .font(.system(size: 44, weight: .bold, design: .monospaced))
                        .minimumScaleFactor(0.6)
                    if !model.nextDetail.isEmpty {
                        Text(model.nextLabel).font(.caption2).foregroundStyle(.secondary)
                        Text(model.nextDetail).font(.footnote).multilineTextAlignment(.center)
                    }
                    HStack {
                        control(.skipRest, title: "Skip", tint: .gray)
                        control(.addRest, title: "+30s", tint: .indigo)
                    }
                } else {
                    Text(model.exercise).font(.headline).multilineTextAlignment(.center)
                    Text("Set \(model.set) of \(model.sets)").font(.title3)
                    if model.weight > 0 {
                        Text("\(model.weight, specifier: "%g") lb").foregroundStyle(.secondary)
                    }
                    control(.completeSet, title: "Complete set", tint: .green)
                }
            }
            .padding()
            // While a press is waiting on the phone: dim the controls and cover them with the
            // action's label, so nothing shifts and it's clear something is happening.
            .overlay {
                if let command = model.sending {
                    VStack(spacing: 6) {
                        ProgressView()
                        Text(command.label).font(.footnote)
                    }
                    .padding()
                    .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
                }
            }
        }
    }

    private func control(_ command: WorkoutMirror.Command, title: String, tint: Color) -> some View {
        Button(title) { model.send(command) }
            .tint(tint)
            .disabled(model.sending != nil)
    }
}
