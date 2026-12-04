import AppKit

/// While the page loads: the window's blurred see-through background and the chosen Dock icon in the
/// middle. The icon settles in once (a short fade while it rises 8 pt, ease-out); a small spinner
/// joins it only when loading takes longer than a moment, so a quick start never flashes one. Nothing
/// moves with Reduce Motion, and nothing keeps animating once the page shows.
final class LoadingView: NSView {
    private let logo = NSImageView()
    private let spinner = NSProgressIndicator()
    private var spinnerWork: DispatchWorkItem?

    override init(frame: NSRect) {
        super.init(frame: frame)
        logo.imageScaling = .scaleProportionallyUpOrDown
        logo.wantsLayer = true
        logo.translatesAutoresizingMaskIntoConstraints = false
        logo.setAccessibilityLabel("Ricotta")
        spinner.style = .spinning
        spinner.controlSize = .small
        spinner.isDisplayedWhenStopped = false
        spinner.translatesAutoresizingMaskIntoConstraints = false
        addSubview(logo)
        addSubview(spinner)
        NSLayoutConstraint.activate([
            logo.centerXAnchor.constraint(equalTo: centerXAnchor),
            logo.centerYAnchor.constraint(equalTo: centerYAnchor, constant: -14),
            logo.widthAnchor.constraint(equalToConstant: 128),
            logo.heightAnchor.constraint(equalToConstant: 128),
            spinner.centerXAnchor.constraint(equalTo: centerXAnchor),
            spinner.topAnchor.constraint(equalTo: logo.bottomAnchor, constant: 18)
        ])
    }
    required init?(coder: NSCoder) { fatalError("Use init(frame:)") }

    func start() {
        logo.image = (AppIconChoice(rawValue: Preferences.appIcon) ?? .ricotta).dockImage() ?? NSApp.applicationIconImage
        spinnerWork?.cancel()
        let work = DispatchWorkItem { [weak self] in self?.spinner.startAnimation(nil) }
        spinnerWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8, execute: work)
        guard !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion, let layer = logo.layer else { return }
        let fade = CABasicAnimation(keyPath: "opacity")
        fade.fromValue = 0
        fade.toValue = 1
        let rise = CABasicAnimation(keyPath: "transform.translation.y")
        rise.fromValue = -8
        rise.toValue = 0
        let settle = CAAnimationGroup()
        settle.animations = [fade, rise]
        settle.duration = 0.4
        settle.timingFunction = CAMediaTimingFunction(controlPoints: 0.23, 1, 0.32, 1)
        layer.add(settle, forKey: "settle")
    }
    func stop() {
        spinnerWork?.cancel()
        spinnerWork = nil
        spinner.stopAnimation(nil)
        logo.layer?.removeAllAnimations()
    }
}

/// When Ricotta can't be reached: Apple's "content unavailable" layout, with a symbol, a short title,
/// one line of help, Try Again and Open in Browser. The page's own offline mode covers the time after it
/// has loaded once; this is for when it can't load at all.
final class OfflineView: NSView {
    var onRetry: (() -> Void)?
    var onOpenInBrowser: (() -> Void)?

    override init(frame: NSRect) {
        super.init(frame: frame)
        let symbol = NSImageView(image: NSImage(systemSymbolName: "wifi.exclamationmark", accessibilityDescription: nil) ?? NSImage())
        symbol.symbolConfiguration = NSImage.SymbolConfiguration(pointSize: 44, weight: .regular)
        symbol.contentTintColor = .secondaryLabelColor
        let title = NSTextField(labelWithString: String(localized: "Can’t Open Ricotta"))
        title.font = .systemFont(ofSize: 22, weight: .bold)
        title.alignment = .center
        let message = NSTextField(wrappingLabelWithString: String(localized: "Check your internet connection, then try again."))
        message.font = .systemFont(ofSize: 13)
        message.textColor = .secondaryLabelColor
        message.alignment = .center
        message.preferredMaxLayoutWidth = 320
        let retry = NSButton(title: String(localized: "Try Again"), target: self, action: #selector(retryPressed))
        retry.bezelStyle = .push
        retry.controlSize = .large
        retry.keyEquivalent = "\r"
        let browser = NSButton(title: String(localized: "Open in Browser"), target: self, action: #selector(browserPressed))
        browser.isBordered = false
        browser.contentTintColor = .controlAccentColor
        let stack = NSStackView(views: [symbol, title, message, retry, browser])
        stack.orientation = .vertical
        stack.alignment = .centerX
        stack.spacing = 8
        stack.setCustomSpacing(16, after: symbol)
        stack.setCustomSpacing(22, after: message)
        stack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: centerYAnchor),
            stack.widthAnchor.constraint(lessThanOrEqualToConstant: 360)
        ])
    }
    required init?(coder: NSCoder) { fatalError("Use init(frame:)") }
    @objc private func retryPressed() { onRetry?() }
    @objc private func browserPressed() { onOpenInBrowser?() }
}

