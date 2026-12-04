# Ricotta for Mac

A small AppKit/WebKit app around the published website, `https://rozhzero969-hub.github.io/Ricotta/`, for macOS 14 or later.
Website releases appear here automatically. There are no API secrets or database credentials in the project.

## Open, build and install

Open `RicottaMac.xcodeproj` in Xcode, choose the **Ricotta** scheme and **My Mac**, then press **Command-R**.

From Terminal (no paid developer account needed; the app is signed "ad hoc" so it runs on this Mac):

```sh
cd macos
xcodebuild -project RicottaMac.xcodeproj -scheme Ricotta -configuration Release -derivedDataPath ~/Library/Developer/RicottaMacBuild build
mkdir -p ~/Applications
rm -rf ~/Applications/Ricotta.app
cp -R ~/Library/Developer/RicottaMacBuild/Build/Products/Release/Ricotta.app ~/Applications/
open ~/Applications/Ricotta.app
```

Keep `-derivedDataPath` outside the repository (as above): build output must never be committed. `.gitignore` also
ignores `macos/build/`, `ios/build/`, `DerivedData/`, `xcuserdata/` and `*.xcuserstate`.

To build without any signing, add `CODE_SIGNING_ALLOWED=NO` (the app then runs without its sandbox).

### First run on another Mac

An ad hoc signed app copied to another Mac (by AirDrop, a USB stick or a download) is stopped by Gatekeeper the
first time. In Finder, **right-click Ricotta > Open**, then click **Open** in the dialog. On recent macOS versions,
if there is no Open button: try to open it once, then go to **System Settings > Privacy & Security** and click
**Open Anyway**. This is needed only once. A build made on the same Mac opens normally.

## What it does

- **See-through window.** The window's background is the Mac's blurred window material (`NSVisualEffectView`,
  behind-window blending), and the page is drawn with a transparent background. While the page loads, the window is
  see-through with the Ricotta icon in the middle.
- **Always See-Through** (View menu, Option-Command-T, and in Ricotta's Settings > Look). Off by default: see-through
  only while loading, then solid like the website. On: the page background and the sidebar stay see-through; cards,
  lists, sheets and buttons stay solid. Only the person's own choice is ever saved, so a choice made before the default
  changed is kept. The floating sidebar keeps a clear center and a subtle glass edge when
  enabled; turning it off restores the regular frosted pill.
- **Theme**: Ricotta (the app's normal green look, the default), Shayda Cosmetic or Shayda Beauty, from View > Theme
  or Ricotta's Settings > Look > Theme and app icon. The choice stays on this Mac; browsers, phones and the iPhone app
  always use the Ricotta look.
- **App icon**: the default Ricotta icon or one of nine others, in three groups (Ricotta, Shayda Cosmetic, Shayda
  Beauty) in both View > App Icon and Settings. Each is drawn on Apple's icon grid so it sits in the Dock at the same
  size as other apps. Only the running app's Dock icon changes (changing the app bundle would break its signature).
- **Loading**: the see-through window with the chosen icon in the middle, which settles in once; a small spinner joins
  it only if loading takes longer than a moment. Nothing moves with Reduce Motion. If macOS ends the page's process,
  Ricotta loads again by itself once.
- **Desktop widgets** (in the widget gallery): **Ricotta shortcuts** (small: Orders; medium: Orders, Recipes, Rico)
  and **Monthly report card** (large: this month's grade, orders, days, items, streak and orders per day). The report
  card shows the kitchen's real numbers, written by the app each time it loads the order history, and is refreshed
  only then and when the month ends. The widgets only open the app; the app's normal sign-in still applies.
- **Touch ID** (optional): after signing in with your PIN, turn on **Ricotta > Unlock with Touch ID** (shown only on a
  Mac with Touch ID). On launch the app asks for your fingerprint before it opens the page. **Use PIN** removes this
  Mac app's saved session and opens the sign-in. Ricotta never stores the PIN or fingerprint, and Touch ID does not
  extend the server session. It is a lock on this app, not encryption: someone signed in to your Mac account could
  still turn it off.
- **Rico reminders**: Rico > Scheduled > Turn on notifications, then allow alerts in macOS. The banners (with Rico's
  own chime) come while Ricotta is running, also with its window closed; clicking one opens Rico. When Ricotta is quit
  there are none: web push does not work inside a WKWebView app on macOS, and native push would need Apple's push
  service with a paid developer account, so the website in Safari or Chrome (or the iPhone app) stays the way to get
  reminders then.
- **Watch Rico**: the floating viewer of Rico's browser reads frames from the Rico helper on this Mac
  (127.0.0.1:17692) through a fixed native bridge: only `/ready` and `/frame` with a valid ticket, no redirects,
  read off the main thread.
- No App Store or notarised build: there is no paid developer account.

## Testing against a local Lab

Debug builds only: point the app at a local Ricotta Lab before a website change is live. Release builds always load the
live site.

```sh
sh lab/build.sh
python3 -m http.server 8765 --directory lab/dist
xcodebuild -project macos/RicottaMac.xcodeproj -scheme Ricotta -configuration Debug -derivedDataPath ~/Library/Developer/RicottaMacBuild build
open ~/Library/Developer/RicottaMacBuild/Build/Products/Debug/Ricotta.app --args -RicottaDevURL http://127.0.0.1:8765/
```

Only `localhost` and `127.0.0.1` are accepted. Web Inspector is on in Debug builds only.

Navigation, theme and icon tests, from the repository root:

```sh
xcrun swiftc macos/Ricotta/NavigationPolicy.swift macos/Ricotta/Choices.swift macos/Tests/theme-icon-tests.swift macos/Tests/main.swift -o /tmp/ricotta-mac-navigation-tests
/tmp/ricotta-mac-navigation-tests
```
