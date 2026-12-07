import Foundation

/// Only Ricotta's own HTTPS pages are hosted inside the app. The native bridge accepts only fixed haptic/appearance messages from these pages.
enum RicottaNavigation {
    static let live = URL(string: "https://rozhzero969-hub.github.io/Ricotta/")!
    #if DEBUG
    /// Debug builds only: Xcode can show a local Ricotta Lab (sample data, nothing reaches the kitchen)
    /// instead of the live site, to look at a design before it is released. Launch with the argument
    /// `-RicottaPreviewURL http://localhost:8771/`; only this Mac's own addresses are accepted.
    static let preview: URL? = UserDefaults.standard.string(forKey: "RicottaPreviewURL").flatMap(URL.init(string:)).flatMap {
        ["http", "https"].contains($0.scheme?.lowercased() ?? "") && ["localhost", "127.0.0.1"].contains($0.host?.lowercased() ?? "") ? $0 : nil
    }
    static var home: URL { preview ?? live }
    private static func isPreviewPage(_ url: URL) -> Bool {
        guard let preview else { return false }
        return url.scheme?.lowercased() == preview.scheme?.lowercased() && url.host?.lowercased() == preview.host?.lowercased() && url.port == preview.port
    }
    #else
    static let home = live
    private static func isPreviewPage(_ url: URL) -> Bool { false }
    #endif
    static func isAppPage(_ url: URL) -> Bool {
        if isPreviewPage(url) { return true }
        let path = url.path
        guard !path.contains("\\"), !path.split(separator: "/").contains(where: { $0 == "." || $0 == ".." }) else { return false }
        return url.scheme?.lowercased() == "https" && url.host?.lowercased() == live.host &&
        url.user == nil && url.password == nil && (url.port == nil || url.port == 443) &&
        (url.path == "/Ricotta" || url.path.hasPrefix("/Ricotta/"))
    }
    static func isAppBlob(_ url: URL) -> Bool {
        guard url.scheme == "blob", let origin = URL(string: String(url.absoluteString.dropFirst(5))) else { return false }
        if isPreviewPage(origin) { return true }
        return origin.scheme == "https" && origin.host == live.host && origin.user == nil &&
            origin.password == nil && (origin.port == nil || origin.port == 443)
    }
    static func isExternalLink(_ url: URL) -> Bool {
        ["https", "mailto", "tel", "whatsapp"].contains(url.scheme?.lowercased() ?? "")
    }
    static func isChallengeFrame(_ url: URL) -> Bool {
        ["about:blank", "about:srcdoc"].contains(url.absoluteString) ||
        (url.scheme == "https" && url.host == "challenges.cloudflare.com") || isAppPage(url)
    }
}
