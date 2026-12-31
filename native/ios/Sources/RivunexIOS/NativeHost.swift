import UIKit
import JavaScriptCore

/// The JS runtime and UIKit host are confined to the main thread.
/// Only trusted, bundled application scripts may be evaluated.
@MainActor public final class NativeHost {
    public let context: JSContext
    public let root: UIStackView
    private var views: [Int: UIView] = [:]
    private var parents: [Int: Int] = [:]
    private var listeners: [Int: EventTarget] = [:]
    private var nextHandle = 1
    private var nextListener = 1
    private var closed = false
    private var isActive: Bool?
    private var store: OfflineStore?
    private weak var presenter: UIViewController?
    private weak var alertController: UIAlertController?
    private let assets: [String: UIImage]

    @MainActor private final class EventTarget {
        let handle: Int
        weak var control: UIControl?
        let action: UIAction
        let event: UIControl.Event
        init(handle: Int, control: UIControl, action: UIAction, event: UIControl.Event) {
            self.handle = handle
            self.control = control
            self.action = action
            self.event = event
        }
        func detach() { control?.removeAction(action, for: event) }
    }

    public init(root: UIStackView, store: OfflineStore? = nil, presenter: UIViewController? = nil,
                assets: [String: UIImage] = [:]) {
        precondition(Thread.isMainThread)
        self.root = root
        self.context = JSContext()!
        self.store = store
        self.presenter = presenter
        self.assets = assets
        root.axis = .vertical
        root.alignment = .fill
        views[0] = root
        installBridge()
    }

    private func fail(_ message: String) {
        context.exception = JSValue(newErrorFromMessage: message, in: context)
    }

    private func view(_ id: Int) -> UIView? {
        guard !closed, let result = views[id] else { fail("Unknown or closed native handle"); return nil }
        return result
    }

    private func create(_ kind: String) -> Int {
        guard !closed, nextHandle < Int(Int32.max) else { fail("Native host closed or exhausted"); return -1 }
        let result: UIView
        switch kind {
        case "view":
            let stack = UIStackView()
            stack.axis = .vertical
            stack.alignment = .fill
            result = stack
        case "scroll":
            let scroll = UIScrollView()
            scroll.alwaysBounceVertical = true
            scroll.keyboardDismissMode = .interactive
            result = scroll
        case "image":
            let image = UIImageView()
            image.contentMode = .scaleAspectFit
            image.clipsToBounds = true
            image.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
            let height = image.heightAnchor.constraint(equalToConstant: 100)
            height.priority = .defaultHigh
            height.isActive = true
            result = image
        case "text":
            let label = UILabel()
            label.numberOfLines = 0
            label.adjustsFontForContentSizeCategory = true
            label.font = .preferredFont(forTextStyle: .body)
            result = label
        case "button":
            let button = UIButton(type: .system)
            button.configuration = .filled()
            button.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
            result = button
        case "input":
            let field = UITextField()
            field.borderStyle = .roundedRect
            field.font = .preferredFont(forTextStyle: .body)
            field.adjustsFontForContentSizeCategory = true
            field.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
            result = field
        default: fail("Unsupported native view"); return -1
        }
        let id = nextHandle
        nextHandle += 1
        views[id] = result
        return id
    }

