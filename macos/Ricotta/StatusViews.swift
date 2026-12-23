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

/// The page's sidebar as icons floating beside the window (Rozh, 2026-12-22: no pill behind them, only the
/// icons, and softer motion). Every movement is a spring on the icons' own layers. The panel itself never
/// slides or fades, so nothing is redrawn while they move and a quick change of mind bends the movement
/// instead of restarting it.
final class SideRail: NSObject {
    struct Tab: Equatable { let id: String; let label: String }
    static let width: CGFloat = 72
    static let gap: CGFloat = 12
    private static let symbols: [String: String] = [
        "order": "bag", "history": "clock", "manage": "shippingbox", "record": "doc.text", "admin": "checkmark.shield",
        "recipes": "fork.knife", "recipeItems": "list.bullet.rectangle", "stock": "square.stack.3d.up", "receipts": "receipt",
        "transfers": "arrow.left.arrow.right", "assistant": "sparkle", "settings": "gearshape", "minibar": "wineglass", "waste": "trash", "meals": "takeoutbag.and.cup.and.straw",
        "suppliers": "person.2", "itemsAdmin": "list.bullet", "units": "ruler", "more": "ellipsis"
    ]
    var onPick: ((String) -> Void)?
    var onUnfold: (() -> Void)?
    private(set) var isShown = false
    private let panel: NSPanel
    private let column = FlippedRailView()
    private var tabs: [Tab] = []
    private var buttons: [RailButton] = []
    private var active = ""
    private var showing = 0
    private weak var parent: NSWindow?

    override init() {
        panel = NSPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        super.init()
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        // Said out loud, or a click between the lines of an icon would fall through the clear panel.
        panel.ignoresMouseEvents = false
        panel.isMovable = false
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.becomesKeyOnlyIfNeeded = true
        column.wantsLayer = true
        panel.contentView = column
    }

    /// Whether the window leaves room for the icons on its left on this screen.
    func hasRoom(beside window: NSWindow) -> Bool {
        guard let screen = window.screen else { return false }
        return window.frame.minX - SideRail.width - SideRail.gap >= screen.visibleFrame.minX
    }

    func update(tabs newTabs: [Tab], active newActive: String, dark: Bool, beside window: NSWindow) {
        panel.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        let rebuilt = newTabs != tabs || buttons.isEmpty
        if rebuilt { tabs = newTabs; rebuild() }
        active = newActive
        for b in buttons {
            let on = b.identifier?.rawValue == active
            b.setOn(on, animated: isShown && !rebuilt)
            b.setAccessibilityValue(on ? String(localized: "Open") : nil)
        }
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
        showing += 1
        let turn = showing, window = parent
        let done = { [weak self] in
            guard let self, !self.isShown, self.showing == turn else { return }
            window?.removeChildWindow(self.panel)
            self.panel.orderOut(nil)
        }
        guard animated, window != nil, !RailButton.calm else { done(); return }
        for (i, b) in buttons.reversed().enumerated() { b.slide(shown: false, delay: Double(i) * 0.014) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.34 + Double(buttons.count) * 0.014, execute: done)
    }

    // MARK: Inside
    private var height: CGFloat { 22 + 34 + 14 + CGFloat(tabs.count) * 52 + 12 }
    private func finalFrame(beside window: NSWindow) -> NSRect {
        let h = min(height, window.frame.height - 40)
        return NSRect(x: window.frame.minX - SideRail.gap - SideRail.width, y: window.frame.maxY - 60 - h, width: SideRail.width, height: h)
    }
    private func show(beside window: NSWindow) {
        if let old = parent, old !== window { old.removeChildWindow(panel) }
        let wasOut = !panel.isVisible
        parent = window
        isShown = true
        showing += 1
        panel.setFrame(finalFrame(beside: window), display: true)
        if wasOut && !RailButton.calm { buttons.forEach { $0.tuck() } }
        if panel.parent !== window { window.addChildWindow(panel, ordered: .below) }
        panel.orderFront(nil)
        for (i, b) in buttons.enumerated() { b.slide(shown: true, delay: 0.04 + Double(i) * 0.032) }
    }
    private func rebuild() {
        // The column counts from its top (flipped), so every button sits where its frame says
        // whatever height the window leaves for it.
        buttons.forEach { $0.removeFromSuperview() }
        let unfold = RailButton(symbol: "sidebar.left", label: String(localized: "Show the sidebar"), size: 34, points: 15)
        unfold.frame.origin = NSPoint(x: (SideRail.width - 34) / 2, y: 22)
        unfold.target = self; unfold.action = #selector(unfoldTapped)
        buttons = [unfold] + tabs.enumerated().map { i, tab in
            let b = RailButton(symbol: SideRail.symbols[tab.id] ?? "circle", label: tab.label, size: 44, points: 19)
            b.frame.origin = NSPoint(x: (SideRail.width - 44) / 2, y: 70 + CGFloat(i) * 52)
            b.identifier = NSUserInterfaceItemIdentifier(tab.id)
            b.target = self; b.action = #selector(tabTapped(_:))
            return b
        }
        buttons.forEach { column.addSubview($0) }
    }
    @objc private func tabTapped(_ sender: NSButton) {
        guard let id = sender.identifier?.rawValue else { return }
        onPick?(id)
    }
    @objc private func unfoldTapped() { onUnfold?() }
}

/// Top-down coordinates for the icons.
private final class FlippedRailView: NSView { override var isFlipped: Bool { true } }

