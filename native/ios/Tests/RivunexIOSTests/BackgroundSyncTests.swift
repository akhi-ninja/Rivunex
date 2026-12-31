import XCTest
@testable import RivunexIOS

final class BackgroundSyncTests: XCTestCase {
    func testExpiryCancelsWorkerAndCompletesOnlyOnce() {
        let started = expectation(description: "worker started")
        let cancelled = expectation(description: "worker observed cancellation")
        let completed = expectation(description: "reported failure")
        completed.assertForOverFulfill = true
        let run = SyncRun { success in
            XCTAssertFalse(success)
            completed.fulfill()
        }
        run.start {
            started.fulfill()
            do { try await Task.sleep(nanoseconds: 30_000_000_000) }
            catch is CancellationError { cancelled.fulfill() }
        }
        wait(for: [started], timeout: 5)
        run.finish(success: false)
        run.finish(success: true)
        wait(for: [cancelled, completed], timeout: 5)
    }

    func testSuccessfulWorkerIgnoresLateExpiry() {
        let completed = expectation(description: "reported success")
        completed.assertForOverFulfill = true
        let run = SyncRun { success in
            XCTAssertTrue(success)
            completed.fulfill()
        }
        run.start {}
        wait(for: [completed], timeout: 5)
        run.finish(success: false)
    }
}
