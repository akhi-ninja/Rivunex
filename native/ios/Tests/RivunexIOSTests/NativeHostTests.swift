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
}