/// The folded sidebar's icons in their own floating pill just outside the window (Rozh, 2026-12-04).
/// Only while the window is not full screen and the sidebar is folded; the page says which tabs it has
/// and which one is open. The pill sits behind the window's left edge and glides out from under it,
/// its icons following one after another; it moves with the window as a child window. If the window is
/// too close to the screen's left edge, the icons stay inside the window instead.
final class SideRail: NSObject {
    struct Tab: Equatable { let id: String; let label: String }
    static let width: CGFloat = 72
    static let gap: CGFloat = 12
    private static let symbols: [String: String] = [
        "order": "bag", "history": "clock", "manage": "shippingbox", "record": "doc.text", "admin": "checkmark.shield",
        "recipes": "fork.knife", "recipeItems": "list.bullet.rectangle", "stock": "cube.box", "receipts": "receipt",
        "transfers": "arrow.left.arrow.right", "assistant": "sparkle", "settings": "gearshape", "minibar": "wineglass",
        "suppliers": "person.2", "itemsAdmin": "list.bullet", "units": "ruler", "more": "ellipsis"
    ]
    var onPick: ((String) -> Void)?
    var onUnfold: (() -> Void)?
    private(set) var isShown = false
    private let panel: NSPanel
    private let pill = NSVisualEffectView()
    private let content = FlippedView()
    private let marker = NSView()
    private var tabs: [Tab] = []
    private var buttons: [String: NSButton] = [:]
    private var active = ""
    private weak var parent: NSWindow?

    override init() {
        panel = NSPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        super.init()
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.isMovable = false
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.becomesKeyOnlyIfNeeded = true
        pill.material = .sidebar
        pill.state = .active
        pill.blendingMode = .behindWindow
        pill.wantsLayer = true
        pill.layer?.cornerRadius = SideRail.width / 2
        pill.layer?.masksToBounds = true
        pill.layer?.borderWidth = 1
        panel.contentView = pill
        content.autoresizingMask = [.width, .height]
        pill.addSubview(content)
        marker.wantsLayer = true
        marker.layer?.cornerRadius = 1.5
    }

    /// Whether the window leaves room for the pill on its left on this screen.
    func hasRoom(beside window: NSWindow) -> Bool {
        guard let screen = window.screen else { return false }
        return window.frame.minX - SideRail.width - SideRail.gap >= screen.visibleFrame.minX
    }

    func update(tabs newTabs: [Tab], active newActive: String, dark: Bool, beside window: NSWindow) {
        panel.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        pill.layer?.borderColor = (dark ? NSColor.white.withAlphaComponent(0.09) : NSColor.black.withAlphaComponent(0.08)).cgColor
        marker.layer?.backgroundColor = SideRail.mint(dark).cgColor
        if newTabs != tabs { tabs = newTabs; rebuild() }
        let moved = active != newActive
        active = newActive
        paintActive(animated: isShown && moved, dark: dark)
        if isShown, parent === window { panel.setFrame(finalFrame(beside: window), display: true) }
        else { show(beside: window) }
    }

    func reposition(beside window: NSWindow) {
        guard isShown else { return }
        panel.setFrame(finalFrame(beside: window), display: true)
    }

    func hide(animated: Bool) {
        guard isShown else { return }
        isShown = false
        let window = parent
        let done = { [weak self] in
            guard let self, !self.isShown else { return }
            window?.removeChildWindow(self.panel)
            self.panel.orderOut(nil)
        }
        guard animated, let window, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else { done(); return }
        NSAnimationContext.runAnimationGroup({ ctx in
            ctx.duration = 0.28
            ctx.timingFunction = CAMediaTimingFunction(controlPoints: 0.4, 0, 1, 1)
            panel.animator().setFrame(tuckedFrame(beside: window), display: true)
            panel.animator().alphaValue = 0
        }, completionHandler: done)
    }

