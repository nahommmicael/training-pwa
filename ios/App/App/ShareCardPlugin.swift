import Capacitor
import UIKit

@objc(ShareCardPlugin)
final class ShareCardPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "ShareCardPlugin"
    let jsName = "ShareCard"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "sharePNG", returnType: CAPPluginReturnPromise)
    ]

    @objc func sharePNG(_ call: CAPPluginCall) {
        guard let encoded = call.getString("base64"),
              let data = Data(base64Encoded: encoded),
              !data.isEmpty, data.count <= 20_000_000 else {
            call.reject("Invalid PNG")
            return
        }
        let name = call.getString("format") == "post" ? "training-post.png" : "training-story.png"
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let url = directory.appendingPathComponent(name)
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try data.write(to: url, options: .atomic)
        } catch {
            try? FileManager.default.removeItem(at: directory)
            call.reject("Could not write share image")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard var presenter = self?.bridge?.viewController else {
                try? FileManager.default.removeItem(at: directory)
                call.reject("Share sheet unavailable")
                return
            }
            while let next = presenter.presentedViewController { presenter = next }
            let controller = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            if let popover = controller.popoverPresentationController {
                popover.sourceView = presenter.view
                popover.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 1, height: 1)
            }
            controller.completionWithItemsHandler = { _, _, _, error in
                try? FileManager.default.removeItem(at: directory)
                if let error { call.reject(error.localizedDescription) } else { call.resolve() }
            }
            presenter.present(controller, animated: true)
        }
    }
}
