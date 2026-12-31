import XCTest
@testable import RivunexIOS

final class BackgroundSyncTests: XCTestCase {
    func testExpiryCancelsWorkerAndCompletesOnlyOnce() async {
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
        await fulfillment(of: [started], timeout: 12)
        run.finish(success: false)
        run.finish(success: true)
        await fulfillment(of: [cancelled, completed], timeout: 12)
    }

    func testSuccessfulWorkerIgnoresLateExpiry() async {
        let completed = expectation(description: "reported success")
        completed.assertForOverFulfill = true
        let run = SyncRun { success in
            XCTAssertTrue(success)
            completed.fulfill()
        }
        run.start {}
        await fulfillment(of: [completed], timeout: 12)
        run.finish(success: false)
    }
}
