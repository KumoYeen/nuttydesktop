import Foundation
import SwiftUI
import UIKit

/// Settings shared by the web features and the native screens.
enum AppSettings {
    static let almondKey = "nd.almondLogo"
    static let spotifyKey = "nd.spotifyStyle"
    static let wbwKey = "nd.wordByWord"

    static func registerDefaults() {
        UserDefaults.standard.register(defaults: [almondKey: true, spotifyKey: false, wbwKey: true])
    }
    static var almondLogo: Bool {
        get { UserDefaults.standard.bool(forKey: almondKey) }
        set { UserDefaults.standard.set(newValue, forKey: almondKey) }
    }
    static var spotifyStyle: Bool {
        get { UserDefaults.standard.bool(forKey: spotifyKey) }
        set { UserDefaults.standard.set(newValue, forKey: spotifyKey) }
    }
    static var wordByWord: Bool {
        get { UserDefaults.standard.bool(forKey: wbwKey) }
        set { UserDefaults.standard.set(newValue, forKey: wbwKey) }
    }
    static var appVersion: String {
        (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? "1.0"
    }

    /// Replaces Nutty's logo with the app's almond (same rule as the desktop app's "Almond logo" theme).
    static var almondLogoCSS: String {
        guard let url = Bundle.main.url(forResource: "almond-logo", withExtension: "png", subdirectory: "web"),
              let data = try? Data(contentsOf: url) else { return "" }
        let uri = "data:image/png;base64," + data.base64EncodedString()
        return """
        img[src$="/almond.png"], img[src*="/almond.png?"], .nk-sidebar__logo {
          content: url("\(uri)");
          object-fit: contain;
          border-radius: 22%;
        }
        """
    }
}

struct SettingsView: View {
    @State private var almond = AppSettings.almondLogo
    @State private var spotify = AppSettings.spotifyStyle
    @State private var wbw = AppSettings.wordByWord
    let featuresVersion: String
    let onChange: () -> Void
    let onCheckUpdates: () -> Void
    let onReadAlong: () -> Void
    let onDone: () -> Void

    var body: some View {
        NavigationView {
            Form {
                Section(header: Text("Themes")) {
                    Toggle("Almond logo", isOn: $almond)
                        .onChange(of: almond) { value in AppSettings.almondLogo = value; onChange() }
                    Toggle("Spotify-style layout", isOn: $spotify)
                        .onChange(of: spotify) { value in AppSettings.spotifyStyle = value; onChange() }
                }
                Section(header: Text("Read-along"),
                        footer: Text("Word-by-word timing is estimated inside each sentence from Nutty's sentence timings.")) {
                    Toggle("Word-by-word highlight", isOn: $wbw)
                        .onChange(of: wbw) { value in AppSettings.wordByWord = value; onChange() }
                    Button("Open full-window read-along") { onReadAlong() }
                }
                DiscordSection()
                Section(header: Text("Updates")) {
                    Button("Check for updates") { onCheckUpdates() }
                    HStack { Text("App"); Spacer(); Text(AppSettings.appVersion).foregroundColor(.secondary) }
                    HStack { Text("Features"); Spacer(); Text(featuresVersion).foregroundColor(.secondary) }
                }
                Section(footer: Text("Unofficial app for nutty-audiobooks.app. Your account, Premium, downloads and read-along come from the site itself.")) {
                    EmptyView()
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { onDone() }
                }
            }
        }
        .navigationViewStyle(.stack)
        .preferredColorScheme(.dark)
    }
}

/// Discord "Listening to" settings.
struct DiscordSection: View {
    @ObservedObject private var discord = DiscordStatus.shared

    var body: some View {
        Section(header: Text("Discord status"),
                footer: Text(discord.available
                             ? "Shows the book and chapter you're listening to on your Discord profile, like Spotify. Link once; it reconnects by itself."
                             : "This build of the app doesn't include Discord's SDK.")) {
            if discord.linked {
                Toggle("Show what I'm listening to", isOn: $discord.enabled)
                Button("Unlink Discord", role: .destructive) { discord.unlink() }
            } else {
                Button("Link Discord account") { discord.link() }.disabled(!discord.available)
            }
            HStack { Text("Status"); Spacer(); Text(discord.status).foregroundColor(.secondary).lineLimit(2).multilineTextAlignment(.trailing) }
            NavigationLink("Discord log") { DiscordLogView() }
            if discord.linked {
                HStack { Text("Last update"); Spacer(); Text(discord.lastUpdate).foregroundColor(.secondary).lineLimit(3).multilineTextAlignment(.trailing) }
            }
        }
    }
}

/// What Discord's SDK did, step by step, including the last crash. Copy it to send for help.
struct DiscordLogView: View {
    @State private var text = ""
    @State private var copied = false
    var body: some View {
        ScrollView {
            Text(text.isEmpty ? "Nothing logged yet." : text)
                .font(.system(.caption2, design: .monospaced))
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding()
        }
        .navigationTitle("Discord log")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button(copied ? "Copied" : "Copy") { UIPasteboard.general.string = text; copied = true }
            }
        }
        .onAppear {
            let all = (try? String(contentsOfFile: NDDiscord.logPath(), encoding: .utf8)) ?? ""
            text = String(all.suffix(60_000))
        }
    }
}
