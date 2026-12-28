import Capacitor
import UIKit

@objc(AppIconPlugin)
final class AppIconPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "AppIconPlugin"
    let jsName = "OMUSAppIcon"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getCurrentIcon", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setIcon", returnType: CAPPluginReturnPromise)
    ]
    private let icons = ["blue": "AppIconBlau", "beige": "AppIconBeige", "rose": "AppIconRose"]

    @objc func getCurrentIcon(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let app = UIApplication.shared
            let key = self.icons.first { $0.value == app.alternateIconName }?.key
            call.resolve(["name": key ?? "graphit", "supported": app.supportsAlternateIcons])
        }
    }

    @objc func setIcon(_ call: CAPPluginCall) {
        guard let key = call.getString("name"), icons[key] != nil || ["default", "graphit"].contains(key) else {
            call.reject("Invalid icon")
            return
        }
        DispatchQueue.main.async {
            let app = UIApplication.shared
            guard app.supportsAlternateIcons, app.applicationState == .active else {
                call.reject("Icon change unavailable")
                return
            }
            guard app.alternateIconName != self.icons[key] else { call.resolve(); return }
            app.setAlternateIconName(self.icons[key]) { error in
                if error != nil { call.reject("Icon change failed") }
                else { call.resolve() }
            }
        }
    }
}
