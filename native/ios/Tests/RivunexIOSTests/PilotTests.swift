import UIKit
import XCTest
@testable import RivunexIOS

final class PilotTests: XCTestCase {
    @MainActor private func find(_ id: String, in view: UIView) -> UIView? {
        if view.accessibilityIdentifier == id { return view }
        for child in view.subviews {
            if let found = find(id, in: child) { return found }
        }
        return nil
    }

    @MainActor private func launch(_ url: URL) throws -> NativeHost {
        let script = try XCTUnwrap(Bundle.module.url(forResource: "heyoven", withExtension: "js",
                                                     subdirectory: "Fixtures"), "Generate the HeyOven bundle")
        let symbol = try XCTUnwrap(UIImage(systemName: "fork.knife.circle.fill"))
        let host = NativeHost(root: UIStackView(), store: try OfflineStore(url: url), assets: ["recipe": symbol])
        host.evaluate(try String(contentsOf: script, encoding: .utf8))
        XCTAssertNil(host.context.exception, host.context.exception?.toString() ?? "")
        host.setActive(true)
        return host
    }

    @MainActor func testHeyOvenPersistsSaveAndRemovalAcrossFreshContexts() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        for expected in ["Save offline", "Remove saved", "Save offline"] {
            let host = try launch(url)
            defer { host.close() }
            let scroll = try XCTUnwrap(host.root.arrangedSubviews.first as? UIScrollView)
            let stack = try XCTUnwrap(scroll.subviews.compactMap { $0 as? UIStackView }.first)
            let image = try XCTUnwrap(stack.arrangedSubviews.compactMap { $0 as? UIImageView }.first)
            XCTAssertNotNil(image.image)
            let title = try XCTUnwrap(find("recipe-title", in: scroll) as? UILabel)
            XCTAssertFalse((title.text ?? "").isEmpty)
            let button = try XCTUnwrap(find("save", in: scroll) as? UIButton)
            XCTAssertEqual(button.configuration?.title, expected)
            button.sendActions(for: .touchUpInside)
            XCTAssertNil(host.context.exception)
            let changed = expected == "Save offline" ? "Remove saved" : "Save offline"
            XCTAssertEqual(button.configuration?.title, changed)
            host.close()
            XCTAssertTrue(host.root.arrangedSubviews.isEmpty)
            button.sendActions(for: .touchUpInside)
            XCTAssertEqual(button.configuration?.title, changed)
            XCTAssertNil(host.evaluate("1"))
        }
    }

    @MainActor func testHeyOvenCookingSearchAndLinks() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        let host = try launch(url)
        defer { host.close() }
        let root = host.root
        let firstTitle = try XCTUnwrap((find("recipe-title", in: root) as? UILabel)?.text)
        XCTAssertFalse(host.back())
        try XCTUnwrap(find("start", in: root) as? UIButton).sendActions(for: .touchUpInside)
        let position = try XCTUnwrap(find("position", in: root) as? UILabel)
        XCTAssertTrue(position.text?.hasPrefix("Step 1 ") == true)
        try XCTUnwrap(find("next", in: root) as? UIButton).sendActions(for: .touchUpInside)
        XCTAssertTrue(position.text?.hasPrefix("Step 2 ") == true)
        host.setActive(false)
        try XCTUnwrap(find("next", in: root) as? UIButton).sendActions(for: .touchUpInside)
        XCTAssertTrue(position.text?.hasPrefix("Step 2 ") == true)
        XCTAssertFalse(host.back())
        host.setActive(true)
        XCTAssertTrue(host.back())
        try XCTUnwrap(find("browse", in: root) as? UIButton).sendActions(for: .touchUpInside)
        let field = try XCTUnwrap(find("search", in: root) as? UITextField)
        field.text = "tacos"
        field.sendActions(for: .editingChanged)
        XCTAssertNil(find("open-tamil-lemon-rice", in: root))
        let tacos = try XCTUnwrap(find("open-black-bean-tacos", in: root) as? UIButton)
        tacos.sendActions(for: .touchUpInside)
        XCTAssertEqual((find("recipe-title", in: root) as? UILabel)?.text, tacos.configuration?.title)
        let link = try XCTUnwrap(URL(string: "rivunexpilot://recipe/tamil-lemon-rice"))
        let injected = try XCTUnwrap(URL(string: link.absoluteString + "?redirect=unknown"))
        XCTAssertFalse(host.openURL(injected, allowed: [link.absoluteString]))
        XCTAssertTrue(host.openURL(link, allowed: [link.absoluteString]))
        XCTAssertEqual((find("recipe-title", in: root) as? UILabel)?.text, firstTitle)
        XCTAssertNil(host.context.exception)
        host.close()
        XCTAssertFalse(host.openURL(link, allowed: [link.absoluteString]))
    }

    @MainActor func testBoundedSQLiteSnapshotsAndStaleWriters() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        let first = try OfflineStore(url: url)
        let second = try OfflineStore(url: url)
        let key = "rivunex.offline.example"
        let text = "தமிழ் 🌱 '); DROP TABLE snapshots; --"
        XCTAssertNil(try first.read(key))
        XCTAssertTrue(try first.compareAndSet(key, expected: nil, next: text))
        XCTAssertFalse(try second.compareAndSet(key, expected: nil, next: "stale"))
        XCTAssertEqual(try second.read(key), text)
        XCTAssertTrue(try second.compareAndSet(key, expected: text, next: "updated"))
        XCTAssertFalse(try first.compareAndSet(key, expected: text, next: nil))
        XCTAssertThrowsError(try first.read("bad/key"))
        let oversized = String(repeating: "🌱", count: 65_537)
        XCTAssertThrowsError(try first.compareAndSet(key, expected: "updated", next: oversized))
        XCTAssertEqual(try first.read(key), "updated")
        XCTAssertTrue(try first.compareAndSet(key, expected: "updated", next: nil))
        XCTAssertNil(try second.read(key))
    }

    @MainActor func testBridgeLifecycleAndRestrictedAccess() throws {
        let root = UIStackView()
        let host = NativeHost(root: root)
        defer { host.close() }
        XCTAssertFalse(host.back())
        host.evaluate("""
        globalThis.transitions = [];
        globalThis.rivunexLifecycle = state => transitions.push(state);
        globalThis.rivunexDispose = () => transitions.push("closed");
        const h = rivunexHost, scroll = h.create("scroll");
        h.insert(0, scroll);
        h.insert(scroll, h.create("view"));
        """)
        XCTAssertNil(host.context.exception)
        host.evaluate("h.insert(scroll, h.create('view'))")
        XCTAssertNotNil(host.context.exception)
        host.evaluate("h.set(h.create('image'),'asset','https://example.invalid/remote.png')")
        XCTAssertNotNil(host.context.exception)
        XCTAssertEqual(host.evaluate("Object.keys(rivunexDevice).sort().join(',')")?.toString(), "alert,haptic")
        XCTAssertEqual(host.evaluate("typeof globalThis.rivunexStore")?.toString(), "undefined")
        host.setActive(true)
        host.setActive(true)
        host.setActive(false)
        host.close()
        host.close()
        host.setActive(true)
        XCTAssertEqual(host.context.evaluateScript("transitions.join(',')")?.toString(), "active,background,closed")
        XCTAssertTrue(root.arrangedSubviews.isEmpty)
    }
}
