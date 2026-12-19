import UIKit
import AVFoundation

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        NDDiscord.installCrashLogging()
        AppSettings.registerDefaults()
        DiscordStatus.shared.boot()

        // Keep audiobooks playing in the background and on the lock screen.
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .spokenAudio, options: [])
        try? session.setActive(true)

        let window = UIWindow(frame: UIScreen.main.bounds)
        window.backgroundColor = .black
        window.overrideUserInterfaceStyle = .dark
        window.rootViewController = SplashViewController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }

    /// Discord sends the app a discord-<app id>:/authorize/callback link after you approve linking.
    /// UIKit aborts the app if the delegate has no handler for opened links, so there must be one here;
    /// Discord's SDK hooks this method to read the link itself.
    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        NDDiscord.log("opened link: \(url.scheme ?? "")")
        return url.scheme?.hasPrefix("discord-") == true
    }
}
