import UIKit
import RivunexIOS

@main final class AppDelegate: UIResponder, UIApplicationDelegate {}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var pilot: PilotViewController? { window?.rootViewController as? PilotViewController }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        self.window = window
        window.rootViewController = PilotViewController()
        window.makeKeyAndVisible()
        pilot?.loadViewIfNeeded()
        if let url = connectionOptions.urlContexts.first?.url { pilot?.open(url) }
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        if let url = contexts.first?.url { pilot?.open(url) }
    }

    func sceneDidBecomeActive(_ scene: UIScene) { pilot?.host?.setActive(true) }
    func sceneDidEnterBackground(_ scene: UIScene) { pilot?.host?.setActive(false) }
    func sceneDidDisconnect(_ scene: UIScene) {
        pilot?.host?.close()
        window = nil
    }
}

private final class PilotViewController: UIViewController {
    private(set) var host: NativeHost?
    private let routes: Set<String> = [
        "rivunexpilot://recipe/tamil-lemon-rice",
        "rivunexpilot://recipe/black-bean-tacos",
        "rivunexpilot://recipe/mushroom-yaki-udon"
    ]

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let root = UIStackView()
        root.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(root)
        NSLayoutConstraint.activate([
            root.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            root.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            root.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
            root.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor)
        ])

        do {
            guard let script = Bundle.main.url(forResource: "heyoven", withExtension: "js"),
                  let image = UIImage(named: "recipe") ?? UIImage(systemName: "fork.knife.circle.fill")
            else { throw PilotFailure.resources }
            let source = try String(contentsOf: script, encoding: .utf8)
            let directory = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                         appropriateFor: nil, create: true)
            let store = try OfflineStore(url: directory.appendingPathComponent("pilot.sqlite"))
            let runtime = NativeHost(root: root, store: store, presenter: self, assets: ["recipe": image])
            runtime.evaluate(source)
            guard runtime.context.exception == nil, !root.arrangedSubviews.isEmpty else {
                runtime.close()
                throw PilotFailure.bundle
            }
            host = runtime
            let gesture = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(backGesture(_:)))
            gesture.edges = .left
            view.addGestureRecognizer(gesture)
        } catch {
            let message = UILabel()
            message.numberOfLines = 0
            message.textAlignment = .center
            message.text = "HeyOven could not open its offline library. Please reopen the app."
            root.addArrangedSubview(message)
        }
    }

    func open(_ url: URL) {
        guard url.scheme == "rivunexpilot", url.host == "recipe" else { return }
        host?.openURL(url, allowed: routes)
    }

    @objc private func backGesture(_ recognizer: UIScreenEdgePanGestureRecognizer) {
        if recognizer.state == .ended && recognizer.translation(in: view).x >= 48 { host?.back() }
    }

    override func accessibilityPerformEscape() -> Bool { host?.back() == true }
    private enum PilotFailure: Error { case resources, bundle }
}
