import AppKit

/// Only these theme and icon names reach the page or the Dock; they match sounds.js (MAC_THEMES, MAC_ICONS).
func checkChoices() {
    expect(AppTheme.allCases.map(\.rawValue) == ["ricotta", "cosmetic", "beauty", "glass", "blue"], "the five themes")
    for old in ["graphite", "ocean", "rose", "sand", "midnight", "discord", "", "<b>"] { expect(AppTheme(rawValue: old) == nil, "no theme \(old)") }
    let icons = ["ricotta", "ricotta-cheese", "ricotta-word", "cosmetic-ink", "cosmetic-pearl", "cosmetic-signature", "beauty-feather", "beauty-gold", "beauty-signature"]
    expect(AppIconChoice.allCases.map(\.rawValue) == icons, "default and the eight supplied icons")
    for old in ["ricotta-mark", "green", "halloween", "christmas", "discord", "google", "pink", "cream", "forest", "wordmark", "slip", "wedge", "bag", "glass", "dark", "evil"] { expect(AppIconChoice(rawValue: old) == nil, "no icon \(old)") }
    for icon in AppIconChoice.allCases {
        let set = URL(fileURLWithPath: "macos/Ricotta/Assets.xcassets/\(icon.assetName).imageset/\(icon.assetName)@2x.png")
        expect(FileManager.default.fileExists(atPath: set.path), "artwork for \(icon.rawValue)")
        expect(FileManager.default.fileExists(atPath: "mac-icons/\(icon.rawValue).png"), "website preview for \(icon.rawValue)")
    }
    let sounds = (try? String(contentsOfFile: "sounds.js", encoding: .utf8)) ?? ""
    expect(sounds.contains("const MAC_THEMES = ['ricotta','cosmetic','beauty','glass','blue'];"), "same theme names in the web app")
    for icon in icons { expect(sounds.contains("'" + icon + "'"), "web support for " + icon) }
    // The View menu and Settings list the icons in the same groups and order.
    let groups = AppTheme.allCases.map { theme in AppIconChoice.allCases.filter { $0.group == theme }.map { "'\($0.rawValue)'" }.joined(separator: ",") }.filter { !$0.isEmpty }
    expect(sounds.contains("const MAC_ICON_GROUPS = [[" + groups.joined(separator: "],[") + "]];"), "same icon groups in the web app")
    print("PASS (Mac): five themes and nine bundled icons")
}
