import AppKit

/// The Dock icons (Assets.xcassets, AppIcon-<name>), in the order the menus and Settings show them: the
/// default, then the Shayda Cosmetic, Shayda Beauty and Ricotta groups. A saved name that no longer exists
/// reads as the default.
enum AppIconChoice: String, CaseIterable {
    case ricotta
    case ricotta_cheese = "ricotta-cheese"
    case ricotta_word = "ricotta-word"
    case cosmetic_ink = "cosmetic-ink"
    case cosmetic_pearl = "cosmetic-pearl"
    case cosmetic_signature = "cosmetic-signature"
    case beauty_feather = "beauty-feather"
    case beauty_gold = "beauty-gold"
    case beauty_signature = "beauty-signature"

    var assetName: String { "AppIcon-\(rawValue)" }
    /// The group the icon is listed under (the same groups as Ricotta's Settings).
    var group: AppTheme {
        switch self {
        case .ricotta, .ricotta_cheese, .ricotta_word: .ricotta
        case .cosmetic_ink, .cosmetic_pearl, .cosmetic_signature: .cosmetic
        case .beauty_feather, .beauty_gold, .beauty_signature: .beauty
        }
    }
    var title: String {
        switch self {
        case .ricotta: String(localized: "Default Ricotta")
        case .cosmetic_ink: String(localized: "Ink")
        case .cosmetic_pearl: String(localized: "Pearl")
        case .cosmetic_signature: String(localized: "Cosmetic Signature")
        case .beauty_feather: String(localized: "Gold Feather")
        case .beauty_gold: String(localized: "Golden S")
        case .beauty_signature: String(localized: "Beauty Signature")
        case .ricotta_cheese: String(localized: "Ricotta Cheese")
        case .ricotta_word: String(localized: "Ricotta Wordmark")
        }
    }

    /// The supplied square artwork is placed on Apple's macOS icon grid, like the default icon: an 824 pt
    /// rounded square on a 1024 pt canvas with a soft drop shadow, so every choice sits in the Dock at the
    /// same size as the apps around it. Drawn once and kept.
    func dockImage() -> NSImage? {
        if let cached = Self.cache[self] { return cached }
        guard let source = NSImage(named: assetName) else { return nil }
        if self == .ricotta { Self.cache[self] = source; return source }
        let image = NSImage(size: NSSize(width: 1024, height: 1024), flipped: false) { rect in
            let tile = NSRect(x: 100, y: 112, width: 824, height: 824)
            let shape = NSBezierPath(roundedRect: tile, xRadius: 185, yRadius: 185)
            NSGraphicsContext.saveGraphicsState()
            let shadow = NSShadow()
            shadow.shadowColor = NSColor.black.withAlphaComponent(0.3)
            shadow.shadowOffset = NSSize(width: 0, height: -10)
            shadow.shadowBlurRadius = 20
            shadow.set()
            NSColor.black.setFill()
            shape.fill()
            NSGraphicsContext.restoreGraphicsState()
            NSGraphicsContext.saveGraphicsState()
            shape.addClip()
            source.draw(in: tile, from: .zero, operation: .copy, fraction: 1)
            NSGraphicsContext.restoreGraphicsState()
            // A hairline of light along the edge, as on Apple's own icons.
            NSColor.white.withAlphaComponent(0.12).setStroke()
            let edge = NSBezierPath(roundedRect: tile.insetBy(dx: 1, dy: 1), xRadius: 184, yRadius: 184)
            edge.lineWidth = 2
            edge.stroke()
            return true
        }
        Self.cache[self] = image
        return image
    }
    private static var cache: [AppIconChoice: NSImage] = [:]

    func preview(size: CGFloat) -> NSImage? {
        guard let icon = dockImage() else { return nil }
        return NSImage(size: NSSize(width: size, height: size), flipped: false) { rect in
            icon.draw(in: rect, from: .zero, operation: .sourceOver, fraction: 1)
            return true
        }
    }
}

/// The page's colour themes (style.css, html.theme-<name>), chosen here or in Ricotta's Settings.
/// Raw values match the web theme classes.
enum AppTheme: String, CaseIterable {
    case ricotta, cosmetic, beauty, glass, blue
    var title: String {
        switch self {
        case .ricotta: String(localized: "Ricotta")
        case .cosmetic: String(localized: "Shayda Cosmetic")
        case .beauty: String(localized: "Shayda Beauty")
        case .glass: String(localized: "Glass")
        case .blue: String(localized: "Deep Blue")
        }
    }
    var colors: (NSColor, NSColor?) {
        switch self {
        case .ricotta: (Self.rgb(0x135B43), Self.rgb(0xF6F2DC))
        case .cosmetic: (Self.rgb(0x28282E), Self.rgb(0xF4F4F8))
        case .beauty: (Self.rgb(0x285045), Self.rgb(0xE5BF5B))
        case .glass: (Self.rgb(0x6C5CE7), Self.rgb(0xEFEDFB))
        case .blue: (Self.rgb(0x1951FC), Self.rgb(0xCBE9FD))
        }
    }
    private static func rgb(_ hex: Int) -> NSColor {
        NSColor(srgbRed: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1)
    }
    var swatch: NSImage {
        NSImage(size: NSSize(width: 14, height: 14), flipped: false) { rect in
            let circle = NSBezierPath(ovalIn: rect.insetBy(dx: 0.5, dy: 0.5))
            self.colors.0.setFill()
            circle.fill()
            if let second = self.colors.1 {
                NSGraphicsContext.saveGraphicsState()
                circle.addClip()
                let half = NSBezierPath()
                half.move(to: NSPoint(x: rect.maxX, y: rect.maxY))
                half.line(to: NSPoint(x: rect.maxX, y: rect.minY))
                half.line(to: NSPoint(x: rect.minX, y: rect.minY))
                half.close()
                second.setFill()
                half.fill()
                NSGraphicsContext.restoreGraphicsState()
            }
            return true
        }
    }
}
