import Foundation
import SQLite3

/// Small, synchronous snapshots for the native offline adapter. Keep credentials in the Keychain.
@MainActor public final class OfflineStore {
    public enum Failure: Error { case invalidKey, invalidValue, database }
    private let database: OpaquePointer

    public init(url: URL) throws {
        var handle: OpaquePointer?
        guard url.isFileURL, sqlite3_open(url.path, &handle) == SQLITE_OK, let handle else {
            if let handle { sqlite3_close(handle) }
            throw Failure.database
        }
        // Bound the wait if another process is writing. Surface contention as an error.
        sqlite3_busy_timeout(handle, 100)
        let schema = "CREATE TABLE IF NOT EXISTS snapshots (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)"
        guard sqlite3_exec(handle, schema, nil, nil, nil) == SQLITE_OK else {
            sqlite3_close(handle)
            throw Failure.database
        }
        database = handle
    }

    deinit { sqlite3_close(database) }

    public func read(_ key: String) throws -> String? {
        let statement = try prepare("SELECT value FROM snapshots WHERE key = ?1", key: key)
        defer { sqlite3_finalize(statement) }
        switch sqlite3_step(statement) {
        case SQLITE_DONE: return nil
        case SQLITE_ROW:
            guard let start = sqlite3_column_text(statement, 0) else { throw Failure.database }
            let size = Int(sqlite3_column_bytes(statement, 0))
            guard size <= 262_144,
                  let value = String(bytes: UnsafeBufferPointer(start: start, count: size), encoding: .utf8)
            else { throw Failure.invalidValue }
            return value
        default: throw Failure.database
        }
    }

    /// Each branch is a single SQL statement, including the absence check for a new snapshot.
    public func compareAndSet(_ key: String, expected: String?, next: String?) throws -> Bool {
        let statement: OpaquePointer
        switch (expected, next) {
        case (nil, nil): return try read(key) == nil
        case (nil, let value?):
            statement = try prepare("INSERT INTO snapshots(key, value) VALUES (?1, ?2) ON CONFLICT(key) DO NOTHING",
                                    key: key, value)
        case (let old?, nil):
            statement = try prepare("DELETE FROM snapshots WHERE key = ?1 AND value = ?2", key: key, old)
        case (let old?, let value?):
            statement = try prepare("UPDATE snapshots SET value = ?3 WHERE key = ?1 AND value = ?2",
                                    key: key, old, value)
        }
        defer { sqlite3_finalize(statement) }
        guard sqlite3_step(statement) == SQLITE_DONE else { throw Failure.database }
        return sqlite3_changes(database) == 1
    }

    private func prepare(_ sql: String, key: String, _ values: String...) throws -> OpaquePointer {
        guard (1...80).contains(key.utf8.count),
              key.utf8.allSatisfy({ (65...90).contains($0) || (97...122).contains($0)
                  || (48...57).contains($0) || $0 == 45 || $0 == 46 || $0 == 95 })
        else { throw Failure.invalidKey }
        guard values.allSatisfy({ $0.utf8.count <= 262_144 && !$0.utf8.contains(0) }) else { throw Failure.invalidValue }
        var result: OpaquePointer?
        guard sqlite3_prepare_v2(database, sql, -1, &result, nil) == SQLITE_OK, let result
        else { throw Failure.database }
        let copy = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
        for (index, text) in ([key] + values).enumerated() {
            let status = text.withCString {
                sqlite3_bind_text(result, Int32(index + 1), $0, Int32(text.utf8.count), copy)
            }
            guard status == SQLITE_OK else {
                sqlite3_finalize(result)
                throw Failure.database
            }
        }
        return result
    }
}
