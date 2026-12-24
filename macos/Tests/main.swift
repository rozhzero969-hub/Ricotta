import Foundation

func expect(_ condition: @autoclosure () -> Bool, _ label: String) {
    guard condition() else { fatalError("Failed: \(label)") }
}
for value in ["https://rozhzero969-hub.github.io/Ricotta/", "https://rozhzero969-hub.github.io/Ricotta/?n=note", "https://rozhzero969-hub.github.io/Ricotta", "https://rozhzero969-hub.github.io/Ricotta/index.html"] {
    expect(RicottaNavigation.isAppPage(URL(string: value)!), "own page \(value)")
}
for value in ["http://rozhzero969-hub.github.io/Ricotta/", "https://rozhzero969-hub.github.io/Ricotta-evil/", "https://rozhzero969-hub.github.io/another-app/", "https://rozhzero969-hub.github.io.evil.example/Ricotta/", "https://evil.example/Ricotta/", "https://rozhzero969-hub.github.io/Ricotta/%2e%2e/another-app/", "file:///Ricotta/index.html", "javascript:alert(1)", "https://user:pass@rozhzero969-hub.github.io/Ricotta/", "https://rozhzero969-hub.github.io:8443/Ricotta/"] {
    expect(!RicottaNavigation.isAppPage(URL(string: value)!), "reject page \(value)")
}
expect(RicottaNavigation.isAppBlob(URL(string: "blob:https://rozhzero969-hub.github.io/123")!), "owned export")
expect(!RicottaNavigation.isAppBlob(URL(string: "blob:https://evil.example/123")!), "foreign blob")
expect(!RicottaNavigation.isExternalLink(URL(string: "file:///etc/passwd")!), "no local-file handoff")
expect(!RicottaNavigation.isExternalLink(URL(string: "javascript:alert(1)")!), "no script handoff")
expect(RicottaNavigation.isExternalLink(URL(string: "whatsapp://send?phone=123&text=test")!), "WhatsApp handoff")
expect(RicottaNavigation.isChallengeFrame(URL(string: "https://challenges.cloudflare.com/turnstile/v0/test")!), "challenge frame")
expect(RicottaNavigation.isChallengeFrame(URL(string: "about:blank")!), "blank challenge frame")
expect(RicottaNavigation.isChallengeFrame(URL(string: "about:srcdoc")!), "sandbox challenge frame")
expect(!RicottaNavigation.isChallengeFrame(URL(string: "https://evil.example")!), "foreign frame")
expect(RicottaNavigation.devHome == nil, "release-style run has no local override")
expect(RicottaNavigation.isAppOrigin(protocol: "https", host: "rozhzero969-hub.github.io", port: 0), "own origin may ask for the camera")
expect(!RicottaNavigation.isAppOrigin(protocol: "https", host: "evil.example", port: 0), "other origins may not")
expect(!RicottaNavigation.isAppOrigin(protocol: "http", host: "rozhzero969-hub.github.io", port: 0), "plain http may not")
expect(!RicottaNavigation.isAppPage(URL(string: "http://127.0.0.1:8765/")!), "no local Lab without the debug override")
expect(RicottaNavigation.railTabs([["id": "order", "label": "Order"], ["id": "itemsAdmin", "label": "Items"]])?.count == 2, "pill tabs")
expect(RicottaNavigation.railTabs([["id": "or'der", "label": "Order"]]) == nil, "pill id letters only")
expect(RicottaNavigation.railTabs([["id": "order", "label": String(repeating: "a", count: 41)]]) == nil, "pill label length")
expect(RicottaNavigation.railTabs([[String: Any]]()) == nil, "pill needs tabs")
expect(RicottaNavigation.railTabs(Array(repeating: ["id": "order", "label": "Order"], count: 17)) == nil, "pill at most 16 tabs")
expect(RicottaNavigation.railTabs("order") == nil, "pill tabs must be a list")
for id in ["1", "4821", "77918325-8ee5-49e9-b91f-e4fbf4ed7540", "rico-abc-12", String(repeating: "9", count: 64)] {
    expect(RicottaNavigation.isReminderId(id), "reminder id \(id)")
}
for id in ["", "12 3", "1;2", "a/b", "é1", "<b>", "1\n2", String(repeating: "9", count: 65)] {
    expect(!RicottaNavigation.isReminderId(id), "reject reminder id \(id)")
}
expect(RicottaNavigation.isPhone("9647501234567") && !RicottaNavigation.isPhone("+9647501234567") && !RicottaNavigation.isPhone("964&text=x") && !RicottaNavigation.isPhone("12"), "chat number is digits only")
expect(RicottaNavigation.pdfName("../../a:b.pdf") == "a b.pdf" && RicottaNavigation.pdfName("...") == "Order.pdf" && RicottaNavigation.pdfName("Zakho Dairy 2026-12-24.PDF") == "Zakho Dairy 2026-12-24.pdf", "order file name")
checkChoices()
print("PASS (Mac): Ricotta page boundaries, external schemes, export origins and Cloudflare frames")
