import Foundation
import Security
import Combine

/// "Listening to …" on your Discord profile, through Discord's Social SDK.
/// Tokens stay in the iOS Keychain; the presence follows what NowPlaying reports.
final class DiscordStatus: ObservableObject {
    static let shared = DiscordStatus()

    @Published private(set) var status = "Not linked"
    @Published private(set) var linked = false
    @Published private(set) var lastUpdate = "None yet"
    @Published var enabled: Bool {
        didSet {
            UserDefaults.standard.set(enabled, forKey: Self.enabledKey)
            if quiet { return }
            enabled ? start() : stop()
        }
    }

    static let enabledKey = "nd.discord.enabled"
    private let sdk = NDDiscord.shared()
    private var timer: Timer?
    private var lastKey = ""
    private var lastSent = Date.distantPast
    private var pending: DispatchWorkItem?
    private var lastBody: [String: Any] = [:]
    private var quiet = false

    var available: Bool { NDDiscord.available() }
    var appId: String { (Bundle.main.object(forInfoDictionaryKey: "NDDiscordAppID") as? String) ?? "" }

    private init() {
        enabled = UserDefaults.standard.bool(forKey: Self.enabledKey)
        linked = Keychain.get("refresh") != nil
        status = linked ? "Linked" : "Not linked"
        sdk.onStatus = { [weak self] s in self?.handle(s) }
        sdk.onTokens = { access, refresh, expiresIn in
            Keychain.set("access", access)
            Keychain.set("refresh", refresh)
            UserDefaults.standard.set(Date().addingTimeInterval(TimeInterval(expiresIn)).timeIntervalSince1970, forKey: "nd.discord.expires")
        }
        sdk.onTokenExpiring = { [weak self] in self?.refresh() }
    }

    /// Called once at launch.
    func boot() { if enabled && linked { start() } }

    private func ensureTimer() {
        guard timer == nil else { return }
        let t = Timer(timeInterval: 0.1, repeats: true) { [weak self] _ in self?.sdk.tick() }
        RunLoop.main.add(t, forMode: .common)
        timer = t
    }

    private func start() {
        guard available, !appId.isEmpty else { status = available ? "No Discord app ID in this build" : "Not included in this build"; return }
        ensureTimer()
        sdk.start(withAppId: appId)
        guard linked else { return }
        let expires = UserDefaults.standard.double(forKey: "nd.discord.expires")
        if let access = Keychain.get("access"), expires > Date().timeIntervalSince1970 + 3600 {
            sdk.connect(withAccessToken: access)
        } else {
            refresh()
        }
    }

    private func stop() {
        sdk.clearActivity()
        sdk.disconnect()
        lastKey = ""
        status = linked ? "Linked (off)" : "Not linked"
    }

    private func refresh() {
        guard let r = Keychain.get("refresh") else { return }
        sdk.refresh(withToken: r)
    }

    func link() {
        guard available, !appId.isEmpty else { status = "Not included in this build"; return }
        ensureTimer()
        sdk.start(withAppId: appId)
        sdk.authorize()
    }

    func unlink() {
        sdk.clearActivity()
        sdk.disconnect()
        Keychain.delete("access"); Keychain.delete("refresh")
        linked = false
        status = "Not linked"
    }

    private func handle(_ s: String) {
        switch s {
        case "ready":
            linked = Keychain.get("refresh") != nil || linked
            if !enabled { quiet = true; enabled = true; quiet = false }
            status = "Connected"
            lastKey = ""
            update(lastBody)
        case "presence ok":
            lastUpdate = "Shown on Discord at " + DateFormatter.localizedString(from: Date(), dateStyle: .none, timeStyle: .short)
            return
        case _ where s.hasPrefix("presence error: "):
            lastUpdate = "Discord refused: " + s.dropFirst(16)
            return
        case "connecting": status = "Connecting…"
        case "disconnected": status = linked ? (enabled ? "Disconnected" : "Linked (off)") : "Not linked"
        default:
            status = s.hasPrefix("error: ") ? "Error: " + s.dropFirst(7) : s
        }
        if Keychain.get("refresh") != nil { linked = true }
    }

    /// Now-playing state from the page (same body NowPlaying gets).
    func update(_ body: [String: Any]) {
        lastBody = body
        guard enabled, linked, status == "Connected" else { return }
        if (body["has"] as? Bool) != true { lastUpdate = "Nothing playing" }
        else if (body["playing"] as? Bool) != true { lastUpdate = "Paused (status hidden)" }
        let has = (body["has"] as? Bool) == true
        let playing = has && ((body["playing"] as? Bool) ?? false)
        guard playing else {
            if lastKey != "off" { lastKey = "off"; sdk.clearActivity() }
            return
        }
        let book = (body["book"] as? String) ?? ""
        let title = (body["title"] as? String) ?? ""
        let t = (body["t"] as? Double) ?? 0
        let rate = max(0.1, (body["rate"] as? Double) ?? 1)
        let cs = (body["cs"] as? Double) ?? 0
        let ce = (body["ce"] as? Double) ?? ((body["d"] as? Double) ?? 0)
        let now = Date().timeIntervalSince1970
        let start = Int64(now - (t - cs) / rate)
        let end = ce > t ? Int64(now + (ce - t) / rate) : 0
        // Resend only when something visible changes or the progress bar drifts (Discord limits updates).
        let key = "\(book)|\(title)|\(rate)|\(start / 5)"
        if key == lastKey { return }
        lastKey = key
        pending?.cancel()
        let work = DispatchWorkItem { [weak self] in
            guard let self = self else { return }
            self.lastSent = Date()
            self.sdk.setActivityDetails(book.isEmpty ? title : book,
                                        state: book.isEmpty || title == book ? nil : title,
                                        largeImage: (body["art"] as? String).flatMap { $0.isEmpty ? nil : $0 },
                                        largeText: book.isEmpty ? nil : book,
                                        start: start, end: end)
        }
        pending = work
        let wait = max(0, 4 - Date().timeIntervalSince(lastSent))
        DispatchQueue.main.asyncAfter(deadline: .now() + wait, execute: work)
    }
}

/// Minimal Keychain storage for the Discord tokens.
enum Keychain {
    private static let service = "app.nuttyaudiobooks.discord"
    static func set(_ key: String, _ value: String) {
        delete(key)
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                kSecAttrAccount as String: key, kSecValueData as String: Data(value.utf8),
                                kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock]
        SecItemAdd(q as CFDictionary, nil)
    }
    static func get(_ key: String) -> String? {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                kSecAttrAccount as String: key, kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }
    static func delete(_ key: String) {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: key]
        SecItemDelete(q as CFDictionary)
    }
}
