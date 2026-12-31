import AVFoundation
import CoreLocation
import LocalAuthentication
import UIKit
import UserNotifications

/// Opt-in Swift APIs for a foreground, user-initiated action. Never registered with JavaScriptCore.
/// Keep one instance per scene and call cancel() when its owner disconnects.
@MainActor public final class DeviceServices: NSObject, CLLocationManagerDelegate,
                                             UIImagePickerControllerDelegate, UINavigationControllerDelegate {
    public enum Failure: Error { case unavailable, denied, busy, cancelled, invalidInput }
    private var manager: CLLocationManager?
    private var locationReply: ((Result<CLLocation, Error>) -> Void)?
    private weak var camera: UIImagePickerController?
    private var photoReply: ((Result<UIImage, Error>) -> Void)?
    private var authentication: LAContext?

    private func configured(_ key: String) -> Bool {
        guard let reason = Bundle.main.object(forInfoDictionaryKey: key) as? String else { return false }
        return !reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    public func readClipboard() throws -> String? {
        guard UIApplication.shared.applicationState == .active else { throw Failure.unavailable }
        let text = UIPasteboard.general.string
        guard (text?.utf16.count ?? 0) <= 100_000 else { throw Failure.invalidInput }
        return text
    }

    public func writeClipboard(_ text: String) throws {
        guard UIApplication.shared.applicationState == .active else { throw Failure.unavailable }
        guard text.utf16.count <= 100_000 else { throw Failure.invalidInput }
        UIPasteboard.general.setItems([["public.utf8-plain-text": text]], options: [.localOnly: true])
    }

    public var cameraAuthorization: AVAuthorizationStatus { AVCaptureDevice.authorizationStatus(for: .video) }

    public func requestCameraPermission() async throws -> Bool {
        guard configured("NSCameraUsageDescription"), UIImagePickerController.isSourceTypeAvailable(.camera),
              UIApplication.shared.applicationState == .active else { throw Failure.unavailable }
        return await AVCaptureDevice.requestAccess(for: .video)
    }

    /// Return the captured image to the native owner without writing to the user's photo library.
    public func takePhoto(from presenter: UIViewController, completion: @escaping (Result<UIImage, Error>) -> Void) throws {
        guard photoReply == nil, presenter.presentedViewController == nil else { throw Failure.busy }
        guard configured("NSCameraUsageDescription"), UIImagePickerController.isSourceTypeAvailable(.camera),
              UIApplication.shared.applicationState == .active, presenter.viewIfLoaded?.window != nil
        else { throw Failure.unavailable }
        guard cameraAuthorization == .authorized else { throw Failure.denied }
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.modalPresentationStyle = .fullScreen
        picker.delegate = self
        camera = picker
        photoReply = completion
        presenter.present(picker, animated: true)
    }

    public func imagePickerController(_ picker: UIImagePickerController,
                                      didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
        guard picker === camera else { return }
        guard let image = info[.originalImage] as? UIImage else { finishCamera(.failure(Failure.unavailable)); return }
        finishCamera(.success(image))
    }

    public func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        if picker === camera { finishCamera(.failure(Failure.cancelled)) }
    }

    private func finishCamera(_ result: Result<UIImage, Error>) {
        let reply = photoReply
        photoReply = nil
        camera?.delegate = nil
        camera?.dismiss(animated: false)
        camera = nil
        reply?(result)
    }

    /// Ask for when-in-use access only as part of this one-shot location request.
    public func locateOnce(completion: @escaping (Result<CLLocation, Error>) -> Void) throws {
        guard manager == nil else { throw Failure.busy }
        guard configured("NSLocationWhenInUseUsageDescription"), UIApplication.shared.applicationState == .active
        else { throw Failure.unavailable }
        let request = CLLocationManager()
        request.desiredAccuracy = kCLLocationAccuracyHundredMeters
        manager = request
        locationReply = completion
        // The initial authorization callback arrives when the delegate is installed.
        request.delegate = self
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard self.manager === manager else { return }
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .authorizedAlways, .authorizedWhenInUse: manager.requestLocation()
        default: finishLocation(.failure(Failure.denied))
        }
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard self.manager === manager else { return }
        guard let location = locations.last, location.horizontalAccuracy >= 0 else {
            finishLocation(.failure(Failure.unavailable))
            return
        }
        finishLocation(.success(location))
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        if self.manager === manager { finishLocation(.failure(error)) }
    }

    private func finishLocation(_ result: Result<CLLocation, Error>) {
        let reply = locationReply
        locationReply = nil
        manager?.delegate = nil
        manager?.stopUpdatingLocation()
        manager = nil
        reply?(result)
    }

    public func authenticateWithBiometrics(reason: String) async throws -> Bool {
        guard authentication == nil else { throw Failure.busy }
        guard configured("NSFaceIDUsageDescription"), UIApplication.shared.applicationState == .active
        else { throw Failure.unavailable }
        guard !reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { throw Failure.invalidInput }
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        else { throw Failure.unavailable }
        authentication = context
        defer { if authentication === context { authentication = nil } }
        let result = try await context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason)
        guard authentication === context else { throw Failure.cancelled }
        return result
    }

    public func requestNotificationPermission() async throws -> Bool {
        guard UIApplication.shared.applicationState == .active else { throw Failure.unavailable }
        return try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
    }

    public func scheduleNotification(id: String, title: String, body: String, after seconds: TimeInterval) async throws {
        guard !id.isEmpty, seconds.isFinite, (1...31_536_000).contains(seconds) else { throw Failure.invalidInput }
        let center = UNUserNotificationCenter.current()
        let authorization = await center.notificationSettings().authorizationStatus
        guard authorization == .authorized || authorization == .provisional else { throw Failure.denied }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
        try await center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
    }

    public func cancel() {
        authentication?.invalidate()
        authentication = nil
        finishLocation(.failure(Failure.cancelled))
        finishCamera(.failure(Failure.cancelled))
    }
}
