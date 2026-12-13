import Foundation
import WatchConnectivity
import UserNotifications
import WatchKit

/// Receives the workout state the iPhone app mirrors over WatchConnectivity.
final class WorkoutMirror: NSObject, ObservableObject, WCSessionDelegate, UNUserNotificationCenterDelegate {
    @Published var exercise = ""
    @Published var set = 0
    @Published var sets = 0
    @Published var weight = 0.0
    @Published var restEndsAt: Date?
    @Published var nextLabel = ""
    @Published var nextDetail = ""
    @Published var active = false
    @Published var errorMessage: String?
    /// The command waiting on the iPhone's answer, so the buttons can show they're working.
    @Published var sending: Command?

    /// What the watch's buttons ask the iPhone to do; the raw value is the message the app expects
    /// (mobile/src/watchCommands.ts).
    enum Command: String {
        case completeSet, skipRest, addRest
        var label: String {
            switch self {
            case .completeSet: return "Logging set…"
            case .skipRest: return "Skipping rest…"
            case .addRest: return "Adding rest…"
            }
        }
    }

    private var restTask: Task<Void, Never>?

    override init() {
        super.init()
        guard WCSession.isSupported() else {
            errorMessage = "WatchConnectivity is not supported on this device."
            return
        }
        WCSession.default.delegate = self
        WCSession.default.activate()
        UNUserNotificationCenter.current().delegate = self
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { granted, error in
            DispatchQueue.main.async {
                if let error { self.errorMessage = "Watch notification permission failed: \(error.localizedDescription)" }
                else if !granted { self.errorMessage = "Allow notifications for Workout on the watch to feel rest end." }
            }
        }
    }

    /// Sends a button press to the iPhone. The phone has to be reachable (the app running); the
    /// result of a press shows up as the mirrored workout changing, and a refusal (resting, an
    /// AMRAP or timed set, no weight yet) comes back here and is shown.
    func send(_ command: Command) {
        guard sending == nil else { return }
        guard WCSession.default.isReachable else {
            fail("iPhone isn't reachable. Open the Workout app on your phone.")
            return
        }
        errorMessage = nil
        sending = command
        WCSession.default.sendMessage(["command": command.rawValue], replyHandler: { reply in
            DispatchQueue.main.async {
                self.sending = nil
                if reply["ok"] as? Bool == true {
                    WKInterfaceDevice.current().play(.success)
                } else {
                    self.fail((reply["error"] as? String) ?? "The iPhone didn't accept \(command.rawValue): \(reply)")
                }
            }
        }, errorHandler: { error in
            DispatchQueue.main.async {
                self.sending = nil
                self.fail("Couldn't reach the iPhone: \(error.localizedDescription)")
            }
        })
    }

    private func fail(_ message: String) {
        errorMessage = message
        WKInterfaceDevice.current().play(.failure)
    }

    // The app on screen already taps the wrist when rest ends (scheduleRestHaptic), so the
    // notification only shows when the app is in the background.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        []
    }

    /// A notification made on the watch itself, so rest ending buzzes the wrist even while the
    /// phone is open (iOS only mirrors the phone's notification when the phone is locked).
    private func scheduleRestNotification() {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: ["rest-complete"])
        guard let end = restEndsAt else { return }
        let seconds = end.timeIntervalSinceNow
        guard seconds >= 1 else { return }
        let content = UNMutableNotificationContent()
        content.title = "Rest complete"
        content.body = nextDetail.isEmpty ? "Time for your next set." : "\(nextLabel): \(nextDetail)"
        content.sound = .default
        let request = UNNotificationRequest(
            identifier: "rest-complete", content: content,
            trigger: UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false))
        center.add(request) { error in
            if let error { DispatchQueue.main.async { self.errorMessage = "Couldn't schedule the rest alert: \(error.localizedDescription)" } }
        }
    }

    private func cancelRestNotification() {
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ["rest-complete"])
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        if let error {
            DispatchQueue.main.async { self.errorMessage = "Watch connection failed: \(error.localizedDescription)" }
            return
        }
        // Pick up whatever the phone sent while this app wasn't running.
        let context = session.receivedApplicationContext
        if !context.isEmpty { apply(context) }
    }

    func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
        apply(context)
    }

    private func apply(_ context: [String: Any]) {
        DispatchQueue.main.async {
            if context["ended"] as? Bool == true {
                self.active = false
                self.restEndsAt = nil
                self.restTask?.cancel()
                self.cancelRestNotification()
                return
            }
            guard let exercise = context["exercise"] as? String,
                  let set = context["set"] as? Int,
                  let sets = context["sets"] as? Int else {
                self.errorMessage = "Unexpected workout data from iPhone: \(context)"
                return
            }
            self.errorMessage = nil
            self.exercise = exercise
            self.set = set
            self.sets = sets
            self.weight = (context["weight"] as? Double) ?? 0
            self.nextLabel = (context["nextLabel"] as? String) ?? ""
            self.nextDetail = (context["nextDetail"] as? String) ?? ""
            self.active = true
            if let ms = context["restEndsAt"] as? Double {
                self.restEndsAt = Date(timeIntervalSince1970: ms / 1000)
                self.scheduleRestHaptic()
                self.scheduleRestNotification()
            } else {
                self.restEndsAt = nil
                self.restTask?.cancel()
                self.cancelRestNotification()
            }
        }
    }

    /// Taps the wrist when rest ends while this app is on screen; when it isn't, the
    /// iPhone's rest-complete notification is mirrored to the watch by iOS instead.
    private func scheduleRestHaptic() {
        restTask?.cancel()
        guard let end = restEndsAt else { return }
        restTask = Task { @MainActor in
            let delay = end.timeIntervalSinceNow
            guard delay > 0 else { return }
            try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
            if Task.isCancelled { return }
            WKInterfaceDevice.current().play(.notification)
            self.restEndsAt = nil
        }
    }
}
