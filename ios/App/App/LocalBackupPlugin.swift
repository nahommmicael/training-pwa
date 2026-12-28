import Capacitor
import Foundation

@objc(LocalBackupPlugin)
final class LocalBackupPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "LocalBackupPlugin"
    let jsName = "LocalBackup"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "writeSnapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteSnapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readSnapshot", returnType: CAPPluginReturnPromise)
    ]
    private let queue = DispatchQueue(label: "training.local-backup", qos: .utility)

    private func snapshotURL() throws -> URL {
        let directory = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        return directory.appendingPathComponent("training-auto-backup.json")
    }

    @objc func writeSnapshot(_ call: CAPPluginCall) {
        guard let json = call.getString("json"), let data = json.data(using: .utf8) else {
            call.reject("Invalid backup JSON")
            return
        }
        queue.async {
            do {
                guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                      object["format"] as? String == "training-backup-v2" else {
                    call.reject("Invalid backup format")
                    return
                }
                try data.write(to: self.snapshotURL(), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                call.resolve()
            } catch { call.reject("Could not write backup", nil, error) }
        }
    }

    @objc func deleteSnapshot(_ call: CAPPluginCall) {
        queue.async {
            do {
                try FileManager.default.removeItem(at: self.snapshotURL())
                call.resolve()
            } catch CocoaError.fileNoSuchFile {
                call.resolve()
            } catch {
                call.reject("Could not remove local backup", nil, error)
            }
        }
    }

    @objc func readSnapshot(_ call: CAPPluginCall) {
        queue.async {
            do {
                let url = try self.snapshotURL()
                guard FileManager.default.fileExists(atPath: url.path) else {
                    call.resolve(["json": NSNull()])
                    return
                }
                let json = try String(contentsOf: url, encoding: .utf8)
                call.resolve(["json": json])
            } catch { call.reject("Could not read backup", nil, error) }
        }
    }
}
