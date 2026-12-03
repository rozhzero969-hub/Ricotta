import SwiftUI
import WidgetKit

/// Ricotta's desktop widgets: shortcuts into the app, and this month's report card (real numbers the app
/// writes after it loads the order history, see MonthlyReport.swift). Both use Ricotta's dark green, the
/// same as its loading screen, and switch to the system's tinted look when macOS shows widgets that way
/// (for example while another app's window is in front).
private enum Palette {
    static let top = Color(red: 0.11, green: 0.29, blue: 0.22)       // #1C4A38
    static let bottom = Color(red: 0.06, green: 0.17, blue: 0.13)    // #0F2B21
    static let accent = Color(red: 0.20, green: 0.76, blue: 0.48)    // #34C27A, the logo dot
    static let text = Color(red: 0.95, green: 0.97, blue: 0.96)      // #F2F7F4
    static let soft = Color(red: 0.95, green: 0.97, blue: 0.96).opacity(0.62)
    static let tile = Color.white.opacity(0.08)
}

private struct Backdrop: View {
    var body: some View {
        LinearGradient(colors: [Palette.top, Palette.bottom], startPoint: .top, endPoint: .bottom)
    }
}

/// The ricotta wordmark with its green dot.
private struct Wordmark: View {
    @Environment(\.widgetRenderingMode) private var mode
    var body: some View {
        HStack(alignment: .lastTextBaseline, spacing: 1) {
            Text(verbatim: "ricotta").font(.system(size: 15, weight: .heavy, design: .rounded)).tracking(-0.4)
            Circle().fill(mode == .fullColor ? Palette.accent : Color.primary).frame(width: 4.5, height: 4.5).widgetAccentable()
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: "Ricotta"))
    }
}

/// A symbol in a small rounded square of the accent colour, like the icons in System Settings.
private struct Badge: View {
    @Environment(\.widgetRenderingMode) private var mode
    let symbol: String
    var size: CGFloat = 30
    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: size * 0.48, weight: .semibold))
            .foregroundStyle(mode == .fullColor ? Palette.bottom : Color.primary)
            .frame(width: size, height: size)
            .background(mode == .fullColor ? AnyShapeStyle(Palette.accent) : AnyShapeStyle(.quaternary),
                        in: RoundedRectangle(cornerRadius: size * 0.28, style: .continuous))
            .widgetAccentable()
            .accessibilityHidden(true)
    }
}

// MARK: Shortcuts

private struct LinkEntry: TimelineEntry { let date = Date() }
private struct LinksProvider: TimelineProvider {
    func placeholder(in context: Context) -> LinkEntry { LinkEntry() }
    func getSnapshot(in context: Context, completion: @escaping (LinkEntry) -> Void) { completion(LinkEntry()) }
    // Nothing on it changes, so it is never refreshed.
    func getTimeline(in context: Context, completion: @escaping (Timeline<LinkEntry>) -> Void) {
        completion(Timeline(entries: [LinkEntry()], policy: .never))
    }
}