    private func insert(_ parent: Int, _ child: Int, _ before: JSValue) {
        guard let parentView = view(parent), let childView = view(child),
              child != 0, child != parent, parents[child] == nil else { fail("Invalid native insertion"); return }
        var ancestor: Int? = parent
        while let id = ancestor {
            if id == child { fail("Cyclic native insertion"); return }
            ancestor = parents[id]
        }
        if let scroll = parentView as? UIScrollView {
            guard childView is UIStackView, !parents.values.contains(parent),
                  before.isUndefined || before.isNull else { fail("Scroll requires one view child"); return }
            childView.translatesAutoresizingMaskIntoConstraints = false
            scroll.addSubview(childView)
            let content = scroll.contentLayoutGuide
            NSLayoutConstraint.activate([
                childView.topAnchor.constraint(equalTo: content.topAnchor),
                childView.bottomAnchor.constraint(equalTo: content.bottomAnchor),
                childView.leadingAnchor.constraint(equalTo: content.leadingAnchor),
                childView.trailingAnchor.constraint(equalTo: content.trailingAnchor),
                childView.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor)
            ])
            parents[child] = parent
            return
        }
        guard let container = parentView as? UIStackView else { fail("Invalid native parent"); return }
        var index = container.arrangedSubviews.count
        if !before.isUndefined && !before.isNull {
            let beforeId = Int(before.toInt32())
            guard parents[beforeId] == parent, let sibling = views[beforeId],
                  let found = container.arrangedSubviews.firstIndex(of: sibling) else { fail("Invalid insertion anchor"); return }
            index = found
        }
        container.insertArrangedSubview(childView, at: index)
        parents[child] = parent
    }

    private func remove(_ parent: Int, _ child: Int) {
        guard let container = view(parent), let childView = view(child),
              parents[child] == parent else { fail("Invalid native removal"); return }
        (container as? UIStackView)?.removeArrangedSubview(childView)
        childView.removeFromSuperview()
        parents.removeValue(forKey: child)
    }

    private func destroy(_ id: Int) {
        guard id != 0, view(id) != nil, parents[id] == nil,
              !parents.values.contains(id) else { fail("Native view still attached or has children"); return }
        for token in listeners.keys.filter({ listeners[$0]?.handle == id }) { unlisten(token) }
        views.removeValue(forKey: id)
    }

    private func set(_ id: Int, _ name: String, _ value: JSValue) {
        guard let node = view(id) else { return }
        let string = value.isNull || value.isUndefined ? nil : value.toString()
        switch name {
        case "asset":
            guard let image = node as? UIImageView, let key = string, let resource = assets[key] else {
                fail("Unknown bundled image")
                return
            }
            image.image = resource
        case "text":
            if let label = node as? UILabel { label.text = string }
            else if let button = node as? UIButton {
                var config = button.configuration
                config?.title = string
                button.configuration = config
            } else { fail("Text requires label or button") }
        case "value":
            guard let field = node as? UITextField else { fail("Value requires input"); return }
            if field.text != string { field.text = string }
        case "disabled":
            guard let control = node as? UIControl else { fail("Disabled requires control"); return }
            control.isEnabled = !value.toBool()
        case "accessibilityLabel":
            node.accessibilityLabel = string
            if node is UIImageView { node.isAccessibilityElement = !(string ?? "").isEmpty }
        case "accessibilityHint": node.accessibilityHint = string
        case "testID": node.accessibilityIdentifier = string
        case "hidden": node.isHidden = value.toBool()
        case "label":
            guard let field = node as? UITextField else { fail("Label requires input"); return }
            field.placeholder = string
            field.accessibilityLabel = string
        case "inputType":
            guard let field = node as? UITextField else { fail("Input type requires input"); return }
            field.isSecureTextEntry = string == "password"
            switch string {
            case "email": field.keyboardType = .emailAddress
            case "tel": field.keyboardType = .phonePad
            case "text", "password", "search": field.keyboardType = .default
            default: fail("Unsupported input type")
            }
        case "error":
            guard let field = node as? UITextField else { fail("Error requires input"); return }
            field.accessibilityHint = string
        case "invalid":
            node.layer.borderWidth = value.toBool() ? 1 : 0
            node.layer.borderColor = UIColor.systemRed.cgColor
        case "required":
            // Required is semantic only; validation is application-owned.
            if value.toBool() { node.accessibilityValue = "Required" }
            else { node.accessibilityValue = nil }
        case "variant":
            guard let label = node as? UILabel else { fail("Variant requires text"); return }
            switch string {
            case "heading": label.font = .preferredFont(forTextStyle: .title2)
            case "caption": label.font = .preferredFont(forTextStyle: .caption1)
            case "body": label.font = .preferredFont(forTextStyle: .body)
            default: fail("Unsupported text variant")
            }
        case "headingLevel":
            if value.isNull { node.accessibilityTraits.remove(.header) }
            else { node.accessibilityTraits.insert(.header) }
        case "tone":
            guard let button = node as? UIButton else { fail("Tone requires button"); return }
            switch string {
            case "primary": button.configuration = .filled()
            case "neutral": button.configuration = .bordered()
            case "danger":
                var config = UIButton.Configuration.filled()
                config.baseBackgroundColor = .systemRed
                button.configuration = config
            default: fail("Unsupported tone")
            }
        case "direction":
            guard let stack = node as? UIStackView, string == "horizontal" || string == "vertical" else { fail("Invalid stack direction"); return }
            stack.axis = string == "horizontal" ? .horizontal : .vertical
        case "gap", "padding", "borderRadius":
            let amount = value.toDouble()
            guard amount.isFinite, amount >= 0, amount <= 1000 else { fail("Invalid native dimension"); return }
            if name == "borderRadius" { node.layer.cornerRadius = CGFloat(amount) }
            else if let stack = node as? UIStackView {
                if name == "gap" { stack.spacing = CGFloat(amount) }
                else {
                    stack.isLayoutMarginsRelativeArrangement = true
                    stack.layoutMargins = UIEdgeInsets(top: CGFloat(amount), left: CGFloat(amount), bottom: CGFloat(amount), right: CGFloat(amount))
                }
            } else { fail("Layout property requires container") }
        case "theme":
            guard string == "light" || string == "dark" else { fail("Unsupported theme"); return }
            node.overrideUserInterfaceStyle = string == "dark" ? .dark : .light
            node.backgroundColor = .systemBackground
        case "wrap":
            if value.toBool() { fail("Wrapping layout is not implemented on iOS") }
        case "width":
            // The initial host fills available width; narrow/wide constraints are not implemented.
            if !["fluid", "wide", "narrow"].contains(string ?? "") { fail("Unsupported width") }
        case "backgroundColor", "color", "borderColor":
            guard let raw = string, raw.count == 7, raw.first == "#",
                  let rgb = UInt32(raw.dropFirst(), radix: 16) else { fail("Expected RGB hex color"); return }
            let color = UIColor(red: CGFloat((rgb >> 16) & 255)/255, green: CGFloat((rgb >> 8) & 255)/255, blue: CGFloat(rgb & 255)/255, alpha: 1)
            if name == "backgroundColor" { node.backgroundColor = color }
            else if name == "borderColor" { node.layer.borderColor = color.cgColor; node.layer.borderWidth = 1 }
            else if let label = node as? UILabel { label.textColor = color }
            else if let field = node as? UITextField { field.textColor = color }
            else { fail("Color requires text or input") }
        default: fail("Unsupported native property")
        }
    }

    private func listen(_ id: Int, _ event: String) -> Int {
        guard let control = view(id) as? UIControl, nextListener < Int(Int32.max) else { fail("Invalid event target"); return -1 }
        let action: UIControl.Event
        if event == "press" && control is UIButton { action = .touchUpInside }
        else if event == "change" && control is UITextField { action = .editingChanged }
        else { fail("Unsupported native event"); return -1 }
        let token = nextListener
        nextListener += 1
        let nativeAction = UIAction { [weak self, weak control] _ in
            guard let self, let control, !self.closed, self.isActive != false, control.isEnabled else { return }
            let payload: [String: Any]
            if let field = control as? UITextField {
                payload = ["type": "change", "value": field.text ?? ""]
            } else {
                payload = ["type": "press"]
                if control.window != nil && !UIAccessibility.isReduceMotionEnabled {
                    control.transform = CGAffineTransform(scaleX: 0.97, y: 0.97)
                    UIView.animate(withDuration: 0.16, delay: 0, options: [.allowUserInteraction, .beginFromCurrentState]) {
                        control.transform = .identity
                    }
                }
            }
            _ = self.context.objectForKeyedSubscript("__rvDispatch")?.call(withArguments: [NSNumber(value: token), payload])
        }
        let target = EventTarget(handle: id, control: control, action: nativeAction, event: action)
        listeners[token] = target
        control.addAction(nativeAction, for: action)
        return token
    }

    private func unlisten(_ token: Int) {
        listeners.removeValue(forKey: token)?.detach()
        _ = context.objectForKeyedSubscript("__rvForget")?.call(withArguments: [token])
    }

    private func installBridge() {
        let create: @convention(block) (String) -> Int = { [weak self] in self?.create($0) ?? -1 }
        let set: @convention(block) (Int, String, JSValue) -> Void = { [weak self] in self?.set($0,$1,$2) }
        let insert: @convention(block) (Int, Int, JSValue) -> Void = { [weak self] in self?.insert($0,$1,$2) }
        let remove: @convention(block) (Int, Int) -> Void = { [weak self] in self?.remove($0,$1) }
        let destroy: @convention(block) (Int) -> Void = { [weak self] in self?.destroy($0) }
        let listen: @convention(block) (Int, String) -> NSNumber = { [weak self] in NSNumber(value: self?.listen($0,$1) ?? -1) }
        let unlisten: @convention(block) (Int) -> Void = { [weak self] in self?.unlisten($0) }
        for (key, block) in ["__rvCreate": create as Any, "__rvSet": set as Any, "__rvInsert": insert as Any, "__rvRemove": remove as Any, "__rvDestroy": destroy as Any, "__rvListen": listen as Any, "__rvUnlisten": unlisten as Any] {
            context.setObject(block, forKeyedSubscript: key as NSString)
        }
        if store != nil { installStore() }
        let haptic: @convention(block) () -> Void = { [weak self] in
            guard let self, !self.closed, self.isActive != false, self.root.window != nil else { return }
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }
        let alert: @convention(block) (String, String) -> Void = { [weak self] title, message in
            guard let self, !self.closed, self.isActive != false,
                  let presenter = self.presenter, presenter.viewIfLoaded?.window != nil,
                  presenter.presentedViewController == nil else { return }
            let dialog = UIAlertController(title: String(title.prefix(120)), message: String(message.prefix(2048)),
                                          preferredStyle: .alert)
            dialog.addAction(UIAlertAction(title: "OK", style: .default))
            self.alertController = dialog
            presenter.present(dialog, animated: true)
        }
        context.setObject(haptic, forKeyedSubscript: "__rvHaptic" as NSString)
        context.setObject(alert, forKeyedSubscript: "__rvAlert" as NSString)
        context.evaluateScript("""
        globalThis.rivunexDevice = Object.freeze({ haptic: __rvHaptic, alert: __rvAlert });
        globalThis.__rvLifecycle = state => {
          if (typeof globalThis.rivunexLifecycle === "function") globalThis.rivunexLifecycle(state);
        };
        globalThis.__rvOpenURL = url =>
          typeof globalThis.rivunexOpenURL === "function" && globalThis.rivunexOpenURL(url) === true;
        const callbacks = new Map();
        globalThis.__rvDispatch = (token, event) => {
          const callback = callbacks.get(token);
          if (callback) callback(event);
        };
        globalThis.__rvForget = token => callbacks.delete(token);
        globalThis.rivunexHost = Object.freeze({
          protocolVersion: 1, platform: "ios",
          create: __rvCreate, set: __rvSet, insert: __rvInsert,
          remove: __rvRemove, destroy: __rvDestroy,
          listen(handle, event, callback) {
            if (typeof callback !== "function") throw new TypeError("Expected event callback");
            const token = Number(__rvListen(handle, event));
            if (!Number.isSafeInteger(token) || token < 1) throw new Error("Unable to register native listener");
            callbacks.set(token, callback);
            return () => __rvUnlisten(token);
          }
        });
        globalThis.rivunexRoot = 0;
        """)
    }

    private func installStore() {
        let read: @convention(block) (JSValue) -> JSValue? = { [weak self] key in
            guard let self else { return nil }
            guard let store = self.store, key.isString, let name = key.toString() else {
                self.fail("Invalid or closed offline store")
                return nil
            }
            do {
                guard let value = try store.read(name) else { return JSValue(nullIn: self.context) }
                return JSValue(object: value, in: self.context)
            } catch {
                self.fail("Offline read failed")
                return nil
            }
        }
        let write: @convention(block) (JSValue, JSValue, JSValue) -> Bool = { [weak self] key, old, next in
            guard let self else { return false }
            guard let store = self.store, key.isString, let name = key.toString(),
                  old.isNull || old.isString, next.isNull || next.isString else {
                self.fail("Invalid or closed offline store")
                return false
            }
            do {
                return try store.compareAndSet(name, expected: old.isNull ? nil : old.toString(),
                                               next: next.isNull ? nil : next.toString())
            } catch {
                self.fail("Offline write failed")
                return false
            }
        }
        context.setObject(read, forKeyedSubscript: "__rvRead" as NSString)
        context.setObject(write, forKeyedSubscript: "__rvWrite" as NSString)
        context.evaluateScript("""
        globalThis.rivunexStore = Object.freeze({
          read: __rvRead,
          compareAndSet: (key, old, next) => Boolean(__rvWrite(key, old, next))
        });
        """)
    }

    public func setActive(_ active: Bool) {
        guard !closed, isActive != active else { return }
        isActive = active
        let state = active ? "active" : "background"
        _ = context.objectForKeyedSubscript("__rvLifecycle")?.call(withArguments: [state])
    }

    /// Require an exact canonical URL from the embedding application's route table.
    @discardableResult public func openURL(_ url: URL, allowed: Set<String>) -> Bool {
        guard !closed, allowed.contains(url.absoluteString) else { return false }
        return context.objectForKeyedSubscript("__rvOpenURL")?.call(withArguments: [url.absoluteString])?.toBool() == true
    }

    @discardableResult public func back() -> Bool {
        guard !closed, isActive != false else { return false }
        return evaluate("typeof globalThis.rivunexBack === 'function' && globalThis.rivunexBack() === true")?.toBool() == true
    }

    /// Evaluate a trusted local bundle; never pass downloaded or user-supplied JS.
    @discardableResult public func evaluate(_ source: String) -> JSValue? {
        precondition(Thread.isMainThread)
        guard !closed else { return nil }
        context.exception = nil
        return context.evaluateScript(source)
    }

    /// Call explicitly on the main thread before releasing the host.
    public func close() {
        precondition(Thread.isMainThread)
        guard !closed else { return }
        _ = evaluate("if (typeof globalThis.rivunexDispose === 'function') globalThis.rivunexDispose();")
        closed = true
        alertController?.dismiss(animated: false)
        presenter = nil
        store = nil
        for token in Array(listeners.keys) { unlisten(token) }
        for (id, node) in views where id != 0 {
            node.layer.removeAllAnimations()
            if let stack = node.superview as? UIStackView { stack.removeArrangedSubview(node) }
            node.removeFromSuperview()
        }
        parents.removeAll()
        views.removeAll()
    }
}
