import BackgroundTasks
import Foundation

/// Opt in from the application delegate. Register exactly once per task ID before launch finishes.
public struct BackgroundSync: Sendable {
    public let identifier: String

    public init(identifier: String) { self.identifier = identifier }

    public func register(work: @escaping @Sendable () async throws -> Void) -> Bool {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: identifier, using: nil) { task in
            guard let processing = task as? BGProcessingTask else {
                task.setTaskCompleted(success: false)
                return
            }
            let run = SyncRun { success in
                processing.expirationHandler = nil
                processing.setTaskCompleted(success: success)
            }
            processing.expirationHandler = { run.finish(success: false) }
            run.start(work)
        }
    }

    public func schedule(earliestBegin: Date? = nil) throws {
        let request = BGProcessingTaskRequest(identifier: identifier)
        request.requiresNetworkConnectivity = true
        request.earliestBeginDate = earliestBegin
        try BGTaskScheduler.shared.submit(request)
    }

    public func cancelPending() {
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: identifier)
    }
}

/// Expiry, the local deadline and the worker may race. The lock gates the one completion
/// and protects the worker reference. Never run application or cancellation callbacks under it.
final class SyncRun: @unchecked Sendable {
    private let lock = NSLock()
    private var completion: ((Bool) -> Void)?
    private var worker: Task<Void, Never>?

    init(completion: @escaping (Bool) -> Void) { self.completion = completion }

    func start(_ work: @escaping @Sendable () async throws -> Void) {
        lock.lock()
        defer { lock.unlock() }
        guard completion != nil, worker == nil else { return }
        // The OS has already granted a short background execution window.
        // Avoid deferring the worker until after the expiration deadline.
        worker = Task.detached(priority: .medium) { [self] in
            do {
                try Task.checkCancellation()
                try await work()
                finish(success: !Task.isCancelled)
            } catch {
                finish(success: false)
            }
        }
        DispatchQueue.global().asyncAfter(deadline: .now() + 20) { [weak self] in
            self?.finish(success: false)
        }
    }

    func finish(success: Bool) {
        lock.lock()
        let reply = completion
        let current = worker
        completion = nil
        worker = nil
        lock.unlock()
        if !success { current?.cancel() }
        reply?(success)
    }
}