    // MARK: Inside
    private static func mint(_ dark: Bool) -> NSColor {
        dark ? NSColor(srgbRed: 0x8E / 255, green: 0xB6 / 255, blue: 0x9B / 255, alpha: 1)
             : NSColor(srgbRed: 0x23 / 255, green: 0x53 / 255, blue: 0x47 / 255, alpha: 1)
    }
    private var height: CGFloat { 22 + 34 + 21 + CGFloat(tabs.count) * 52 + 12 }
    private func finalFrame(beside window: NSWindow) -> NSRect {
        let h = min(height, window.frame.height - 40)
        return NSRect(x: window.frame.minX - SideRail.gap - SideRail.width, y: window.frame.maxY - 60 - h, width: SideRail.width, height: h)
    }
    /// Behind the window's edge, where the pill comes from and goes back to.
    private func tuckedFrame(beside window: NSWindow) -> NSRect {
        finalFrame(beside: window).offsetBy(dx: SideRail.width + SideRail.gap - 6, dy: 0)
    }
    private func show(beside window: NSWindow) {
        if let old = parent, old !== window { old.removeChildWindow(panel) }
        parent = window
        isShown = true
        let reduce = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        panel.setFrame(reduce ? finalFrame(beside: window) : tuckedFrame(beside: window), display: false)
        panel.alphaValue = reduce ? 1 : 0
        if panel.parent !== window { window.addChildWindow(panel, ordered: .below) }
        panel.orderFront(nil)
        guard !reduce else { return }
        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = 0.5
            ctx.timingFunction = CAMediaTimingFunction(controlPoints: 0.22, 1, 0.36, 1)
            panel.animator().setFrame(finalFrame(beside: window), display: true)
            panel.animator().alphaValue = 1
        }
        // The icons follow one after another, each sliding out a little behind the last.
        let start = CACurrentMediaTime() + 0.08
        for (i, tab) in tabs.enumerated() {
            guard let layer = buttons[tab.id]?.layer else { continue }
            let slide = CABasicAnimation(keyPath: "transform.translation.x")
            slide.fromValue = 26; slide.toValue = 0
            let fade = CABasicAnimation(keyPath: "opacity")
            fade.fromValue = 0; fade.toValue = 1
            let group = CAAnimationGroup()
            group.animations = [slide, fade]
            group.duration = 0.42
            group.beginTime = start + Double(i) * 0.045
            group.fillMode = .backwards
            group.timingFunction = CAMediaTimingFunction(controlPoints: 0.22, 1.2, 0.36, 1)
            layer.add(group, forKey: "rail-in")
        }
    }
    private func rebuild() {
        content.subviews.forEach { $0.removeFromSuperview() }
        buttons = [:]
        content.frame = NSRect(x: 0, y: 0, width: SideRail.width, height: height)
        let unfold = roundButton(symbol: "sidebar.left", label: String(localized: "Show the sidebar"), size: 34)
        unfold.frame.origin = NSPoint(x: (SideRail.width - 34) / 2, y: 22)
        unfold.target = self; unfold.action = #selector(unfoldTapped)
        content.addSubview(unfold)
        let line = NSBox(frame: NSRect(x: 21, y: 66, width: SideRail.width - 42, height: 1))
        line.boxType = .separator
        content.addSubview(line)
        for (i, tab) in tabs.enumerated() {
            let b = roundButton(symbol: SideRail.symbols[tab.id] ?? "circle", label: tab.label, size: 44)
            b.frame.origin = NSPoint(x: (SideRail.width - 44) / 2, y: 77 + CGFloat(i) * 52)
            b.identifier = NSUserInterfaceItemIdentifier(tab.id)
            b.target = self; b.action = #selector(tabTapped(_:))
            content.addSubview(b)
            buttons[tab.id] = b
        }
        content.addSubview(marker)
    }
    private func roundButton(symbol: String, label: String, size: CGFloat) -> NSButton {
        let image = NSImage(systemSymbolName: symbol, accessibilityDescription: label)
            ?? NSImage(systemSymbolName: "circle", accessibilityDescription: label)!
        let b = NSButton(image: image.withSymbolConfiguration(.init(pointSize: size > 40 ? 17 : 14, weight: .medium)) ?? image, target: nil, action: nil)
        b.isBordered = false
        b.imagePosition = .imageOnly
        b.frame.size = NSSize(width: size, height: size)
        b.wantsLayer = true
        b.layer?.cornerRadius = size / 2
        b.toolTip = label
        b.setAccessibilityLabel(label)
        b.contentTintColor = .secondaryLabelColor
        return b
    }
    private func paintActive(animated: Bool, dark: Bool) {
        let mint = SideRail.mint(dark)
        for tab in tabs {
            guard let b = buttons[tab.id], let layer = b.layer else { continue }
            let on = tab.id == active
            b.contentTintColor = on ? (dark ? NSColor(srgbRed: 0xDA / 255, green: 0xF1 / 255, blue: 0xDE / 255, alpha: 1) : mint) : .secondaryLabelColor
            layer.backgroundColor = on ? mint.withAlphaComponent(dark ? 0.16 : 0.12).cgColor : NSColor.clear.cgColor
            layer.borderWidth = on ? 1 : 0
            layer.borderColor = mint.withAlphaComponent(0.55).cgColor
            layer.shadowColor = mint.cgColor
            layer.shadowOpacity = on && dark ? 0.45 : 0
            layer.shadowRadius = 9
            layer.shadowOffset = .zero
            layer.masksToBounds = false
            b.setAccessibilityValue(on ? String(localized: "Open") : nil)
        }
        guard let b = buttons[active] else { marker.isHidden = true; return }
        marker.isHidden = false
        let target = NSRect(x: 3, y: b.frame.midY - 9, width: 3, height: 18)
        if animated && !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.38
                ctx.timingFunction = CAMediaTimingFunction(controlPoints: 0.22, 1, 0.36, 1)
                marker.animator().frame = target
            }
        } else { marker.frame = target }
    }
    @objc private func tabTapped(_ sender: NSButton) {
        guard let id = sender.identifier?.rawValue else { return }
        onPick?(id)
    }
    @objc private func unfoldTapped() { onUnfold?() }
}

/// Top-down coordinates for the pill's contents.
final class FlippedView: NSView { override var isFlipped: Bool { true } }
