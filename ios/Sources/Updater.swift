import Foundation
import CryptoKit

/// The page features (shared with the desktop app) that get injected into Nutty's site.
struct FeatureFiles {
    let js: String
    let css: String
    let spotifyCSS: String
    let version: String
}

enum UpdateResult {
    case upToDate
    case updated(String)
    case failed
}

/// Discord-style updater: checks the same GitHub feed as the desktop app and downloads newer
/// page features into Application Support. Each file is checked against its SHA-256 before use.
final class Updater {
    static let shared = Updater()

    private let manifestURL = URL(string: "https://raw.githubusercontent.com/KumoYeen/nuttydesktop/main/updates/ios.json")!
    private let baseURL = URL(string: "https://raw.githubusercontent.com/KumoYeen/nuttydesktop/main/updates/")!
    private let fm = FileManager.default
    private let versionKey = "nd.features.version"

    private var storeDir: URL {
        let dir = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("web", isDirectory: true)
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    var bundledVersion: String {
        (Bundle.main.object(forInfoDictionaryKey: "NDFeaturesVersion") as? String) ?? "0.0.0"
    }
    private var installedVersion: String? { UserDefaults.standard.string(forKey: versionKey) }
    var currentVersion: String {
        if let v = installedVersion, Updater.compare(v, bundledVersion) > 0 { return v }
        return bundledVersion
    }

    static func compare(_ a: String, _ b: String) -> Int {
        let x = a.split(separator: ".").map { Int($0) ?? 0 }
        let y = b.split(separator: ".").map { Int($0) ?? 0 }
        for i in 0..<3 {
            let p = i < x.count ? x[i] : 0
            let q = i < y.count ? y[i] : 0
            if p != q { return p < q ? -1 : 1 }
        }
        return 0
    }

    /// Newest installed features, falling back to the copy inside the app.
    func load() -> FeatureFiles {
        if let v = installedVersion, Updater.compare(v, bundledVersion) > 0 {
            let dir = storeDir.appendingPathComponent(v, isDirectory: true)
            if let js = try? String(contentsOf: dir.appendingPathComponent("nd.js"), encoding: .utf8),
               let css = try? String(contentsOf: dir.appendingPathComponent("nd.css"), encoding: .utf8) {
                let sp = (try? String(contentsOf: dir.appendingPathComponent("spotify-style.css"), encoding: .utf8)) ?? ""
                return FeatureFiles(js: js, css: css, spotifyCSS: sp, version: v)
            }
        }
        func bundled(_ name: String, _ ext: String) -> String {
            guard let url = Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "web") else { return "" }
            return (try? String(contentsOf: url, encoding: .utf8)) ?? ""
        }
        return FeatureFiles(js: bundled("nd", "js"), css: bundled("nd", "css"),
                            spotifyCSS: bundled("spotify-style", "css"), version: bundledVersion)
    }

    func check(progress: @escaping (String) -> Void) async -> UpdateResult {
        do {
            var comps = URLComponents(url: manifestURL, resolvingAgainstBaseURL: false)!
            comps.queryItems = [URLQueryItem(name: "t", value: String(Int(Date().timeIntervalSince1970)))]
            let req = URLRequest(url: comps.url!, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 6)
            let (data, resp) = try await URLSession.shared.data(for: req)
            guard (resp as? HTTPURLResponse)?.statusCode == 200,
                  let manifest = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let version = manifest["version"] as? String,
                  version.range(of: #"^\d{1,4}\.\d{1,4}\.\d{1,4}$"#, options: .regularExpression) != nil,
                  let files = manifest["files"] as? [[String: Any]] else { return .failed }

            if Updater.compare(version, currentVersion) <= 0 { return .upToDate }
            await MainActor.run { progress("Downloading update \(version)…") }

            let tmp = storeDir.appendingPathComponent(version + ".tmp", isDirectory: true)
            try? fm.removeItem(at: tmp)
            try fm.createDirectory(at: tmp, withIntermediateDirectories: true)
            for file in files {
                guard let name = file["name"] as? String,
                      let rel = file["path"] as? String,
                      let sha = file["sha256"] as? String,
                      name.range(of: #"^[A-Za-z0-9._-]+$"#, options: .regularExpression) != nil,
                      rel.hasPrefix("ios/"), !rel.contains("..") else { return .failed }
                let url = baseURL.appendingPathComponent(rel)
                let (body, fileResp) = try await URLSession.shared.data(
                    for: URLRequest(url: url, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 30))
                guard (fileResp as? HTTPURLResponse)?.statusCode == 200 else { return .failed }
                let hex = SHA256.hash(data: body).map { String(format: "%02x", $0) }.joined()
                guard hex == sha.lowercased() else { return .failed }
                try body.write(to: tmp.appendingPathComponent(name), options: .atomic)
            }
            let final = storeDir.appendingPathComponent(version, isDirectory: true)
            try? fm.removeItem(at: final)
            try fm.moveItem(at: tmp, to: final)
            UserDefaults.standard.set(version, forKey: versionKey)
            cleanup(keep: version)
            return .updated(version)
        } catch {
            return .failed
        }
    }

    private func cleanup(keep: String) {
        guard let names = try? fm.contentsOfDirectory(atPath: storeDir.path) else { return }
        for name in names where name != keep {
            try? fm.removeItem(at: storeDir.appendingPathComponent(name))
        }
    }
}