private struct LinksView: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var mode

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Wordmark()
            Spacer(minLength: 8)
            if family == .systemSmall {
                Badge(symbol: "basket.fill", size: 34)
                Text("Orders").font(.system(size: 17, weight: .semibold)).padding(.top, 10)
                Text("Today’s order").font(.caption).foregroundStyle(soft).padding(.top, 1)
            } else {
                HStack(spacing: 8) {
                    tile("Orders", "basket.fill", "order")
                    tile("Recipes", "book.closed.fill", "recipes")
                    tile("Ricotta Assistant", "sparkles", "assistant")
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .foregroundStyle(mode == .fullColor ? AnyShapeStyle(Palette.text) : AnyShapeStyle(.primary))
        .widgetURL(URL(string: "ricotta-mac://order"))
        .containerBackground(for: .widget) { Backdrop() }
    }

    private var soft: AnyShapeStyle { mode == .fullColor ? AnyShapeStyle(Palette.soft) : AnyShapeStyle(.secondary) }

    private func tile(_ name: LocalizedStringKey, _ symbol: String, _ route: String) -> some View {
        Link(destination: URL(string: "ricotta-mac://" + route)!) {
            VStack(alignment: .leading, spacing: 10) {
                Badge(symbol: symbol, size: 28)
                Text(name).font(.system(size: 13, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(10)
            .background(mode == .fullColor ? AnyShapeStyle(Palette.tile) : AnyShapeStyle(.quinary),
                        in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .buttonStyle(.plain)
    }
}

// MARK: Monthly report card

private struct ReportEntry: TimelineEntry {
    let date: Date
    let report: MonthlyReport?
}

private struct ReportProvider: TimelineProvider {
    func placeholder(in context: Context) -> ReportEntry { ReportEntry(date: .now, report: nil) }
    func getSnapshot(in context: Context, completion: @escaping (ReportEntry) -> Void) {
        // The widget gallery shows a sample; the desktop always shows the kitchen's own numbers.
        if context.isPreview { completion(ReportEntry(date: .now, report: .sample)) } else { completion(current()) }
    }
    /// Refreshed only when Ricotta writes new numbers (WidgetCenter), plus once when the month ends,
    /// so last month's card never stays up as this month's.
    func getTimeline(in context: Context, completion: @escaping (Timeline<ReportEntry>) -> Void) {
        let entry = current()
        let rollover = MonthlyReport.calendar.dateInterval(of: .month, for: entry.date)?.end
        let future = rollover.map { [ReportEntry(date: $0, report: nil)] } ?? []
        completion(Timeline(entries: [entry] + future, policy: .never))
    }
    private func current() -> ReportEntry {
        let report = MonthlyReport.read()
        return ReportEntry(date: .now, report: report?.isCurrent == true ? report : nil)
    }
}

private extension MonthlyReport {
    static var sample: MonthlyReport {
        let days = calendar.range(of: .day, in: .month, for: .now)?.count ?? 30
        let elapsed = min(24, days)
        let daily = (0..<days).map { $0 < elapsed ? [1, 2, 1, 2, 3, 1, 1, 0][$0 % 8] : 0 }
        return MonthlyReport(month: monthKey(.now), orders: daily.reduce(0, +), days: daily.filter { $0 > 0 }.count,
                             elapsed: elapsed, lines: 426, grade: "A", daily: daily, streak: 18)
    }
}

private struct MonthlyReportView: View {
    let entry: ReportEntry
    @Environment(\.widgetRenderingMode) private var mode

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Wordmark()
                Spacer()
                Text(entry.date.formatted(Date.FormatStyle(timeZone: MonthlyReport.calendar.timeZone).month(.wide)))
                    .font(.system(size: 13, weight: .semibold)).foregroundStyle(soft)
            }
            if let report = entry.report {
                reportBody(report).privacySensitive()
            } else {
                Spacer()
                VStack(alignment: .leading, spacing: 6) {
                    Badge(symbol: "chart.bar.fill", size: 40)
                    Text("Monthly report card").font(.system(size: 20, weight: .bold)).padding(.top, 8)
                    Text("Open Ricotta to see this month’s numbers.").font(.subheadline).foregroundStyle(soft)
                }
                Spacer()
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .foregroundStyle(mode == .fullColor ? AnyShapeStyle(Palette.text) : AnyShapeStyle(.primary))
        .containerBackground(for: .widget) { Backdrop() }
        .widgetURL(URL(string: "ricotta-mac://report"))
    }

    private var soft: AnyShapeStyle { mode == .fullColor ? AnyShapeStyle(Palette.soft) : AnyShapeStyle(.secondary) }
    private var faint: AnyShapeStyle { mode == .fullColor ? AnyShapeStyle(Palette.text.opacity(0.14)) : AnyShapeStyle(.quaternary) }

    private func reportBody(_ report: MonthlyReport) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 14) {
                Text(report.grade)
                    .font(.system(size: 30, weight: .bold, design: .rounded))
                    .foregroundStyle(mode == .fullColor ? AnyShapeStyle(Palette.bottom) : AnyShapeStyle(.primary))
                    .frame(width: 64, height: 64)
                    .background(mode == .fullColor ? AnyShapeStyle(Palette.accent) : AnyShapeStyle(.quaternary),
                                in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .widgetAccentable()
                    .accessibilityLabel(Text("Grade \(report.grade)"))
                VStack(alignment: .leading, spacing: 3) {
                    Text("Monthly report card").font(.system(size: 17, weight: .bold))
                    Text("\(report.days) of \(report.elapsed) days had orders").font(.subheadline).foregroundStyle(soft)
                }
            }
            .padding(.top, 16)
            HStack(spacing: 0) {
                metric(report.orders, "Orders")
                divider
                metric(report.days, "Days")
                divider
                metric(report.lines, "Items")
                divider
                metric(report.streak, "Streak", symbol: "flame.fill")
            }
            .padding(.vertical, 12)
            .background(mode == .fullColor ? AnyShapeStyle(Palette.tile) : AnyShapeStyle(.quinary),
                        in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .padding(.top, 16)
            Spacer(minLength: 12)
            Text("Orders each day").font(.caption.weight(.semibold)).foregroundStyle(soft).padding(.bottom, 8)
            bars(report)
            HStack {
                Text(1, format: .number)
                Spacer()
                Text(report.daily.count, format: .number)
            }
            .font(.caption2.monospacedDigit()).foregroundStyle(soft).padding(.top, 5)
            .accessibilityHidden(true)
        }
    }

    private var divider: some View { Rectangle().fill(faint).frame(width: 1, height: 28) }

    private func metric(_ n: Int, _ title: LocalizedStringKey, symbol: String? = nil) -> some View {
        VStack(spacing: 3) {
            HStack(spacing: 3) {
                if let symbol {
                    Image(systemName: symbol).font(.system(size: 11, weight: .semibold))
                        .foregroundStyle(mode == .fullColor ? AnyShapeStyle(Palette.accent) : AnyShapeStyle(.primary))
                        .accessibilityHidden(true)
                }
                Text(n, format: .number).font(.system(size: 19, weight: .bold, design: .rounded))
                    .lineLimit(1).minimumScaleFactor(0.7).monospacedDigit()
            }
            Text(title).font(.caption2.weight(.medium)).foregroundStyle(soft)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }

    private func bars(_ report: MonthlyReport) -> some View {
        let height: CGFloat = 76
        let maxCount = max(1, report.daily.max() ?? 1)
        return HStack(alignment: .bottom, spacing: 2) {
            ForEach(report.daily.indices, id: \.self) { day in
                let n = report.daily[day]
                let today = day == report.elapsed - 1
                RoundedRectangle(cornerRadius: 1.5, style: .continuous)
                    .fill(n == 0 ? faint : mode == .fullColor ? AnyShapeStyle(Palette.accent.opacity(today ? 1 : 0.6)) : AnyShapeStyle(.primary))
                    .frame(maxWidth: .infinity)
                    .frame(height: n > 0 ? 6 + (height - 6) * CGFloat(n) / CGFloat(maxCount) : 3)
            }
        }
        .frame(height: height, alignment: .bottom)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("\(report.days) of \(report.elapsed) days had orders"))
    }
}

// MARK: The widgets

struct RicottaQuickLinks: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "RicottaQuickLinks", provider: LinksProvider()) { _ in LinksView() }
            .configurationDisplayName("Ricotta shortcuts")
            .description("Open orders, recipes, or Ricotta Assistant from your desktop.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct RicottaMonthlyReport: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: MonthlyReport.kind, provider: ReportProvider()) { MonthlyReportView(entry: $0) }
            .configurationDisplayName("Monthly report card")
            .description("See how your kitchen is doing this month.")
            .supportedFamilies([.systemLarge])
    }
}

@main
struct RicottaWidgets: WidgetBundle {
    var body: some Widget {
        RicottaQuickLinks()
        RicottaMonthlyReport()
    }
}
