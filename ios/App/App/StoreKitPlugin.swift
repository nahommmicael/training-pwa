import Capacitor
import StoreKit
import UIKit

/// OMUS subscriptions are verified locally by StoreKit. No receipt or transaction ID leaves the device.
@objc(StoreKitPlugin)
final class StoreKitPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "StoreKitPlugin"
    let jsName = "OMUSStoreKit"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restorePurchases", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getEntitlementStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openManageSubscriptions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openLegalURL", returnType: CAPPluginReturnPromise)
    ]

    private static let productIDs: Set<String> = [
        "com.nahommmicael.training.pro.monthly",
        "com.nahommmicael.training.pro.yearly"
    ]
    private var updates: Task<Void, Never>?
    private var productsByID: [String: Product] = [:]
    private var purchaseInProgress = false
    private var entitlementRevision = 0

    override public func load() {
        super.load()
        updates = Task { @MainActor [weak self] in
            for await result in Transaction.updates {
                guard !Task.isCancelled, let self else { return }
                switch result {
                case .verified(let transaction) where Self.productIDs.contains(transaction.productID):
                    await transaction.finish()
                    _ = await self.refreshAndPublish()
                case .unverified(let transaction, _) where Self.productIDs.contains(transaction.productID):
                    // Never finish or grant an unverified transaction.
                    _ = await self.refreshAndPublish()
                default:
                    break
                }
            }
        }
    }

    deinit { updates?.cancel() }

    private func milliseconds(_ date: Date) -> Double { date.timeIntervalSince1970 * 1000 }

    private func period(_ period: Product.SubscriptionPeriod) -> JSObject {
        let unit: String
        switch period.unit {
        case .day: unit = "day"
        case .week: unit = "week"
        case .month: unit = "month"
        case .year: unit = "year"
        @unknown default: unit = "unknown"
        }
        return ["unit": unit, "value": period.value]
    }

    @MainActor private func productData(_ product: Product) async -> JSObject? {
        guard product.type == .autoRenewable, let subscription = product.subscription else { return nil }
        var result: JSObject = [
            "id": product.id,
            "displayName": product.displayName,
            "displayPrice": product.displayPrice,
            "price": NSDecimalNumber(decimal: product.price).stringValue,
            "currencyCode": product.priceFormatStyle.currencyCode,
            "period": period(subscription.subscriptionPeriod)
        ]
        if let offer = subscription.introductoryOffer, await subscription.isEligibleForIntroOffer {
            let mode: String
            switch offer.paymentMode {
            case .freeTrial: mode = "freeTrial"
            case .payAsYouGo: mode = "payAsYouGo"
            case .payUpFront: mode = "payUpFront"
            default: return result
            }
            let intro: JSObject = ["mode": mode, "displayPrice": offer.displayPrice,
                                    "period": period(offer.period), "periodCount": offer.periodCount]
            result["introOffer"] = intro
        }
        return result
    }

    @objc func getProducts(_ call: CAPPluginCall) {
        Task { @MainActor in
            do {
                let fetched = try await Product.products(for: Self.productIDs)
                productsByID = Dictionary(uniqueKeysWithValues: fetched.map { ($0.id, $0) })
                var items: [JSObject] = []
                for product in fetched where Self.productIDs.contains(product.id) {
                    if let data = await productData(product) { items.append(data) }
                }
                call.resolve(["products": items])
            } catch { call.reject("StoreKit products could not be loaded.", "storeUnavailable") }
        }
    }

    private struct Access {
        let transaction: Transaction
        let until: Date?
        let gracePeriod: Bool
    }

    @MainActor private func graceEnd(for transaction: Transaction) async -> Date? {
        guard let group = transaction.subscriptionGroupID,
              let statuses = try? await Product.SubscriptionInfo.status(for: group) else { return nil }
        for status in statuses where status.state == .inGracePeriod {
            guard case .verified(let current) = status.transaction, current.id == transaction.id,
                  case .verified(let renewal) = status.renewalInfo else { continue }
            return renewal.gracePeriodExpirationDate
        }
        return nil
    }

    /** currentEntitlements is authoritative, also offline and for Family Sharing. A latest receipt only diagnoses expiry/revocation. */
    @MainActor private func entitlement() async -> JSObject {
        let now = Date()
        var accesses: [Access] = []
        var unverified = false
        for await result in Transaction.currentEntitlements {
            switch result {
            case .verified(let transaction):
                guard Self.productIDs.contains(transaction.productID),
                      transaction.revocationDate == nil, !transaction.isUpgraded else { continue }
                if let expiry = transaction.expirationDate, expiry > now {
                    accesses.append(Access(transaction: transaction, until: expiry, gracePeriod: false))
                } else {
                    // StoreKit still includes verified billing-grace entitlements. Grant live access;
                    // only persist offline access when the verified grace deadline is known.
                    let grace = await graceEnd(for: transaction)
                    if let grace, grace <= now { continue }
                    accesses.append(Access(transaction: transaction, until: grace, gracePeriod: true))
                }
            case .unverified(let transaction, _):
                if Self.productIDs.contains(transaction.productID) { unverified = true }
            }
        }
        let checkedAt = milliseconds(Date())
        if let best = accesses.max(by: { ($0.until ?? .distantPast) < ($1.until ?? .distantPast) }) {
            var status: JSObject = ["status": "pro", "checkedAt": checkedAt,
                                     "productId": best.transaction.productID, "gracePeriod": best.gracePeriod]
            if let date = best.transaction.expirationDate { status["expiresAt"] = milliseconds(date) }
            if let date = best.until { status["accessUntil"] = milliseconds(date) }
            return status
        }
        var latest: Transaction?
        for id in Self.productIDs.sorted() {
            guard let result = await Transaction.latest(for: id) else { continue }
            switch result {
            case .verified(let transaction):
                if latest == nil || transaction.purchaseDate > latest!.purchaseDate { latest = transaction }
            case .unverified: unverified = true
            }
        }
        var status: JSObject = ["status": unverified ? "unverified" : "free", "checkedAt": milliseconds(Date())]
        if !unverified, let latest {
            status["productId"] = latest.productID
            if latest.revocationDate != nil { status["status"] = "revoked" }
            else if let end = latest.expirationDate, end <= Date() { status["status"] = "expired" }
            if let end = latest.expirationDate { status["expiresAt"] = milliseconds(end) }
        }
        return status
    }

    /** Coalesce concurrent entitlement reads: an older result cannot override a later StoreKit update. */
    @MainActor private func refreshAndPublish() async -> JSObject {
        entitlementRevision += 1
        let revision = entitlementRevision
        var result = await entitlement()
        result["revision"] = revision
        if entitlementRevision == revision { notifyListeners("entitlementsChanged", data: result) }
        return result
    }

    @objc func getEntitlementStatus(_ call: CAPPluginCall) {
        Task { @MainActor in call.resolve(await refreshAndPublish()) }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let id = call.getString("productId"), Self.productIDs.contains(id) else {
            call.reject("Unknown OMUS subscription.", "invalidProduct"); return
        }
        Task { @MainActor in
            guard !purchaseInProgress else { call.reject("Another purchase is in progress.", "busy"); return }
            purchaseInProgress = true
            defer { purchaseInProgress = false }
            do {
                var product = productsByID[id]
                if product == nil { product = try await Product.products(for: [id]).first }
                guard let product, product.type == .autoRenewable else {
                    call.reject("Subscription is unavailable.", "storeUnavailable"); return
                }
                switch try await product.purchase() {
                case .userCancelled: call.resolve(["status": "userCancelled"])
                case .pending: call.resolve(["status": "pending"])
                case .success(let result):
                    guard case .verified(let transaction) = result, Self.productIDs.contains(transaction.productID) else {
                        call.reject("The purchase could not be verified.", "unverified"); return
                    }
                    await transaction.finish()
                    let status = await refreshAndPublish()
                    call.resolve(["status": "success", "entitlement": status])
                @unknown default: call.reject("Unknown StoreKit purchase result.", "storeUnavailable")
                }
            } catch StoreKitError.userCancelled { call.resolve(["status": "userCancelled"]) }
            catch { call.reject("The purchase could not be completed.", "purchaseFailed") }
        }
    }

    @objc func restorePurchases(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard !purchaseInProgress else { call.reject("Another store action is in progress.", "busy"); return }
            purchaseInProgress = true
            defer { purchaseInProgress = false }
            do {
                try await AppStore.sync()
                let result = await refreshAndPublish()
                call.resolve(["status": "success", "entitlement": result])
            } catch StoreKitError.userCancelled { call.resolve(["status": "userCancelled"]) }
            catch { call.reject("Purchases could not be restored.", "restoreFailed") }
        }
    }

    @objc func openManageSubscriptions(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive }) else {
                call.reject("No active window is available.", "storeUnavailable"); return
            }
            do {
                try await AppStore.showManageSubscriptions(in: scene)
                _ = await refreshAndPublish()
                call.resolve()
            } catch StoreKitError.userCancelled { call.resolve() }
            catch { call.reject("Subscription management could not be opened.", "storeUnavailable") }
        }
    }

    @objc func openLegalURL(_ call: CAPPluginCall) {
        guard let text = call.getString("url"), let url = URL(string: text), url.scheme == "https", url.host != nil else {
            call.reject("A secure URL is required.", "invalidURL"); return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url) { opened in
                if opened { call.resolve() } else { call.reject("The legal page could not be opened.", "invalidURL") }
            }
        }
    }
}
