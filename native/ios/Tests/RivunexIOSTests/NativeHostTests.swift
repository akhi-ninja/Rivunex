import XCTest
import UIKit
@testable import RivunexIOS

final class NativeHostTests: XCTestCase {
    @MainActor func testNativeControlsAndCleanup() {
        let root = UIStackView()
        let host = NativeHost(root: root)
        host.evaluate("""
        const h = rivunexHost;
        const label = h.create("text");
        h.set(label, "text", "Hello");
        h.insert(0, label);
        const button = h.create("button");
        h.set(button, "text", "Increment");
        h.insert(0, button);
        let count = 0;
        const stop = h.listen(button, "press", () => h.set(label, "text", String(++count)));
        globalThis.rivunexDispose = () => {
          stop(); h.remove(0, button); h.destroy(button);
          h.remove(0, label); h.destroy(label);
        };
        """)
        XCTAssertNil(host.context.exception)
        XCTAssertEqual(root.arrangedSubviews.count, 2)
        let label = root.arrangedSubviews[0] as! UILabel
        let button = root.arrangedSubviews[1] as! UIButton
        XCTAssertEqual(label.text, "Hello")
        button.sendActions(for: .touchUpInside)
        XCTAssertEqual(label.text, "1")
        host.close()
        XCTAssertTrue(root.arrangedSubviews.isEmpty)
        button.sendActions(for: .touchUpInside)
        XCTAssertEqual(label.text, "1")
    }

    @MainActor func testSecureInputAndChange() {
        let root = UIStackView()
        let host = NativeHost(root: root)
        host.evaluate("""
        const field = rivunexHost.create("input");
        rivunexHost.set(field, "inputType", "password");
        rivunexHost.insert(0, field);
        globalThis.lastValue = "";
        rivunexHost.listen(field, "change", e => globalThis.lastValue = e.value);
        """)
        XCTAssertNil(host.context.exception)
        let field = root.arrangedSubviews[0] as! UITextField
        XCTAssertTrue(field.isSecureTextEntry)
        field.text = "example"
        field.sendActions(for: .editingChanged)
        XCTAssertEqual(host.context.objectForKeyedSubscript("lastValue").toString(), "example")
        host.close()
    }
    @MainActor func testBundledReactiveApplication() throws {
        let fixture = try XCTUnwrap(Bundle.module.url(forResource: "app", withExtension: "js", subdirectory: "Fixtures"), "Generate the real counter bundle before running simulator tests")
        let source = try String(contentsOf: fixture, encoding: .utf8)
        let root = UIStackView()
        let host = NativeHost(root: root)
        defer { host.close() }
        host.evaluate(source)
        XCTAssertNil(host.context.exception)
        let theme = try XCTUnwrap(root.arrangedSubviews.first as? UIStackView)
        let stack = try XCTUnwrap(theme.arrangedSubviews.first as? UIStackView)
        XCTAssertEqual(stack.arrangedSubviews.count, 3)
        let title = try XCTUnwrap(stack.arrangedSubviews.first as? UILabel)
        let count = try XCTUnwrap(stack.arrangedSubviews.dropFirst().first as? UILabel)
        let button = try XCTUnwrap(stack.arrangedSubviews.last as? UIButton)
        XCTAssertEqual(title.text, "Rivunex native iOS")
        XCTAssertEqual(count.text, "Count: 0")
        button.sendActions(for: .touchUpInside)
        XCTAssertNil(host.context.exception)
        XCTAssertEqual(count.text, "Count: 1")
        host.close()
        XCTAssertTrue(root.arrangedSubviews.isEmpty)
        button.sendActions(for: .touchUpInside)
        XCTAssertEqual(count.text, "Count: 1")
    }
    @MainActor func testListenerRegistrationAndDispatchRegistry() {
        let root = UIStackView()
        let host = NativeHost(root: root)
        defer { host.close() }
        host.evaluate("""
        const id = rivunexHost.create("button");
        rivunexHost.insert(0, id);
        globalThis.calls = 0;
        const stop = rivunexHost.listen(id, "press", () => calls++);
        """)
        XCTAssertNil(host.context.exception)
        host.evaluate("__rvDispatch(1, {type: 'press'});")
        XCTAssertEqual(host.context.objectForKeyedSubscript("calls").toInt32(), 1)
        let button = root.arrangedSubviews[0] as! UIButton
        button.sendActions(for: .touchUpInside)
        XCTAssertEqual(host.context.objectForKeyedSubscript("calls").toInt32(), 2)
        host.evaluate("stop(); __rvDispatch(1, {type: 'press'});")
        button.sendActions(for: .touchUpInside)
        XCTAssertEqual(host.context.objectForKeyedSubscript("calls").toInt32(), 2)
    }
}
