# Experimental Rivunex iOS host

Swift package targeting iOS 16+, using UIKit and JavaScriptCore, not WebView or React Native. The host implements the version 1 NativeHost contract with numeric handles and main-thread synchronous operations. It creates UIStackView, UILabel, UIButton and UITextField; applies a subset of layout, theme, accessibility and input properties; dispatches press/change events; and removes listeners and owned views on close. It must only evaluate trusted bundled application JavaScript. This is not a JavaScript sandbox. No networking, filesystem, device permissions or arbitrary native method dispatch are exposed.

Build the workspace and example bundle on Node 22.13+:

```sh
npm ci --ignore-scripts
npm run build
npm run build:ios-example
```

In an iOS UIKit app created in Xcode, add the local Swift package at native/ios, link RivunexIOS and add examples/native-ios/dist/app.js as a bundled resource. A view controller can retain the host and evaluate the bundle:

```swift
import UIKit
import RivunexIOS

final class DemoViewController: UIViewController {
    private var host: NativeHost?
    override func viewDidLoad() {
        super.viewDidLoad()
        let root = UIStackView()
        root.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(root)
        NSLayoutConstraint.activate([
            root.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 24),
            root.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 24),
            root.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -24)
        ])
        let runtime = NativeHost(root: root)
        host = runtime
        if let url = Bundle.main.url(forResource: "app", withExtension: "js"),
           let source = try? String(contentsOf: url, encoding: .utf8) {
            runtime.evaluate(source)
        }
    }
    // Call when this application root is permanently torn down.
    func tearDown() {
        host?.close()
        host = nil
    }
}
```

The host and JS context must be created, used and closed on the main thread. The caller owns the root and must explicitly close the host. The example is a bundle plus integration instructions, not a complete signed Xcode app. Swift XCTest fixtures are provided for an iOS simulator; open the Swift package in Xcode and select an iOS simulator, or use xcodebuild with an installed simulator destination and the RivunexIOS scheme. Linux CI cannot compile UIKit/JavaScriptCore. No simulator build or runtime test has been verified in this implementation. Width modes currently fill available width, wrapping is rejected, error hints are not visible validation labels, and accessibility requires device review. No navigation, app packaging, remote JS loading, native compiler target, asynchronous bridge, or full Web APIs.

## Simulator verification

The Native SDK integration workflow builds the current TypeScript counter and copies it into the Swift test resource directory before invoking xcodebuild on an installed iPhone simulator. The bundled-app test checks actual UIKit controls, reactive button updates and disposal, alongside the existing direct bridge fixtures. For local testing, run the build commands above, then `cp examples/native-ios/dist/app.js native/ios/Tests/RivunexIOSTests/Fixtures/app.js`, open the Swift package in Xcode and run the tests on an installed simulator. Missing generated bundle is a test failure, not a skip. The workflow is new; no successful simulator result is claimed until logs confirm it.
