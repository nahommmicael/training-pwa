import SwiftUI
import UIKit
import WebKit
import Capacitor

/// Thin WKNavigationDelegate proxy around Capacitor's built-in WebViewDelegationHandler.
/// Adds loop-guarded WebView crash recovery and recovery telemetry without breaking any
/// Capacitor internal delegation or plugin routing.
private final class ResilientNavigationProxy: NSObject, WKNavigationDelegate {
    weak var target: WebViewDelegationHandler?
    private var recentRecoveryTimestamps: [TimeInterval] = []
    private let maxRecoveriesInWindow = 3
    private let recoveryWindowSec: TimeInterval = 15.0

    init(target: WebViewDelegationHandler) {
        self.target = target
        super.init()
    }

    override func responds(to aSelector: Selector!) -> Bool {
        if super.responds(to: aSelector) { return true }
        return target?.responds(to: aSelector) ?? false
    }

    override func forwardingTarget(for aSelector: Selector!) -> Any? {
        if let target = target, target.responds(to: aSelector) {
            return target
        }
        return super.forwardingTarget(for: aSelector)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        let now = Date().timeIntervalSince1970
        recentRecoveryTimestamps = recentRecoveryTimestamps.filter { now - $0 < recoveryWindowSec }
        guard recentRecoveryTimestamps.count < maxRecoveriesInWindow else {
            CAPLog.print("⚠️  Skipping WebView auto-reload after repeated crashes within 15s")
            return
        }
        recentRecoveryTimestamps.append(now)
        UserDefaults.standard.set(now * 1000.0, forKey: "training.lastWebViewRecoveryAt")
        CAPLog.print("♻️  WebView WebContent terminated — reloading & restoring from Native SQLite")
        target?.webViewWebContentProcessDidTerminate(webView)
    }
}

private final class BouncingBridgeViewController: CAPBridgeViewController {
    private var navigationProxy: ResilientNavigationProxy?

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(NativeSQLitePlugin())
        bridge?.registerPluginInstance(HealthWeightPlugin())
        bridge?.registerPluginInstance(RestChimePlugin())
        bridge?.registerPluginInstance(WorkoutLiveActivityPlugin())
        bridge?.registerPluginInstance(TextureHapticsPlugin())
        bridge?.registerPluginInstance(ShareCardPlugin())
        bridge?.registerPluginInstance(LocalBackupPlugin())
        installCrashRecoveryProxy()
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        enableNativeBounce()
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleDidBecomeActive),
            name: UIApplication.didBecomeActiveNotification,
            object: nil
        )
    }

    deinit {
        NotificationCenter.default.removeObserver(self, name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        enableNativeBounce()
    }

    private func installCrashRecoveryProxy() {
        guard let capBridge = bridge as? CapacitorBridge, let webView = webView else { return }
        let proxy = ResilientNavigationProxy(target: capBridge.webViewDelegationHandler)
        webView.navigationDelegate = proxy
        navigationProxy = proxy
    }

    @objc private func handleDidBecomeActive() {
        guard let webView = webView else { return }
        // Guard against the silent iOS blank-screen WebView termination while app was backgrounded
        if webView.url == nil, let capBridge = bridge as? CapacitorBridge {
            UserDefaults.standard.set(Date().timeIntervalSince1970 * 1000.0, forKey: "training.lastWebViewRecoveryAt")
            capBridge.webViewDelegationHandler.webViewWebContentProcessDidTerminate(webView)
            if webView.url == nil {
                webView.load(URLRequest(url: capBridge.config.appStartServerURL))
            }
        }
    }

    private func enableNativeBounce() {
        guard let scrollView = webView?.scrollView else { return }
        scrollView.bounces = false
        scrollView.alwaysBounceVertical = false
        scrollView.showsVerticalScrollIndicator = false
        scrollView.isScrollEnabled = false
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        BouncingBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
