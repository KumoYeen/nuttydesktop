import UIKit

/// The almond window that checks for updates on every launch, like Discord's.
final class SplashViewController: UIViewController {
    private let logo = UIImageView(image: UIImage(named: "Almond"))
    private let titleLabel = UILabel()
    private let statusLabel = UILabel()

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        logo.contentMode = .scaleAspectFit
        titleLabel.text = "Nutty Audiobooks"
        titleLabel.font = .systemFont(ofSize: 18, weight: .semibold)
        titleLabel.textColor = .white
        statusLabel.text = "Checking for updates…"
        statusLabel.font = .systemFont(ofSize: 14)
        statusLabel.textColor = UIColor(white: 0.65, alpha: 1)

        let stack = UIStackView(arrangedSubviews: [logo, titleLabel, statusLabel])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 10
        stack.setCustomSpacing(22, after: logo)
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            logo.widthAnchor.constraint(equalToConstant: 96),
            logo.heightAnchor.constraint(equalToConstant: 96),
            stack.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
        ])

        if !UIAccessibility.isReduceMotionEnabled {
            let pulse = CABasicAnimation(keyPath: "transform.scale")
            pulse.fromValue = 1.0
            pulse.toValue = 0.92
            pulse.duration = 0.7
            pulse.autoreverses = true
            pulse.repeatCount = .infinity
            logo.layer.add(pulse, forKey: "pulse")
        }
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        let started = Date()
        Task { @MainActor in
            let result = await Updater.shared.check { [weak self] text in self?.statusLabel.text = text }
            switch result {
            case .updated(let v): statusLabel.text = "Updated to \(v)"
            case .upToDate: statusLabel.text = "Starting…"
            case .failed: statusLabel.text = "Couldn't reach the update server"
            }
            let wait = max(0, 1.1 - Date().timeIntervalSince(started))
            try? await Task.sleep(nanoseconds: UInt64(wait * 1_000_000_000))
            showApp()
        }
    }

    private func showApp() {
        guard let window = view.window else { return }
        let web = WebViewController(features: Updater.shared.load())
        UIView.transition(with: window, duration: 0.3, options: .transitionCrossDissolve, animations: {
            window.rootViewController = web
        })
    }
}
