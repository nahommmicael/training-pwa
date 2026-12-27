import Capacitor
import HealthKit

@objc(HealthWeightPlugin)
final class HealthWeightPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "HealthWeightPlugin"
    let jsName = "HealthWeight"
    let pluginMethods: [CAPPluginMethod] = ["available", "authorize", "read", "write"].map {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }
    private lazy var store = HKHealthStore()
    private let mass = HKQuantityType(.bodyMass)
    private let kg = HKUnit.gramUnit(with: .kilo)

    // Preflight without a permission prompt. Builds without the HealthKit entitlement
    // must keep manual check-ins available even if Health exists on the phone.
    @objc func available(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["available": false])
            return
        }
        store.getRequestStatusForAuthorization(toShare: [mass], read: [mass]) { status, error in
            call.resolve(["available": error == nil && status != .unknown])
        }
    }

    @objc func authorize(_ call: CAPPluginCall) {
        store.requestAuthorization(toShare: [mass], read: [mass]) { success, _ in
            if success { call.resolve() } else { call.reject("Health unavailable") }
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        let untilNow = HKQuery.predicateForSamples(withStart: nil, end: Date(), options: .strictEndDate)
        let query = HKSampleQuery(sampleType: mass, predicate: untilNow, limit: HKObjectQueryNoLimit,
                                  sortDescriptors: nil) { [kg] _, samples, error in
            guard error == nil else { call.reject("Weight unavailable"); return }
            // Never import our own writes, even after a profile change or manual deletion.
            var daily: [Date: HKQuantitySample] = [:]
            let calendar = Calendar.current
            for case let sample as HKQuantitySample in samples ?? [] {
                guard sample.sourceRevision.source.bundleIdentifier != Bundle.main.bundleIdentifier else { continue }
                let day = calendar.startOfDay(for: sample.startDate)
                if let old = daily[day], old.startDate >= sample.startDate { continue }
                daily[day] = sample
            }
            let rows: [[String: Any]] = daily.values.map {
                ["source": "apple_health", "timestamp": $0.startDate.timeIntervalSince1970 * 1000,
                 "weightKg": $0.quantity.doubleValue(for: kg)]
            }
            call.resolve(["samples": rows])
        }
        store.execute(query)
    }

    @objc func write(_ call: CAPPluginCall) {
        guard store.authorizationStatus(for: mass) == .sharingAuthorized,
              let key = call.getString("key"), let timestamp = call.getDouble("timestamp"),
              timestamp.isFinite, timestamp > 0, timestamp < 1e15,
              let value = call.getDouble("weightKg"), value.isFinite, value > 0 else {
            call.resolve()
            return
        }
        let date = Date(timeIntervalSince1970: timestamp / 1000)
        let sample = HKQuantitySample(type: mass, quantity: HKQuantity(unit: kg, doubleValue: value),
                                      start: date, end: date, metadata: [
                                        HKMetadataKeyWasUserEntered: true,
                                        HKMetadataKeySyncIdentifier: key,
                                        HKMetadataKeySyncVersion: Int(timestamp)
                                      ])
        store.save(sample) { success, _ in
            if success { call.resolve() } else { call.reject("Weight not saved to Health") }
        }
    }
}
