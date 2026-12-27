import UIKit
import WebKit
import SwiftUI

/// Nutty Audiobooks in WebKit, with the shared page features injected.
final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
    private static let site = URL(string: "https://nutty-audiobooks.app/home")!
    private static let insideHosts = ["nutty-audiobooks.app", "accounts.google.com", "appleid.apple.com", "discord.com",
                                      "checkout.stripe.com", "billing.stripe.com", "js.stripe.com", "hooks.stripe.com", "www.paypal.com"]
    private static let lastURLKey = "nd.lastURL"

    private var features: FeatureFiles
    private var webView: WKWebView!
    private var downloadDestinations: [ObjectIdentifier: URL] = [:]

    init(features: FeatureFiles) {
        self.features = features
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    // MARK: - Setup

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()              // keeps you signed in
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsAirPlayForMediaPlayback = true
        config.userContentController.add(WeakMessageHandler(self), name: "nd")
        installScripts(on: config.userContentController)

        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = .black
        webView.scrollView.backgroundColor = .black
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
            // Stop above the home indicator so the site's bottom tab bar and mini player sit in the
            // touchable area; the strip underneath is filled with the tab bar's own colour.
            webView.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
        ])

        var start = Self.site
        if let saved = UserDefaults.standard.string(forKey: Self.lastURLKey), let url = URL(string: saved), Self.isSite(url) {
            start = url
        }
        webView.load(URLRequest(url: start))
        NowPlaying.shared.start(webView: webView)
        DeviceLink.shared.toPage = { [weak self] event in
            guard let self = self, let url = self.webView.url, Self.isSite(url),
                  let data = try? JSONSerialization.data(withJSONObject: event), let json = String(data: data, encoding: .utf8) else { return }
            self.webView.evaluateJavaScript("window.__nd&&window.__nd.linkIn&&window.__nd.linkIn(\(json));0", completionHandler: nil)
        }
        DeviceLink.shared.start()

        NotificationCenter.default.addObserver(self, selector: #selector(willEnterForeground),
                                               name: UIApplication.willEnterForegroundNotification, object: nil)
    }

    private func jsString(_ s: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: s, options: .fragmentsAllowed),
              let out = String(data: data, encoding: .utf8) else { return "\"\"" }
        return out
    }

    private func currentCSS() -> String {
        var css = features.css
        if AppSettings.almondLogo { css += "\n" + AppSettings.almondLogoCSS }
        if AppSettings.spotifyStyle { css += "\n" + features.spotifyCSS }
        return css
    }

    private func installScripts(on controller: WKUserContentController) {
        controller.removeAllUserScripts()
        let boot = """
        (function(){
          window.__ndCss = \(jsString(currentCSS()));
          function put(){
            var e=document.getElementById('nd-user-css');
            if(!e){e=document.createElement('style');e.id='nd-user-css';(document.head||document.documentElement).appendChild(e);}
            if(e.textContent!==window.__ndCss)e.textContent=window.__ndCss;
          }
          window.__ndSetCss=function(c){window.__ndCss=c;put();};
          // remember the site's audio booster so the lock screen's play button can wake it (nd.js)
          try{var AC=window.AudioContext||window.webkitAudioContext,P=AC&&AC.prototype;
            if(P&&P.createMediaElementSource&&!P.__ndHook){var orig=P.createMediaElementSource;P.__ndHook=1;
              P.createMediaElementSource=function(){(window.__ndCtxs=window.__ndCtxs||[]).push(this);return orig.apply(this,arguments);};}}catch(e){}
          put();
          document.addEventListener('DOMContentLoaded',put);
          setInterval(function(){if(!document.getElementById('nd-user-css'))put();},1000);
          window.ndApp={
            menu:function(){window.webkit.messageHandlers.nd.postMessage({action:'settings'});},
            action:function(n){window.webkit.messageHandlers.nd.postMessage({action:String(n)});},
            bottom:function(c){window.webkit.messageHandlers.nd.postMessage({action:'bottom',color:String(c)});},
            now:function(s){var m={};for(var k in s)m[k]=s[k];m.action='now';window.webkit.messageHandlers.nd.postMessage(m);},
            link:function(op,data){window.webkit.messageHandlers.nd.postMessage({action:'link',op:String(op),data:data===undefined?null:data});}
          };
        })();
        """
        controller.addUserScript(WKUserScript(source: boot, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let tail = ";try{if(window.__nd){window.__nd.setWbw(\(AppSettings.wordByWord ? "true" : "false"));window.__nd.appVersion=\(jsString(AppSettings.appVersion));}}catch(e){}"
        controller.addUserScript(WKUserScript(source: features.js + tail, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    }

    private func applySettingsLive() {
        installScripts(on: webView.configuration.userContentController)
        webView.evaluateJavaScript("window.__ndSetCss&&window.__ndSetCss(\(jsString(currentCSS())));" +
                                   "window.__nd&&window.__nd.setWbw(\(AppSettings.wordByWord ? "true" : "false"));", completionHandler: nil)
    }

    // MARK: - Messages from the page (profile dropdown items)

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let action = body["action"] as? String else { return }
        switch action {
        case "bottom":
            if let c = body["color"] as? String, let color = Self.cssColor(c) {
                UIView.animate(withDuration: 0.2) { self.view.backgroundColor = color }
            }
        case "updates": checkForUpdates(manual: true)
        case "now": NowPlaying.shared.update(body)
        case "link":
            // only Nutty's own page may reach your other devices, not a sign-in or checkout page
            guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.`protocol` == "https",
                  let url = URL(string: "https://" + message.frameInfo.securityOrigin.host), Self.isSite(url) else { return }
            DeviceLink.shared.act((body["op"] as? String) ?? "", body["data"])
        default: showSettings()
        }
    }

    /// Parses "rgb(r, g, b)" / "rgba(r, g, b, a)" from getComputedStyle.
    static func cssColor(_ s: String) -> UIColor? {
        guard let open = s.firstIndex(of: "("), let close = s.lastIndex(of: ")") else { return nil }
        let parts = s[s.index(after: open)..<close].split(separator: ",").map { Double($0.trimmingCharacters(in: .whitespaces)) ?? 0 }
        guard parts.count >= 3 else { return nil }
        let a = parts.count >= 4 ? parts[3] : 1
        if a < 0.5 { return nil }
        return UIColor(red: parts[0] / 255, green: parts[1] / 255, blue: parts[2] / 255, alpha: 1)
    }

    private func showSettings() {
        if presentedViewController != nil { return }
        var host: UIHostingController<SettingsView>?
        let settings = SettingsView(
            featuresVersion: features.version,
            onChange: { [weak self] in self?.applySettingsLive() },
            onCheckUpdates: { [weak self] in
                host?.dismiss(animated: true) { self?.checkForUpdates(manual: true) }
            },
            onReadAlong: { [weak self] in
                host?.dismiss(animated: true) { self?.webView.evaluateJavaScript("window.__nd&&window.__nd.toggleRaFull()", completionHandler: nil) }
            },
            onDone: { host?.dismiss(animated: true) })
        let vc = UIHostingController(rootView: settings)
        host = vc
        vc.overrideUserInterfaceStyle = .dark
        present(vc, animated: true)
    }

    // MARK: - Updates

    @objc private func willEnterForeground() { checkForUpdates(manual: false) }

    private func checkForUpdates(manual: Bool) {
        Task { @MainActor in
            let result = await Updater.shared.check { _ in }
            switch result {
            case .updated(let v):
                features = Updater.shared.load()
                installScripts(on: webView.configuration.userContentController)
                webView.evaluateJavaScript("window.__ndSetCss&&window.__ndSetCss(\(jsString(currentCSS())));", completionHandler: nil)
                let alert = UIAlertController(title: "Update \(v) ready",
                                              message: "Reload now to use it, or it'll apply the next time a page loads.",
                                              preferredStyle: .alert)
                alert.addAction(UIAlertAction(title: "Later", style: .cancel))
                alert.addAction(UIAlertAction(title: "Reload", style: .default) { [weak self] _ in self?.webView.reload() })
                present(alert, animated: true)
            case .upToDate:
                if manual { info("You have the latest version", "Features \(features.version)") }
            case .failed:
                if manual { info("Couldn't check for updates", "Check your connection and try again.") }
            }
        }
    }

    private func info(_ title: String, _ message: String) {
        let alert = UIAlertController(title: title, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        present(alert, animated: true)
    }

    // MARK: - Navigation

    private static func isSite(_ url: URL) -> Bool {
        guard let host = url.host?.lowercased() else { return false }
        return host == "nutty-audiobooks.app" || host.hasSuffix(".nutty-audiobooks.app")
    }
    private static func isInside(_ url: URL) -> Bool {
        guard url.scheme == "https", let host = url.host?.lowercased() else { return false }
        return insideHosts.contains { host == $0 || host.hasSuffix("." + $0) }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.allow) }
        if ["about", "blob", "data"].contains(url.scheme ?? "") { return decisionHandler(.allow) }
        if let frame = navigationAction.targetFrame, !frame.isMainFrame { return decisionHandler(.allow) }
        if Self.isInside(url) { return decisionHandler(.allow) }
        if ["http", "https", "mailto", "tel"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(navigationResponse.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            if Self.isSite(url) { webView.load(URLRequest(url: url)) } else { UIApplication.shared.open(url) }
        }
        return nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if let url = webView.url, Self.isSite(url), !url.path.contains("login"), !url.path.contains("signup") {
            UserDefaults.standard.set(url.absoluteString, forKey: Self.lastURLKey)
        }
    }

    /// iOS can end the page's process while the phone is locked; load it again instead of showing a blank screen.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if let url = webView.url, Self.isSite(url) { webView.load(URLRequest(url: url)) } else { webView.load(URLRequest(url: Self.site)) }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let ns = error as NSError
        if ns.code == NSURLErrorCancelled || ns.code == 102 { return } // cancelled, or handed to a download
        let retry = jsString((ns.userInfo[NSURLErrorFailingURLStringErrorKey] as? String) ?? Self.site.absoluteString)
        let html = """
        <!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>html,body{height:100%;margin:0;background:#000;color:#fafafa;font:16px -apple-system,sans-serif}
        body{display:grid;place-items:center;text-align:center;padding:24px;box-sizing:border-box}
        h1{font-size:20px;margin:0 0 6px}p{color:#a1a1aa;margin:0 0 22px}
        button{font:600 16px -apple-system,sans-serif;background:#fff;color:#000;border:0;border-radius:22px;height:44px;padding:0 26px}</style></head>
        <body><div><h1>Can't reach Nutty Audiobooks</h1><p>Check your internet connection, then try again.</p>
        <button onclick='location.href=\(retry)'>Try again</button></div></body></html>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    // MARK: - Downloads (saved to the Files app, under On My iPhone > Nutty)

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                  completionHandler: @escaping (URL?) -> Void) {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let safe = suggestedFilename.replacingOccurrences(of: "/", with: "-")
        var dest = docs.appendingPathComponent(safe)
        var n = 1
        while FileManager.default.fileExists(atPath: dest.path) {
            dest = docs.appendingPathComponent("\(n)-\(safe)"); n += 1
        }
        downloadDestinations[ObjectIdentifier(download)] = dest
        completionHandler(dest)
    }
    func downloadDidFinish(_ download: WKDownload) {
        let name = downloadDestinations.removeValue(forKey: ObjectIdentifier(download))?.lastPathComponent ?? "File"
        info("Downloaded", "\(name) is in the Files app, under On My iPhone > Nutty.")
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloadDestinations.removeValue(forKey: ObjectIdentifier(download))
        info("Download failed", error.localizedDescription)
    }

    // MARK: - Page dialogs

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }
}

/// Avoids a retain cycle between the web view's content controller and the view controller.
private final class WeakMessageHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(c, didReceive: message)
    }
}
