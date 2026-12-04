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
    private let chrome = RailChromeView()
    private let material = FlippedEffectView()
    private let pill = FlippedRailView()
    private let marker = NSView()
    private var tabs: [Tab] = []
    private var buttons: [String: RailButton] = [:]
    private var unfold: RailButton?
    private var active = ""
    private var dark = false
    private var seeThrough = false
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
        material.material = .sidebar
        material.state = .active
        material.blendingMode = .behindWindow
        material.autoresizingMask = [.width, .height]
        pill.autoresizingMask = [.width, .height]
        chrome.install(material: material, controls: pill)
        panel.contentView = chrome
        marker.wantsLayer = true
        marker.layer?.cornerRadius = 1.5
    }

    /// Whether the window leaves room for the pill on its left on this screen.
    func hasRoom(beside window: NSWindow) -> Bool {
        guard let screen = window.screen else { return false }
        return window.frame.minX - SideRail.width - SideRail.gap >= screen.visibleFrame.minX
    }

    /// Switches the native pill immediately without moving, hiding, or rebuilding its window.
    func setSeeThrough(_ enabled: Bool) {
        guard seeThrough != enabled else { return }
        seeThrough = enabled
        chrome.setGlass(enabled, dark: dark, material: material, controls: pill)
        panel.hasShadow = !enabled
        panel.invalidateShadow()
        paintActive(animated: false, dark: dark)
    }

    func update(tabs newTabs: [Tab], active newActive: String, dark: Bool, beside window: NSWindow) {
        self.dark = dark
        panel.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        chrome.applyBorder(glass: seeThrough, dark: dark)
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
        // The pill counts from its top (flipped), so every button sits where its frame says
        // whatever height the window leaves for it.
        pill.subviews.forEach { $0.removeFromSuperview() }
        buttons = [:]
        let unfold = roundButton(symbol: "sidebar.left", label: String(localized: "Show the sidebar"), size: 34)
        unfold.frame.origin = NSPoint(x: (SideRail.width - 34) / 2, y: 22)
        unfold.target = self; unfold.action = #selector(unfoldTapped)
        self.unfold = unfold
        pill.addSubview(unfold)
        let line = NSBox(frame: NSRect(x: 21, y: 66, width: SideRail.width - 42, height: 1))
        line.boxType = .separator
        pill.addSubview(line)
        for (i, tab) in tabs.enumerated() {
            let b = roundButton(symbol: SideRail.symbols[tab.id] ?? "circle", label: tab.label, size: 44)
            b.frame.origin = NSPoint(x: (SideRail.width - 44) / 2, y: 77 + CGFloat(i) * 52)
            b.identifier = NSUserInterfaceItemIdentifier(tab.id)
            b.target = self; b.action = #selector(tabTapped(_:))
            pill.addSubview(b)
            buttons[tab.id] = b
        }
        pill.addSubview(marker)
    }
    private func roundButton(symbol: String, label: String, size: CGFloat) -> RailButton {
        let image = NSImage(systemSymbolName: symbol, accessibilityDescription: label)
            ?? NSImage(systemSymbolName: "circle", accessibilityDescription: label)!
        let b = RailButton(image: image.withSymbolConfiguration(.init(pointSize: size > 40 ? 17 : 14, weight: .medium)) ?? image, target: nil, action: nil)
        b.isBordered = false
        b.imagePosition = .imageOnly
        b.frame.size = NSSize(width: size, height: size)
        b.wantsLayer = true
        b.layer?.cornerRadius = size / 2
        b.toolTip = label
        b.setAccessibilityLabel(label)
        b.contentTintColor = .secondaryLabelColor
        b.onHover = { [weak self] button in
            guard let self, self.seeThrough else { return }
            self.paintButton(button, on: button.identifier?.rawValue == self.active, animated: true)
        }
        return b
    }
    private func paintButton(_ b: RailButton, on: Bool, animated: Bool) {
        guard let layer = b.layer else { return }
        let mint = SideRail.mint(dark)
        let frost = NSColor(srgbRed: 0.88, green: 1, blue: 0.94, alpha: 1)
        let previous = layer.presentation() ?? layer
        let priorFill = previous.backgroundColor, priorBorder = previous.borderColor
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        if seeThrough {
            // A tiny halo around each glyph helps on light and dark wallpaper without a panel fill.
            b.contentTintColor = on ? frost : .white
            layer.backgroundColor = (on ? NSColor(srgbRed: 0.07, green: 0.26, blue: 0.22, alpha: b.hovering ? 0.82 : 0.66)
                                      : b.hovering ? NSColor.black.withAlphaComponent(0.36) : .clear).cgColor
            layer.borderWidth = 1
            layer.borderColor = (on ? frost.withAlphaComponent(0.63)
                                 : b.hovering ? NSColor.white.withAlphaComponent(0.58) : .clear).cgColor
            layer.shadowColor = NSColor.black.cgColor
            layer.shadowOpacity = 0.92
            layer.shadowRadius = 2
            layer.shadowOffset = NSSize(width: 0, height: -1)
        } else {
            b.contentTintColor = on ? (dark ? NSColor(srgbRed: 0xDA / 255, green: 0xF1 / 255, blue: 0xDE / 255, alpha: 1) : mint) : .secondaryLabelColor
            layer.backgroundColor = on ? mint.withAlphaComponent(dark ? 0.16 : 0.12).cgColor : NSColor.clear.cgColor
            layer.borderWidth = on ? 1 : 0
            layer.borderColor = mint.withAlphaComponent(0.55).cgColor
            layer.shadowColor = mint.cgColor
            layer.shadowOpacity = on && dark ? 0.45 : 0
            layer.shadowRadius = 9
            layer.shadowOffset = .zero
        }
        layer.masksToBounds = false
        CATransaction.commit()
        for (key, old, new) in [("backgroundColor", priorFill, layer.backgroundColor), ("borderColor", priorBorder, layer.borderColor)] {
            let animationKey = "rail-glass-" + key
            layer.removeAnimation(forKey: animationKey)
            guard seeThrough, animated, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion, let old, let new, !CFEqual(old, new) else { continue }
            let fade = CABasicAnimation(keyPath: key)
            fade.fromValue = old
            fade.toValue = new
            fade.duration = 0.18
            fade.timingFunction = CAMediaTimingFunction(name: .easeOut)
            layer.add(fade, forKey: animationKey)
        }
    }
    private func paintActive(animated: Bool, dark: Bool) {
        if let unfold { paintButton(unfold, on: false, animated: false) }
        marker.layer?.backgroundColor = (seeThrough ? NSColor(srgbRed: 0.61, green: 0.94, blue: 0.77, alpha: 1) : SideRail.mint(dark)).cgColor
        marker.layer?.shadowColor = NSColor.black.cgColor
        marker.layer?.shadowOpacity = seeThrough ? 0.8 : 0
        marker.layer?.shadowRadius = 1.5
        marker.layer?.shadowOffset = .zero
        for tab in tabs {
            guard let b = buttons[tab.id] else { continue }
            let on = tab.id == active
            paintButton(b, on: on, animated: animated)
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
final class FlippedEffectView: NSVisualEffectView { override var isFlipped: Bool { true } }

/// The chrome owns no fill. In clear mode the blur view is hidden and the same controls sit on
/// the plain root. Switching back gives them their original sidebar material and vibrancy.
private final class RailChromeView: NSView {
    private let darkRim = CAShapeLayer()
    private let glint = CAGradientLayer()
    private let glintMask = CAShapeLayer()
    override var isFlipped: Bool { true }
    override var isOpaque: Bool { false }

    func install(material: NSVisualEffectView, controls: NSView) {
        wantsLayer = true
        layer?.backgroundColor = NSColor.clear.cgColor
        layer?.cornerRadius = SideRail.width / 2
        layer?.masksToBounds = true
        material.frame = bounds
        addSubview(material)
        controls.frame = material.bounds
        material.addSubview(controls)
        darkRim.fillColor = nil
        darkRim.strokeColor = NSColor.black.withAlphaComponent(0.33).cgColor
        darkRim.lineWidth = 1.35
        glintMask.fillColor = nil
        glintMask.strokeColor = NSColor.white.cgColor
        glintMask.lineWidth = 0.8
        glint.mask = glintMask
        glint.startPoint = CGPoint(x: 0, y: 0)
        glint.endPoint = CGPoint(x: 1, y: 1)
        glint.colors = [NSColor.white.withAlphaComponent(0.8).cgColor, NSColor.white.withAlphaComponent(0.16).cgColor,
                        NSColor(srgbRed: 0.82, green: 1, blue: 0.91, alpha: 0.48).cgColor]
        glint.locations = [0, 0.48, 1]
        layer?.addSublayer(darkRim)
        layer?.addSublayer(glint)
        applyBorder(glass: false, dark: false)
    }

    func setGlass(_ enabled: Bool, dark: Bool, material: NSVisualEffectView, controls: NSView) {
        let host: NSView = enabled ? self : material
        let focus = window?.firstResponder as? NSView
        let restoreFocus = focus?.isDescendant(of: controls) == true
        controls.removeFromSuperview()
        material.isHidden = enabled
        controls.frame = host.bounds
        host.addSubview(controls)
        if restoreFocus { window?.makeFirstResponder(focus) }
        applyBorder(glass: enabled, dark: dark)
    }

    func applyBorder(glass: Bool, dark: Bool) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        layer?.borderWidth = glass ? 0 : 1
        layer?.borderColor = (dark ? NSColor.white.withAlphaComponent(0.09) : NSColor.black.withAlphaComponent(0.08)).cgColor
        darkRim.isHidden = !glass
        glint.isHidden = !glass
        CATransaction.commit()
        needsLayout = true
    }

    override func layout() {
        super.layout()
        guard bounds.width > 4, bounds.height > 4 else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        darkRim.frame = bounds
        glint.frame = bounds
        glintMask.frame = bounds
        let radius = min(bounds.width, bounds.height) / 2
        darkRim.path = CGPath(roundedRect: bounds.insetBy(dx: 0.8, dy: 0.8),
                              cornerWidth: radius - 0.8, cornerHeight: radius - 0.8, transform: nil)
        glintMask.path = CGPath(roundedRect: bounds.insetBy(dx: 1.4, dy: 1.4),
                                cornerWidth: radius - 1.4, cornerHeight: radius - 1.4, transform: nil)
        CATransaction.commit()
    }
}

private final class FlippedRailView: NSView { override var isFlipped: Bool { true } }

private final class RailButton: NSButton {
    private var hoverArea: NSTrackingArea?
    private(set) var hovering = false
    var onHover: ((RailButton) -> Void)?

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let hoverArea { removeTrackingArea(hoverArea) }
        let area = NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self, userInfo: nil)
        addTrackingArea(area)
        hoverArea = area
    }

    override func mouseEntered(with event: NSEvent) { hovering = true; onHover?(self) }
    override func mouseExited(with event: NSEvent) { hovering = false; onHover?(self) }
}
