import Capacitor
import Foundation
import SQLite3

private let SQLITE_TRANSIENT = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

/// Native Apple SQLite3 persistence plugin (Capacitor 9, zero third-party deps).
///
/// Enforces Apple Guideline 5.1.3 physically at the database level:
/// 1. `training-primary.sqlite` (Application Support, WAL mode, eligible for future private iCloud backup):
///    holds training logs, plans, templates, exercises, settings, preferences, and atomic active-session journal.
/// 2. `healthkit-cache.sqlite` (Library/Caches, `isExcludedFromBackup = true`):
///    holds local HealthKit metric caches strictly isolated from iCloud backup.
@objc(NativeSQLitePlugin)
final class NativeSQLitePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "NativeSQLitePlugin"
    let jsName = "NativeSQLite"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readAllRecords", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeBatch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveActiveSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readActiveSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writePreference", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readPreferences", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeHealthCache", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readHealthCache", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearHealthCache", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise),
    ]

    private let queue = DispatchQueue(label: "training.native-sqlite", qos: .userInitiated)
    private var primaryDb: OpaquePointer?
    private var healthDb: OpaquePointer?
    private var journalMode: String = "wal"
    private var healthCacheExcludedFromBackup: Bool = false

    deinit {
        if let db = primaryDb { sqlite3_close_v2(db) }
        if let db = healthDb { sqlite3_close_v2(db) }
    }

    // MARK: - Database Setup

    private func primaryDatabaseURL() throws -> URL {
        let appSupport = try FileManager.default.url(
            for: .applicationSupportDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )
        let dir = appSupport.appendingPathComponent("TrainingDB", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("training-primary.sqlite")
    }

    private func healthCacheDatabaseURL() throws -> URL {
        let caches = try FileManager.default.url(
            for: .cachesDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )
        var dir = caches.appendingPathComponent("TrainingHealthCache", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        var dirValues = URLResourceValues()
        dirValues.isExcludedFromBackup = true
        try? dir.setResourceValues(dirValues)
        return dir.appendingPathComponent("healthkit-cache.sqlite")
    }

    private func applyFileProtection(at url: URL) {
        let attrs: [FileAttributeKey: Any] = [
            .protectionKey: FileProtectionType.completeUntilFirstUserAuthentication
        ]
        try? FileManager.default.setAttributes(attrs, ofItemAtPath: url.path)
        for suffix in ["-wal", "-shm"] {
            let sidecar = url.path + suffix
            if FileManager.default.fileExists(atPath: sidecar) {
                try? FileManager.default.setAttributes(attrs, ofItemAtPath: sidecar)
            }
        }
    }

    private func ensureDatabasesOpen() throws {
        if primaryDb == nil {
            var primaryURL = try primaryDatabaseURL()
            var dbPtr: OpaquePointer?
            let flags = SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX
            guard sqlite3_open_v2(primaryURL.path, &dbPtr, flags, nil) == SQLITE_OK, let opened = dbPtr else {
                let msg = dbPtr.flatMap { String(cString: sqlite3_errmsg($0)) } ?? "Unknown SQLite open error"
                if let p = dbPtr { sqlite3_close_v2(p) }
                throw NSError(domain: "NativeSQLite", code: 1, userInfo: [NSLocalizedDescriptionKey: msg])
            }
            primaryDb = opened
            journalMode = try querySingleString(opened, sql: "PRAGMA journal_mode = WAL;") ?? "wal"
            try exec(opened, sql: """
                PRAGMA synchronous = NORMAL;
                PRAGMA busy_timeout = 5000;
                PRAGMA foreign_keys = ON;
                CREATE TABLE IF NOT EXISTS meta (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS training_records (
                    table_name TEXT NOT NULL,
                    record_key TEXT NOT NULL,
                    payload TEXT NOT NULL,
                    updated_at INTEGER NOT NULL,
                    PRIMARY KEY (table_name, record_key)
                );
                CREATE INDEX IF NOT EXISTS idx_training_records_table
                    ON training_records (table_name);
                CREATE TABLE IF NOT EXISTS active_session_journal (
                    id TEXT PRIMARY KEY,
                    started_at INTEGER NOT NULL,
                    current_exercise_index INTEGER NOT NULL,
                    rest_ends_at INTEGER,
                    rest_duration_sec INTEGER,
                    rest_exercise_name TEXT,
                    payload TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS app_preferences (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                """)
            var resValues = URLResourceValues()
            resValues.isExcludedFromBackup = false
            try? primaryURL.setResourceValues(resValues)
            applyFileProtection(at: primaryURL)
        }

        if healthDb == nil {
            var healthURL = try healthCacheDatabaseURL()
            var dbPtr: OpaquePointer?
            let flags = SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX
            guard sqlite3_open_v2(healthURL.path, &dbPtr, flags, nil) == SQLITE_OK, let opened = dbPtr else {
                let msg = dbPtr.flatMap { String(cString: sqlite3_errmsg($0)) } ?? "Unknown HealthKit SQLite open error"
                if let p = dbPtr { sqlite3_close_v2(p) }
                throw NSError(domain: "NativeSQLite", code: 2, userInfo: [NSLocalizedDescriptionKey: msg])
            }
            healthDb = opened
            try exec(opened, sql: """
                PRAGMA journal_mode = WAL;
                PRAGMA synchronous = NORMAL;
                PRAGMA busy_timeout = 5000;
                CREATE TABLE IF NOT EXISTS health_cache (
                    metric_key TEXT PRIMARY KEY,
                    sampled_at INTEGER NOT NULL,
                    payload TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                """)
            var resValues = URLResourceValues()
            resValues.isExcludedFromBackup = true
            try? healthURL.setResourceValues(resValues)
            healthCacheExcludedFromBackup = (try? healthURL.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup) ?? true
            applyFileProtection(at: healthURL)
        }
    }

    // MARK: - SQLite Helpers

    private func exec(_ db: OpaquePointer, sql: String) throws {
        var errMsg: UnsafeMutablePointer<CChar>?
        let rc = sqlite3_exec(db, sql, nil, nil, &errMsg)
        if rc != SQLITE_OK {
            let message = errMsg.map { String(cString: $0) } ?? String(cString: sqlite3_errmsg(db))
            sqlite3_free(errMsg)
            throw NSError(domain: "NativeSQLite", code: Int(rc), userInfo: [NSLocalizedDescriptionKey: message])
        }
    }

    private func querySingleString(_ db: OpaquePointer, sql: String) throws -> String? {
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else {
            throw NSError(domain: "NativeSQLite", code: 3, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
        }
        defer { sqlite3_finalize(stmt) }
        if sqlite3_step(stmt) == SQLITE_ROW, let cStr = sqlite3_column_text(stmt, 0) {
            return String(cString: cStr)
        }
        return nil
    }

    private func nowMs() -> Int64 {
        Int64(Date().timeIntervalSince1970 * 1000.0)
    }

    private func lastCrashRecoveryAt() -> NSNumber? {
        let value = UserDefaults.standard.double(forKey: "training.lastWebViewRecoveryAt")
        return value > 0 ? NSNumber(value: Int64(value)) : nil
    }

    // MARK: - Plugin API

    @objc func open(_ call: CAPPluginCall) {
        queue.async {
            do {
                try self.ensureDatabasesOpen()
                call.resolve([
                    "ready": true,
                    "journalMode": self.journalMode.lowercased(),
                    "schemaVersion": 1,
                    "healthCacheExcludedFromBackup": self.healthCacheExcludedFromBackup,
                    "lastCrashRecoveryAt": self.lastCrashRecoveryAt() ?? NSNull(),
                ])
            } catch {
                call.reject("Could not open SQLite database", nil, error)
            }
        }
    }

    @objc func readAllRecords(_ call: CAPPluginCall) {
        queue.async {
            do {
                try self.ensureDatabasesOpen()
                guard let db = self.primaryDb else { throw NSError(domain: "NativeSQLite", code: 4) }

                var meta: [String: String] = [:]
                do {
                    var stmt: OpaquePointer?
                    guard sqlite3_prepare_v2(db, "SELECT key, value FROM meta;", -1, &stmt, nil) == SQLITE_OK else {
                        throw NSError(domain: "NativeSQLite", code: 5, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                    }
                    defer { sqlite3_finalize(stmt) }
                    while sqlite3_step(stmt) == SQLITE_ROW {
                        if let k = sqlite3_column_text(stmt, 0), let v = sqlite3_column_text(stmt, 1) {
                            meta[String(cString: k)] = String(cString: v)
                        }
                    }
                }

                var records: [String: [[String: String]]] = [:]
                do {
                    var stmt: OpaquePointer?
                    guard sqlite3_prepare_v2(db, "SELECT table_name, record_key, payload FROM training_records;", -1, &stmt, nil) == SQLITE_OK else {
                        throw NSError(domain: "NativeSQLite", code: 6, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                    }
                    defer { sqlite3_finalize(stmt) }
                    while sqlite3_step(stmt) == SQLITE_ROW {
                        if let t = sqlite3_column_text(stmt, 0),
                           let k = sqlite3_column_text(stmt, 1),
                           let p = sqlite3_column_text(stmt, 2) {
                            let table = String(cString: t)
                            let entry: [String: String] = [
                                "key": String(cString: k),
                                "payload": String(cString: p),
                            ]
                            records[table, default: []].append(entry)
                        }
                    }
                }

                var activeSession: Any = NSNull()
                do {
                    var stmt: OpaquePointer?
                    guard sqlite3_prepare_v2(db, "SELECT payload FROM active_session_journal WHERE id = 'current' LIMIT 1;", -1, &stmt, nil) == SQLITE_OK else {
                        throw NSError(domain: "NativeSQLite", code: 7, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                    }
                    defer { sqlite3_finalize(stmt) }
                    if sqlite3_step(stmt) == SQLITE_ROW, let p = sqlite3_column_text(stmt, 0) {
                        activeSession = String(cString: p)
                    }
                }

                var preferences: [String: String] = [:]
                do {
                    var stmt: OpaquePointer?
                    guard sqlite3_prepare_v2(db, "SELECT key, value FROM app_preferences;", -1, &stmt, nil) == SQLITE_OK else {
                        throw NSError(domain: "NativeSQLite", code: 8, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                    }
                    defer { sqlite3_finalize(stmt) }
                    while sqlite3_step(stmt) == SQLITE_ROW {
                        if let k = sqlite3_column_text(stmt, 0), let v = sqlite3_column_text(stmt, 1) {
                            preferences[String(cString: k)] = String(cString: v)
                        }
                    }
                }

                call.resolve([
                    "meta": meta,
                    "records": records,
                    "activeSession": activeSession,
                    "preferences": preferences,
                    "lastCrashRecoveryAt": self.lastCrashRecoveryAt() ?? NSNull(),
                ])
            } catch {
                call.reject("Could not read SQLite records", nil, error)
            }
        }
    }

    @objc func writeBatch(_ call: CAPPluginCall) {
        let ops = call.getArray("ops", JSObject.self) ?? []
        let meta = call.getObject("meta") ?? [:]

        queue.async {
            do {
                try self.ensureDatabasesOpen()
                guard let db = self.primaryDb else { throw NSError(domain: "NativeSQLite", code: 9) }

                let ts = self.nowMs()
                try self.exec(db, sql: "BEGIN IMMEDIATE;")
                do {
                    var putStmt: OpaquePointer?
                    var delStmt: OpaquePointer?
                    var clearStmt: OpaquePointer?
                    var metaStmt: OpaquePointer?

                    defer {
                        sqlite3_finalize(putStmt)
                        sqlite3_finalize(delStmt)
                        sqlite3_finalize(clearStmt)
                        sqlite3_finalize(metaStmt)
                    }

                    guard sqlite3_prepare_v2(
                        db,
                        "INSERT OR REPLACE INTO training_records (table_name, record_key, payload, updated_at) VALUES (?, ?, ?, ?);",
                        -1,
                        &putStmt,
                        nil
                    ) == SQLITE_OK,
                    sqlite3_prepare_v2(
                        db,
                        "DELETE FROM training_records WHERE table_name = ? AND record_key = ?;",
                        -1,
                        &delStmt,
                        nil
                    ) == SQLITE_OK,
                    sqlite3_prepare_v2(
                        db,
                        "DELETE FROM training_records WHERE table_name = ?;",
                        -1,
                        &clearStmt,
                        nil
                    ) == SQLITE_OK,
                    sqlite3_prepare_v2(
                        db,
                        "INSERT OR REPLACE INTO meta (key, value, updated_at) VALUES (?, ?, ?);",
                        -1,
                        &metaStmt,
                        nil
                    ) == SQLITE_OK else {
                        throw NSError(domain: "NativeSQLite", code: 10, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                    }

                    var committedOps = 0
                    for item in ops {
                        guard let table = item["table"] as? String,
                              let op = item["op"] as? String else { continue }

                        if op == "put",
                           let key = item["key"] as? String,
                           let payload = item["payload"] as? String {
                            sqlite3_reset(putStmt)
                            sqlite3_clear_bindings(putStmt)
                            sqlite3_bind_text(putStmt, 1, table, -1, SQLITE_TRANSIENT)
                            sqlite3_bind_text(putStmt, 2, key, -1, SQLITE_TRANSIENT)
                            sqlite3_bind_text(putStmt, 3, payload, -1, SQLITE_TRANSIENT)
                            sqlite3_bind_int64(putStmt, 4, ts)
                            guard sqlite3_step(putStmt) == SQLITE_DONE else {
                                throw NSError(domain: "NativeSQLite", code: 11, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                            }
                            committedOps += 1
                        } else if op == "delete", let key = item["key"] as? String {
                            sqlite3_reset(delStmt)
                            sqlite3_clear_bindings(delStmt)
                            sqlite3_bind_text(delStmt, 1, table, -1, SQLITE_TRANSIENT)
                            sqlite3_bind_text(delStmt, 2, key, -1, SQLITE_TRANSIENT)
                            guard sqlite3_step(delStmt) == SQLITE_DONE else {
                                throw NSError(domain: "NativeSQLite", code: 12, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                            }
                            committedOps += 1
                        } else if op == "clear" {
                            sqlite3_reset(clearStmt)
                            sqlite3_clear_bindings(clearStmt)
                            sqlite3_bind_text(clearStmt, 1, table, -1, SQLITE_TRANSIENT)
                            guard sqlite3_step(clearStmt) == SQLITE_DONE else {
                                throw NSError(domain: "NativeSQLite", code: 13, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                            }
                            committedOps += 1
                        }
                    }

                    for (k, rawVal) in meta {
                        guard let v = rawVal as? String else { continue }
                        sqlite3_reset(metaStmt)
                        sqlite3_clear_bindings(metaStmt)
                        sqlite3_bind_text(metaStmt, 1, k, -1, SQLITE_TRANSIENT)
                        sqlite3_bind_text(metaStmt, 2, v, -1, SQLITE_TRANSIENT)
                        sqlite3_bind_int64(metaStmt, 3, ts)
                        guard sqlite3_step(metaStmt) == SQLITE_DONE else {
                            throw NSError(domain: "NativeSQLite", code: 14, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                        }
                    }

                    try self.exec(db, sql: "COMMIT;")
                    call.resolve(["committedOps": committedOps])
                } catch {
                    try? self.exec(db, sql: "ROLLBACK;")
                    throw error
                }
            } catch {
                call.reject("SQLite batch write failed", nil, error)
            }
        }
    }

    @objc func saveActiveSession(_ call: CAPPluginCall) {
        let sessionJson = call.getString("sessionJson")
        let startedAt = call.getDouble("startedAt").map { Int64($0) } ?? nowMs()
        let currentExerciseIndex = call.getInt("currentExerciseIndex") ?? 0
        let restEndsAt = call.getDouble("restEndsAt").map { Int64($0) }
        let restDurationSec = call.getInt("restDurationSec")
        let restExerciseName = call.getString("restExerciseName")

        queue.async {
            do {
                try self.ensureDatabasesOpen()
                guard let db = self.primaryDb else { throw NSError(domain: "NativeSQLite", code: 15) }

                let ts = self.nowMs()
                try self.exec(db, sql: "BEGIN IMMEDIATE;")
                do {
                    if let payload = sessionJson {
                        var stmt: OpaquePointer?
                        defer { sqlite3_finalize(stmt) }
                        guard sqlite3_prepare_v2(
                            db,
                            """
                            INSERT OR REPLACE INTO active_session_journal
                            (id, started_at, current_exercise_index, rest_ends_at, rest_duration_sec, rest_exercise_name, payload, updated_at)
                            VALUES ('current', ?, ?, ?, ?, ?, ?, ?);
                            """,
                            -1,
                            &stmt,
                            nil
                        ) == SQLITE_OK else {
                            throw NSError(domain: "NativeSQLite", code: 16, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                        }
                        sqlite3_bind_int64(stmt, 1, startedAt)
                        sqlite3_bind_int(stmt, 2, Int32(currentExerciseIndex))
                        if let endsAt = restEndsAt {
                            sqlite3_bind_int64(stmt, 3, endsAt)
                        } else {
                            sqlite3_bind_null(stmt, 3)
                        }
                        if let dur = restDurationSec {
                            sqlite3_bind_int(stmt, 4, Int32(dur))
                        } else {
                            sqlite3_bind_null(stmt, 4)
                        }
                        if let exName = restExerciseName {
                            sqlite3_bind_text(stmt, 5, exName, -1, SQLITE_TRANSIENT)
                        } else {
                            sqlite3_bind_null(stmt, 5)
                        }
                        sqlite3_bind_text(stmt, 6, payload, -1, SQLITE_TRANSIENT)
                        sqlite3_bind_int64(stmt, 7, ts)
                        guard sqlite3_step(stmt) == SQLITE_DONE else {
                            throw NSError(domain: "NativeSQLite", code: 17, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                        }

                        var recStmt: OpaquePointer?
                        defer { sqlite3_finalize(recStmt) }
                        guard sqlite3_prepare_v2(
                            db,
                            "INSERT OR REPLACE INTO training_records (table_name, record_key, payload, updated_at) VALUES ('activeWorkout', 'current', ?, ?);",
                            -1,
                            &recStmt,
                            nil
                        ) == SQLITE_OK else {
                            throw NSError(domain: "NativeSQLite", code: 18, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                        }
                        sqlite3_bind_text(recStmt, 1, payload, -1, SQLITE_TRANSIENT)
                        sqlite3_bind_int64(recStmt, 2, ts)
                        guard sqlite3_step(recStmt) == SQLITE_DONE else {
                            throw NSError(domain: "NativeSQLite", code: 19, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                        }
                    } else {
                        try self.exec(db, sql: "DELETE FROM active_session_journal WHERE id = 'current';")
                        try self.exec(db, sql: "DELETE FROM training_records WHERE table_name = 'activeWorkout' AND record_key = 'current';")
                    }

                    try self.exec(db, sql: "COMMIT;")
                    // Passive WAL checkpoint keeps active set/timer writes durable on disk immediately without stalling reads.
                    sqlite3_wal_checkpoint_v2(db, nil, SQLITE_CHECKPOINT_PASSIVE, nil, nil)
                    call.resolve(["updatedAt": ts])
                } catch {
                    try? self.exec(db, sql: "ROLLBACK;")
                    throw error
                }
            } catch {
                call.reject("Could not persist active workout session", nil, error)
            }
        }
    }

    @objc func readActiveSession(_ call: CAPPluginCall) {
        queue.async {
            do {
                try self.ensureDatabasesOpen()
                guard let db = self.primaryDb else { throw NSError(domain: "NativeSQLite", code: 20) }

                var stmt: OpaquePointer?
                defer { sqlite3_finalize(stmt) }
                guard sqlite3_prepare_v2(
                    db,
                    "SELECT payload, rest_ends_at, updated_at FROM active_session_journal WHERE id = 'current' LIMIT 1;",
                    -1,
                    &stmt,
                    nil
                ) == SQLITE_OK else {
                    throw NSError(domain: "NativeSQLite", code: 21, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                }

                if sqlite3_step(stmt) == SQLITE_ROW, let p = sqlite3_column_text(stmt, 0) {
                    let restEndsAt: Any = sqlite3_column_type(stmt, 1) == SQLITE_NULL
                        ? NSNull()
                        : NSNumber(value: sqlite3_column_int64(stmt, 1))
                    let updatedAt = sqlite3_column_int64(stmt, 2)
                    call.resolve([
                        "sessionJson": String(cString: p),
                        "restEndsAt": restEndsAt,
                        "updatedAt": updatedAt,
                    ])
                } else {
                    call.resolve([
                        "sessionJson": NSNull(),
                        "restEndsAt": NSNull(),
                        "updatedAt": NSNull(),
                    ])
                }
            } catch {
                call.reject("Could not read active workout session", nil, error)
            }
        }
    }

    @objc func writePreference(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), !key.isEmpty else {
            call.reject("Missing preference key")
            return
        }
        let value = call.getString("value")

        queue.async {
            do {
                try self.ensureDatabasesOpen()
                guard let db = self.primaryDb else { throw NSError(domain: "NativeSQLite", code: 22) }

                let ts = self.nowMs()
                if let val = value {
                    var stmt: OpaquePointer?
                    defer { sqlite3_finalize(stmt) }
                    guard sqlite3_prepare_v2(
                        db,
                        "INSERT OR REPLACE INTO app_preferences (key, value, updated_at) VALUES (?, ?, ?);",
                        -1,
                        &stmt,
                        nil
                    ) == SQLITE_OK else {
                        throw NSError(domain: "NativeSQLite", code: 23, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                    }
                    sqlite3_bind_text(stmt, 1, key, -1, SQLITE_TRANSIENT)
                    sqlite3_bind_text(stmt, 2, val, -1, SQLITE_TRANSIENT)
                    sqlite3_bind_int64(stmt, 3, ts)
                    guard sqlite3_step(stmt) == SQLITE_DONE else {
                        throw NSError(domain: "NativeSQLite", code: 24, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                    }
                } else {
                    var stmt: OpaquePointer?
                    defer { sqlite3_finalize(stmt) }
                    guard sqlite3_prepare_v2(
                        db,
                        "DELETE FROM app_preferences WHERE key = ?;",
                        -1,
                        &stmt,
                        nil
                    ) == SQLITE_OK else {
                        throw NSError(domain: "NativeSQLite", code: 25, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                    }
                    sqlite3_bind_text(stmt, 1, key, -1, SQLITE_TRANSIENT)
                    guard sqlite3_step(stmt) == SQLITE_DONE else {
                        throw NSError(domain: "NativeSQLite", code: 26, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                    }
                }
                call.resolve()
            } catch {
                call.reject("Could not write preference", nil, error)
            }
        }
    }

    @objc func readPreferences(_ call: CAPPluginCall) {
        queue.async {
            do {
                try self.ensureDatabasesOpen()
                guard let db = self.primaryDb else { throw NSError(domain: "NativeSQLite", code: 27) }

                var prefs: [String: String] = [:]
                var stmt: OpaquePointer?
                defer { sqlite3_finalize(stmt) }
                guard sqlite3_prepare_v2(db, "SELECT key, value FROM app_preferences;", -1, &stmt, nil) == SQLITE_OK else {
                    throw NSError(domain: "NativeSQLite", code: 28, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                }
                while sqlite3_step(stmt) == SQLITE_ROW {
                    if let k = sqlite3_column_text(stmt, 0), let v = sqlite3_column_text(stmt, 1) {
                        prefs[String(cString: k)] = String(cString: v)
                    }
                }
                call.resolve(["preferences": prefs])
            } catch {
                call.reject("Could not read preferences", nil, error)
            }
        }
    }

    // MARK: - Apple Guideline 5.1.3 Local-Only HealthKit Cache (Never in iCloud Backup)

    @objc func writeHealthCache(_ call: CAPPluginCall) {
        guard let metricKey = call.getString("metricKey"),
              let payload = call.getString("payload") else {
            call.reject("Missing health cache parameters")
            return
        }
        let sampledAt = call.getDouble("sampledAt").map { Int64($0) } ?? nowMs()

        queue.async {
            do {
                try self.ensureDatabasesOpen()
                guard let db = self.healthDb else { throw NSError(domain: "NativeSQLite", code: 29) }

                let ts = self.nowMs()
                var stmt: OpaquePointer?
                defer { sqlite3_finalize(stmt) }
                guard sqlite3_prepare_v2(
                    db,
                    "INSERT OR REPLACE INTO health_cache (metric_key, sampled_at, payload, updated_at) VALUES (?, ?, ?, ?);",
                    -1,
                    &stmt,
                    nil
                ) == SQLITE_OK else {
                    throw NSError(domain: "NativeSQLite", code: 30, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                }
                sqlite3_bind_text(stmt, 1, metricKey, -1, SQLITE_TRANSIENT)
                sqlite3_bind_int64(stmt, 2, sampledAt)
                sqlite3_bind_text(stmt, 3, payload, -1, SQLITE_TRANSIENT)
                sqlite3_bind_int64(stmt, 4, ts)
                guard sqlite3_step(stmt) == SQLITE_DONE else {
                    throw NSError(domain: "NativeSQLite", code: 31, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                }
                call.resolve(["excludedFromBackup": self.healthCacheExcludedFromBackup])
            } catch {
                call.reject("Could not write health cache", nil, error)
            }
        }
    }

    @objc func readHealthCache(_ call: CAPPluginCall) {
        queue.async {
            do {
                try self.ensureDatabasesOpen()
                guard let db = self.healthDb else { throw NSError(domain: "NativeSQLite", code: 32) }

                var entries: [[String: Any]] = []
                var stmt: OpaquePointer?
                defer { sqlite3_finalize(stmt) }
                guard sqlite3_prepare_v2(db, "SELECT metric_key, sampled_at, payload, updated_at FROM health_cache;", -1, &stmt, nil) == SQLITE_OK else {
                    throw NSError(domain: "NativeSQLite", code: 33, userInfo: [NSLocalizedDescriptionKey: String(cString: sqlite3_errmsg(db))])
                }
                while sqlite3_step(stmt) == SQLITE_ROW {
                    if let k = sqlite3_column_text(stmt, 0), let p = sqlite3_column_text(stmt, 2) {
                        entries.append([
                            "metricKey": String(cString: k),
                            "sampledAt": sqlite3_column_int64(stmt, 1),
                            "payload": String(cString: p),
                            "updatedAt": sqlite3_column_int64(stmt, 3),
                        ])
                    }
                }
                call.resolve([
                    "entries": entries,
                    "excludedFromBackup": self.healthCacheExcludedFromBackup,
                ])
            } catch {
                call.reject("Could not read health cache", nil, error)
            }
        }
    }

    @objc func clearHealthCache(_ call: CAPPluginCall) {
        queue.async {
            do {
                try self.ensureDatabasesOpen()
                guard let db = self.healthDb else { throw NSError(domain: "NativeSQLite", code: 34) }
                try self.exec(db, sql: "DELETE FROM health_cache;")
                call.resolve()
            } catch {
                call.reject("Could not clear health cache", nil, error)
            }
        }
    }

    @objc func getStatus(_ call: CAPPluginCall) {
        queue.async {
            do {
                try self.ensureDatabasesOpen()
                guard let db = self.primaryDb else { throw NSError(domain: "NativeSQLite", code: 35) }
                let countStr = try self.querySingleString(db, sql: "SELECT COUNT(*) FROM training_records;")
                let activeStr = try self.querySingleString(db, sql: "SELECT COUNT(*) FROM active_session_journal WHERE id = 'current';")
                call.resolve([
                    "ready": true,
                    "journalMode": self.journalMode.lowercased(),
                    "recordCount": Int(countStr ?? "0") ?? 0,
                    "hasActiveSession": (Int(activeStr ?? "0") ?? 0) > 0,
                    "healthCacheExcludedFromBackup": self.healthCacheExcludedFromBackup,
                    "lastCrashRecoveryAt": self.lastCrashRecoveryAt() ?? NSNull(),
                ])
            } catch {
                call.reject("Could not inspect SQLite status", nil, error)
            }
        }
    }
}
