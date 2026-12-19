import UIKit
import WebKit
import MediaPlayer
import AVFoundation

/// Lock screen, Control Center and headphone controls, handled by the app itself.
///
/// WebKit's own media controls go dead once the page has been paused in the background for a while
/// (the page gets suspended, and the site's audio booster needs a tap to wake up again). The app is
/// what iOS wakes for these commands, so it registers them natively and drives the site's own play
/// button through JavaScript, which WebKit treats like a tap.
final class NowPlaying {
    static let shared = NowPlaying()

    weak var webView: WKWebView?
    private var started = false
    private var playing = false
    private var info: [String: Any] = [:]
    private var artURL = ""
    private var artwork: MPMediaItemArtwork?
    private var artTask: URLSessionDataTask?

    func start(webView: WKWebView) {
        self.webView = webView
        guard !started else { return }
        started = true
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.isEnabled = true
        c.playCommand.addTarget { [weak self] _ in self?.send("play"); return .success }
        c.pauseCommand.isEnabled = true
        c.pauseCommand.addTarget { [weak self] _ in self?.send("pause"); return .success }
        c.togglePlayPauseCommand.isEnabled = true
        // Sent as an explicit play or pause (from the last state the page reported), so it can't
        // cancel itself out if WebKit also acts on the same button press.
        c.togglePlayPauseCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            self.send(self.playing ? "pause" : "play"); return .success
        }
        c.skipForwardCommand.isEnabled = true
        c.skipForwardCommand.preferredIntervals = [10]
        c.skipForwardCommand.addTarget { [weak self] e in
            self?.send("skip", (e as? MPSkipIntervalCommandEvent)?.interval ?? 10); return .success
        }
        c.skipBackwardCommand.isEnabled = true
        c.skipBackwardCommand.preferredIntervals = [10]
        c.skipBackwardCommand.addTarget { [weak self] e in
            self?.send("skip", -((e as? MPSkipIntervalCommandEvent)?.interval ?? 10)); return .success
        }
        c.changePlaybackPositionCommand.isEnabled = true
        c.changePlaybackPositionCommand.addTarget { [weak self] e in
            guard let e = e as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            self?.send("seek", e.positionTime); return .success
        }
        UIApplication.shared.beginReceivingRemoteControlEvents()
    }

    /// Runs a command in the page. If the page was reloaded (or isn't ready yet), it tries again for a few seconds.
    func send(_ command: String, _ value: Double = 0, attempt: Int = 0) {
        if command == "play" {
            let session = AVAudioSession.sharedInstance()
            try? session.setCategory(.playback, mode: .spokenAudio, options: [])
            try? session.setActive(true)
            playing = true
        } else if command == "pause" {
            playing = false
        }
        let arg = value.isFinite ? value : 0
        let js = "(window.__nd&&window.__nd.remote)?window.__nd.remote(\(jsonString(command)),\(arg)):false"
        webView?.evaluateJavaScript(js) { [weak self] result, _ in
            let ok = (result as? Bool) ?? false
            if !ok, attempt < 8, command == "play" || command == "pause" {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self?.send(command, value, attempt: attempt + 1) }
            }
        }
    }

    /// Siri asked for a book (or, with no href, whatever was last playing). The app may still be
    /// starting, so this keeps trying until the page has opened the book and started it.
    private var siriToken = 0
    func siriPlay(href: String, title: String) {
        siriToken += 1
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .spokenAudio, options: [])
        try? session.setActive(true)
        siriTry(href: href, title: title, token: siriToken, attempt: 0)
    }

    private func siriTry(href: String, title: String, token: Int, attempt: Int) {
        guard token == siriToken, attempt < 30 else { return }
        let again = { [weak self] in
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self?.siriTry(href: href, title: title, token: token, attempt: attempt + 1) }
        }
        guard let web = webView else { again(); return }
        let js = "(window.__nd&&window.__nd.siriPlay)?window.__nd.siriPlay(\(jsonString(href)),\(jsonString(title))):false"
        web.evaluateJavaScript(js) { result, _ in
            if (result as? Bool) == true { return }
            again()
        }
    }

    /// State reported by the page (see `nowPost` in nd.js).
    func update(_ body: [String: Any]) {
        DiscordStatus.shared.update(body)
        if (body["has"] as? Bool) == true, let href = body["href"] as? String, !href.isEmpty {
            RecentBooks.shared.saw(title: (body["book"] as? String) ?? "", href: href)
        }
        guard (body["has"] as? Bool) == true else {
            playing = false
            info = [:]
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            return
        }
        playing = (body["playing"] as? Bool) ?? false
        let rate = (body["rate"] as? Double) ?? 1
        var next: [String: Any] = [
            MPMediaItemPropertyTitle: (body["title"] as? String) ?? "",
            MPMediaItemPropertyAlbumTitle: (body["book"] as? String) ?? "",
            MPMediaItemPropertyArtist: (body["artist"] as? String) ?? "Nutty Audiobooks",
            MPNowPlayingInfoPropertyElapsedPlaybackTime: (body["t"] as? Double) ?? 0,
            MPNowPlayingInfoPropertyPlaybackRate: playing ? rate : 0,
            MPNowPlayingInfoPropertyDefaultPlaybackRate: rate,
            MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
        ]
        if let d = body["d"] as? Double, d > 0 { next[MPMediaItemPropertyPlaybackDuration] = d }
        if let art = artwork { next[MPMediaItemPropertyArtwork] = art }
        info = next
        MPNowPlayingInfoCenter.default().nowPlayingInfo = next
        loadArtwork((body["art"] as? String) ?? "")
    }

    private func loadArtwork(_ url: String) {
        guard url != artURL else { return }
        artURL = url
        artwork = nil
        artTask?.cancel()
        guard let u = URL(string: url), u.scheme == "https" else { return }
        artTask = URLSession.shared.dataTask(with: u) { [weak self] data, _, _ in
            guard let data = data, let image = UIImage(data: data) else { return }
            DispatchQueue.main.async {
                guard let self = self, self.artURL == url else { return }
                let art = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
                self.artwork = art
                if !self.info.isEmpty {
                    self.info[MPMediaItemPropertyArtwork] = art
                    MPNowPlayingInfoCenter.default().nowPlayingInfo = self.info
                }
            }
        }
        artTask?.resume()
    }

    private func jsonString(_ s: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: s, options: .fragmentsAllowed),
              let out = String(data: data, encoding: .utf8) else { return "\"\"" }
        return out
    }
}
