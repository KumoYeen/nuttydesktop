import UIKit
import CryptoKit
import CommonCrypto

/// Links your own devices, so each one can show what's playing on the others and take over.
/// The page (nd.js) decides what to send and show; this carries it. Same format as core/link.js.
///
/// Devices share a 12-character code. The code makes an encryption key and a mailbox name on ntfy.sh, a
/// free message service; everything is encrypted before it leaves the phone. Nothing is sent until a
/// code is made or entered. iOS suspends the app when it's in the background and not playing, so the
/// connection is reopened (and anything missed is read) when the app comes back to the front.
/// Everything here runs on the main queue.
final class DeviceLink {
    static let shared = DeviceLink()

    /// Hands an event to the page.
    var toPage: (([String: Any]) -> Void)?

    private struct Keys { let key: SymmetricKey; let topic: String }

    private static let alphabet = Array("23456789ABCDEFGHJKMNPQRSTUVWXYZ")
    private static let codeLength = 12
    private let server = "ntfy.sh"
    private let codeKey = "nd.link.code", idKey = "nd.link.id"

    private let id: String
    private var code: String
    private var keys: Keys?
    private var state = "off"
    private var turn = 0
    private var socket: URLSessionWebSocketTask?
    private var watchdog: Timer?
    private var wait: TimeInterval = 1
    private var last: [String: [String: Any]] = [:]
    private var seen: [String] = []
    private var lastTime = 0
    private var skew: Double = 0
    private var name: String { UIDevice.current.name }

