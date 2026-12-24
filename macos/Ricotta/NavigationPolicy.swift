import Foundation

/// Only Ricotta's own HTTPS pages are hosted inside the app (the same rules as the iPhone app,
/// ios/Ricotta/NavigationPolicy.swift). The message channel accepts fixed words only from these pages.
enum RicottaNavigation {
    static let live = URL(string: "https://rozhzero969-hub.github.io/Ricotta/")!

    /// Debug builds only: a local Ricotta Lab to test against before a website change is live, given as a
    /// launch argument (`-RicottaDevURL http://localhost:8765/`) or the `RICOTTA_DEV_URL` environment
    /// variable. Only this Mac's own loopback addresses are accepted. Release builds always load the live site.
    static let devHome: URL? = {
        #if DEBUG
        let value = ProcessInfo.processInfo.environment["RICOTTA_DEV_URL"] ?? UserDefaults.standard.string(forKey: "RicottaDevURL")
        guard let value, let url = URL(string: value), isLoopback(url) else { return nil }
        return url
        #else
        return nil
        #endif
    }()
    static var home: URL { devHome ?? live }

    static func isLoopback(_ url: URL) -> Bool {
        ["http", "https"].contains(url.scheme?.lowercased() ?? "") &&
        ["localhost", "127.0.0.1"].contains(url.host?.lowercased() ?? "") && url.user == nil && url.password == nil
    }
    private static func isDevPage(_ url: URL) -> Bool {
        guard let dev = devHome, isLoopback(url) else { return false }
        return url.scheme?.lowercased() == dev.scheme?.lowercased() && url.host?.lowercased() == dev.host?.lowercased() && url.port == dev.port
    }

    static func isAppPage(_ url: URL) -> Bool {
        let path = url.path
        guard !path.contains("\\"), !path.split(separator: "/").contains(where: { $0 == "." || $0 == ".." }) else { return false }
        if isDevPage(url) { return true }
        return url.scheme?.lowercased() == "https" && url.host?.lowercased() == live.host &&
            url.user == nil && url.password == nil && (url.port == nil || url.port == 443) &&
            (path == "/Ricotta" || path.hasPrefix("/Ricotta/"))
    }
    /// Files the page makes itself (PDF and Excel exports) are blob: URLs of Ricotta's own origin.
    static func isAppBlob(_ url: URL) -> Bool {
        guard url.scheme == "blob", let origin = URL(string: String(url.absoluteString.dropFirst(5))) else { return false }
        if isDevPage(origin) { return true }
        return origin.scheme == "https" && origin.host == live.host && origin.user == nil &&
            origin.password == nil && (origin.port == nil || origin.port == 443)
    }
    /// Camera and microphone: only Ricotta's own page may ask.
    static func isAppOrigin(protocol scheme: String, host: String, port: Int) -> Bool {
        if let dev = devHome, scheme == dev.scheme, host == dev.host, port == (dev.port ?? 0) || (port == 0 && dev.port == nil) { return true }
        return scheme == "https" && host == live.host && (port == 0 || port == 443)
    }
    /// Links handed to the Mac's own apps: the browser, Mail, FaceTime and WhatsApp.
    static func isExternalLink(_ url: URL) -> Bool {
        ["https", "mailto", "tel", "whatsapp"].contains(url.scheme?.lowercased() ?? "")
    }
    static func isChallengeFrame(_ url: URL) -> Bool {
        ["about:blank", "about:srcdoc"].contains(url.absoluteString) ||
        (url.scheme == "https" && url.host == "challenges.cloudflare.com") || isAppPage(url)
    }
    /// Ids of Ricotta Assistant's reminders as the page sends them: plain numbers (Ricotta Assistant's message ids) or letters, digits and
    /// A phone number for a WhatsApp chat: country code and digits only.
    static func isPhone(_ text: String) -> Bool { (8...15).contains(text.utf8.count) && text.utf8.allSatisfy { (48...57).contains($0) } }
    /// A safe file name for an order: no folders, no hidden files, always one ".pdf".
    static func pdfName(_ text: String) -> String {
        var base = text.components(separatedBy: CharacterSet(charactersIn: "/:\\").union(.controlCharacters)).joined(separator: " ")
        if base.lowercased().hasSuffix(".pdf") { base = String(base.dropLast(4)) }
        base = String(base.trimmingCharacters(in: CharacterSet(charactersIn: ". ")).prefix(100))
        return (base.isEmpty ? "Order" : base) + ".pdf"
    }
    /// dashes (UUIDs), at most 64 characters. Anything else is ignored.
    static func isReminderId(_ id: String) -> Bool {
        (1...64).contains(id.utf8.count) && id.utf8.allSatisfy { ("0"..."9").contains(Character(UnicodeScalar($0))) ||
            ("a"..."z").contains(Character(UnicodeScalar($0))) || ("A"..."Z").contains(Character(UnicodeScalar($0))) || $0 == UInt8(ascii: "-") }
    }
    /// The folded sidebar's tabs as the page sends them for the floating pill: at most 16, each a view id of
    /// letters only (at most 20) and a label of at most 40 characters. Anything else drops the whole list.
    static func railTabs(_ value: Any?) -> [(id: String, label: String)]? {
        guard let list = value as? [[String: Any]], (1...16).contains(list.count) else { return nil }
        var out: [(id: String, label: String)] = []
        for item in list {
            guard let id = item["id"] as? String, let label = item["label"] as? String,
                  (1...20).contains(id.count), id.unicodeScalars.allSatisfy({ ("a"..."z").contains($0) || ("A"..."Z").contains($0) }),
                  (1...40).contains(label.count) else { return nil }
            out.append((id, label))
        }
        return out
    }
}