/// One icon: white with a soft dark halo, so it reads on any wallpaper. It grows a little under the pointer,
/// gives under a press, and is green and larger while its screen is open.
private final class RailButton: NSButton {
    static var calm: Bool { NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }
    private static let rest = NSColor.white
    private static let open = NSColor(srgbRed: 0x35 / 255, green: 0xD0 / 255, blue: 0x84 / 255, alpha: 1)
    private static let away: CGFloat = 24
    /// Slides, fades and holds the halo; the icon inside it grows and changes colour.
    private let holder = CALayer(), glyph = CALayer(), shape = CALayer()
    private let picture: NSImage?
    private var hoverArea: NSTrackingArea?
    private var hovering = false, on = false, pressing = false

    init(symbol: String, label: String, size: CGFloat, points: CGFloat) {
        let base = NSImage(systemSymbolName: symbol, accessibilityDescription: label) ?? NSImage(systemSymbolName: "circle", accessibilityDescription: label)
        picture = base?.withSymbolConfiguration(.init(pointSize: points, weight: .medium)) ?? base
        super.init(frame: NSRect(x: 0, y: 0, width: size, height: size))
        title = ""
        isBordered = false
        setButtonType(.momentaryChange)
        toolTip = label
        setAccessibilityLabel(label)
        wantsLayer = true
        layer?.masksToBounds = false
        holder.shadowColor = NSColor.black.cgColor
        holder.shadowOpacity = 1
        holder.shadowRadius = 2
        holder.shadowOffset = .zero
        glyph.backgroundColor = RailButton.rest.cgColor
        glyph.mask = shape
        holder.addSublayer(glyph)
        layer?.addSublayer(holder)
        still {
            holder.frame = bounds
            let s = picture?.size ?? NSSize(width: points, height: points)
            glyph.bounds = CGRect(origin: .zero, size: s)
            glyph.position = CGPoint(x: bounds.midX, y: bounds.midY)
            shape.frame = glyph.bounds
        }
        drawShape()
    }
    @available(*, unavailable) required init?(coder: NSCoder) { fatalError("not used") }

    override func viewDidMoveToWindow() { super.viewDidMoveToWindow(); drawShape() }
    override func viewDidChangeBackingProperties() { super.viewDidChangeBackingProperties(); drawShape() }
    private func drawShape() {
        let scale = window?.backingScaleFactor ?? 2
        still {
            shape.contents = picture?.layerContents(forContentsScale: scale)
            shape.contentsScale = scale
            holder.contentsScale = scale
        }
    }
    private func still(_ change: () -> Void) {
        CATransaction.begin(); CATransaction.setDisableActions(true); change(); CATransaction.commit()
    }

    func setOn(_ value: Bool, animated: Bool) {
        guard value != on else { return }
        on = value
        settle(animated: animated)
    }
    /// Out of sight, a little toward the window: where the icons come from.
    func tuck() {
        holder.removeAllAnimations()
        still { holder.opacity = 0; holder.transform = CATransform3DMakeTranslation(RailButton.away, 0, 0) }
    }
    func slide(shown: Bool, delay: Double) {
        let move = shown ? CATransform3DIdentity : CATransform3DMakeTranslation(RailButton.away, 0, 0)
        guard !RailButton.calm else {
            holder.removeAllAnimations()
            still { holder.opacity = shown ? 1 : 0; holder.transform = move }
            return
        }
        spring(holder, "transform", to: NSValue(caTransform3D: move), stiffness: shown ? 150 : 260, damping: shown ? 21 : 32, delay: delay)
        spring(holder, "opacity", to: Float(shown ? 1 : 0), stiffness: shown ? 130 : 300, damping: shown ? 24 : 36, delay: delay)
    }
    private func settle(animated: Bool) {
        let size: CGFloat = (on ? 1.16 : 1) * (hovering ? 1.12 : 1) * (pressing ? 0.86 : 1)
        let scale = CATransform3DMakeScale(size, size, 1), colour = (on ? RailButton.open : RailButton.rest).cgColor
        guard animated, !RailButton.calm else {
            glyph.removeAllAnimations()
            still { glyph.transform = scale; glyph.backgroundColor = colour }
            return
        }
        spring(glyph, "transform", to: NSValue(caTransform3D: scale), stiffness: 230, damping: 19)
        spring(glyph, "backgroundColor", to: colour, stiffness: 170, damping: 27)
    }
    /// From wherever it is on screen now to the new value.
    private func spring(_ layer: CALayer, _ key: String, to value: Any, stiffness: CGFloat, damping: CGFloat, delay: Double = 0) {
        let from = (layer.presentation() ?? layer).value(forKeyPath: key)
        let move = CASpringAnimation(keyPath: key)
        move.stiffness = stiffness
        move.damping = damping
        move.fromValue = from
        move.toValue = value
        move.duration = move.settlingDuration
        move.beginTime = layer.convertTime(CACurrentMediaTime(), from: nil) + delay
        move.fillMode = .backwards
        still { layer.setValue(value, forKeyPath: key) }
        layer.add(move, forKey: "rail-" + key)
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let hoverArea { removeTrackingArea(hoverArea) }
        let area = NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self, userInfo: nil)
        addTrackingArea(area)
        hoverArea = area
    }
    override func mouseEntered(with event: NSEvent) { hovering = true; settle(animated: true) }
    override func mouseExited(with event: NSEvent) { hovering = false; settle(animated: true) }
    override func mouseDown(with event: NSEvent) {
        pressing = true; settle(animated: true)
        super.mouseDown(with: event)      // returns when the button is let go
        pressing = false; settle(animated: true)
    }
}