    private init() {
        let d = UserDefaults.standard
        if let saved = d.string(forKey: idKey) { id = saved } else {
            id = UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
            d.set(id, forKey: idKey)
        }
        code = DeviceLink.clean(d.string(forKey: codeKey) ?? "")
        NotificationCenter.default.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in
            guard let self = self, !self.code.isEmpty else { return }
            self.connect()
        }
    }

    func start() { if !code.isEmpty { connect() } }

    // MARK: - Requests from the page

    func act(_ op: String, _ data: Any?) {
        switch op {
        case "sync":
            toPage?(status())
            for event in last.values { toPage?(event) }
        case "start":
            if code.isEmpty {
                var rng = SystemRandomNumberGenerator()
                use(String((0..<DeviceLink.codeLength).map { _ in DeviceLink.alphabet.randomElement(using: &rng)! }))
            }
            toPage?(["type": "code", "code": code])
        case "code":
            toPage?(["type": "code", "code": code])
        case "join":
            let c = DeviceLink.clean((data as? String) ?? "")
            if c.isEmpty { toPage?(["type": "badcode"]) } else { use(c) }
        case "leave":
            guard !code.isEmpty else { return }
            send(["k": "bye"])
            disconnect()
            forget()
            code = ""
            UserDefaults.standard.removeObject(forKey: codeKey)
            state = "off"
            toPage?(status())
        case "send":
            if let message = data as? [String: Any] { send(message) }
        default: break
        }
    }

    private func use(_ c: String) {
        disconnect()
        forget()
        code = c
        UserDefaults.standard.set(c, forKey: codeKey)
        connect()
        toPage?(status())
    }

    private func forget() { keys = nil; last = [:]; seen = []; lastTime = 0 }

    private func status() -> [String: Any] {
        ["type": "status", "on": !code.isEmpty, "id": id, "name": name, "state": state]
    }

    private func setState(_ s: String) {
        guard state != s else { return }
        state = s
        toPage?(status())
    }

    // MARK: - Code and encryption

    private static func clean(_ s: String) -> String {
        let c = s.uppercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) }
        return c.count == codeLength && c.allSatisfy { alphabet.contains($0) } ? c : ""
    }

    private static func derive(_ code: String) -> Keys? {
        let salt = Array("nutty-link-v1".utf8)
        var out = [UInt8](repeating: 0, count: 48)
        let ok = CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2), code, code.utf8.count, salt, salt.count,
                                      CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), 300_000, &out, out.count)
        guard ok == Int32(kCCSuccess) else { return nil }
        return Keys(key: SymmetricKey(data: Data(out[0..<32])),
                    topic: "nl" + out[32..<48].map { String(format: "%02x", $0) }.joined())
    }

    private func currentKeys() -> Keys? {
        if keys == nil, !code.isEmpty { keys = DeviceLink.derive(code) }
        return keys
    }

    private func open(_ text: String, _ k: Keys) -> [String: Any]? {
        guard let raw = Data(base64Encoded: text), let box = try? AES.GCM.SealedBox(combined: raw),
              let plain = try? AES.GCM.open(box, using: k.key, authenticating: Data(k.topic.utf8)) else { return nil }
        return (try? JSONSerialization.jsonObject(with: plain)) as? [String: Any]
    }

    // MARK: - Sending

    private func send(_ message: [String: Any]) {
        guard let k = currentKeys() else { return }
        var m = message
        m["d"] = id
        m["n"] = name
        m["q"] = Int(Date().timeIntervalSince1970 * 1000)
        guard JSONSerialization.isValidJSONObject(m), let plain = try? JSONSerialization.data(withJSONObject: m),
              let sealed = try? AES.GCM.seal(plain, using: k.key, authenticating: Data(k.topic.utf8)).combined else { return }
        let body = sealed.base64EncodedString()
        guard body.utf8.count <= 4000, let url = URL(string: "https://\(server)/\(k.topic)") else { return }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        req.httpMethod = "POST"
        req.httpBody = Data(body.utf8)
        req.setValue("no", forHTTPHeaderField: "Firebase")
        // only "what's playing" is kept (for 12 hours, encrypted) so a device you open later can show it
        if (message["k"] as? String) != "state" { req.setValue("no", forHTTPHeaderField: "Cache") }
        // pausing in the background suspends the app right away: ask for the moment it takes to say so
        var task = UIBackgroundTaskIdentifier.invalid
        let done = { if task != .invalid { UIApplication.shared.endBackgroundTask(task); task = .invalid } }
        task = UIApplication.shared.beginBackgroundTask(withName: "nutty-link") { done() }
        post(req, retry: true, done: done)
    }

    private func post(_ req: URLRequest, retry: Bool, done: @escaping () -> Void) {
        URLSession.shared.dataTask(with: req) { [weak self] _, resp, _ in
            DispatchQueue.main.async {
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
                if code == 429 { self?.toPage?(["type": "limit"]) }
                if retry, code != 429, !(200..<300).contains(code) {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { self?.post(req, retry: false, done: done) ?? done() }
                } else { done() }
            }
        }.resume()
    }

    // MARK: - Receiving

    private func disconnect() {
        turn += 1
        watchdog?.invalidate(); watchdog = nil
        socket?.cancel(with: .goingAway, reason: nil); socket = nil
    }

    private func connect() {
        disconnect()
        guard let k = currentKeys() else { return }
        let mine = turn
        setState("connecting")
        let since = max(Int(Date().timeIntervalSince1970 + skew) - 30 * 60, lastTime)
        guard let url = URL(string: "wss://\(server)/\(k.topic)/ws?since=\(since)") else { return }
        let s = URLSession.shared.webSocketTask(with: url)
        socket = s
        pet(mine)
        s.resume()
        receive(s, k, mine)
    }

    /// ntfy says something every 45 seconds; silence means the connection is dead.
    private func pet(_ mine: Int) {
        watchdog?.invalidate()
        watchdog = Timer.scheduledTimer(withTimeInterval: 100, repeats: false) { [weak self] _ in self?.lost(mine) }
    }

    private func lost(_ mine: Int) {
        guard mine == turn else { return }
        disconnect()
        setState("offline")
        let next = turn
        DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in
            guard let self = self, next == self.turn, !self.code.isEmpty else { return }
            self.connect()
        }
        wait = min(wait * 2, 60)
    }

    private func receive(_ s: URLSessionWebSocketTask, _ k: Keys, _ mine: Int) {
        s.receive { [weak self] result in
            DispatchQueue.main.async {
                guard let self = self, mine == self.turn else { return }
                switch result {
                case .failure: self.lost(mine)
                case .success(let message):
                    self.wait = 1
                    self.pet(mine)
                    if case .string(let text) = message { self.handle(text, k) }
                    if mine == self.turn { self.receive(s, k, mine) }
                }
            }
        }
    }

    private func handle(_ text: String, _ k: Keys) {
        guard let m = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any],
              let event = m["event"] as? String, let time = m["time"] as? Int else { return }
        let now = Date().timeIntervalSince1970
        if event == "open" { skew = Double(time) - now; setState("online"); return }
        guard event == "message", let mid = m["id"] as? String, !seen.contains(mid) else { return }
        seen.append(mid)
        if seen.count > 300 { seen.removeFirst(100) }
        lastTime = max(lastTime, time)
        guard let body = m["message"] as? String, let data = open(body, k), let from = data["d"] as? String, from != id else { return }
        // when it was sent, on this phone's clock (ntfy only says to the second, so treat fresh ones as "now")
        let sent = Double(time) - skew
        let at = now - sent < 2.5 ? now : sent
        let out: [String: Any] = ["type": "msg", "at": at * 1000, "data": data]
        let kind = data["k"] as? String
        if kind == "state" { last[from] = out } else if kind == "bye" { last[from] = nil }
        toPage?(out)
    }
}
