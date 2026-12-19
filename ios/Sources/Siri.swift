import Foundation
import AppIntents

/// Books you've played in the app, newest first. Siri learns their names from this list.
final class RecentBooks {
    static let shared = RecentBooks()
    struct Book: Codable, Equatable { var title: String; var href: String; var at: Date }

    private let key = "nd.recentBooks"
    private(set) var books: [Book] = []

    private init() {
        if let data = UserDefaults.standard.data(forKey: key),
           let list = try? JSONDecoder().decode([Book].self, from: data) { books = list }
    }

    /// Called with each state the page reports while something is playing.
    func saw(title: String, href: String) {
        let t = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty, href.hasPrefix("https://") else { return }
        let wasFirst = books.first?.href == href && books.first?.title == t
        let known = Set(books.map { $0.title })
        books.removeAll { $0.href == href }
        books.insert(Book(title: t, href: href, at: Date()), at: 0)
        if books.count > 25 { books = Array(books.prefix(25)) }
        if wasFirst, let last = lastSave, Date().timeIntervalSince(last) < 300 { return }
        save()
        if !known.contains(t) { if #available(iOS 16.0, *) { NuttyShortcuts.updateAppShortcutParameters() } }
    }

    private var lastSave: Date?
    private func save() {
        lastSave = Date()
        if let data = try? JSONEncoder().encode(books) { UserDefaults.standard.set(data, forKey: key) }
    }

    /// Best match for what was said: exact, then contains, then most shared words.
    func find(_ said: String) -> Book? {
        let s = RecentBooks.norm(said)
        guard !s.isEmpty else { return nil }
        if let b = books.first(where: { RecentBooks.norm($0.title) == s }) { return b }
        if let b = books.first(where: { RecentBooks.norm($0.title).contains(s) || s.contains(RecentBooks.norm($0.title)) }) { return b }
        let words = Set(s.split(separator: " "))
        let scored = books.map { b -> (Book, Int) in
            (b, Set(RecentBooks.norm(b.title).split(separator: " ")).intersection(words).count)
        }.filter { $0.1 > 0 }.sorted { $0.1 > $1.1 }
        return scored.first?.0
    }

    static func norm(_ s: String) -> String {
        s.lowercased().components(separatedBy: CharacterSet.alphanumerics.inverted).filter { !$0.isEmpty }.joined(separator: " ")
    }
}

@available(iOS 16.0, *)
struct BookEntity: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Audiobook"
    static var defaultQuery = BookQuery()
    var id: String
    var title: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)") }

    init(_ b: RecentBooks.Book) { id = b.href; title = b.title }
}

@available(iOS 16.0, *)
struct BookQuery: EntityStringQuery {
    func entities(for identifiers: [String]) async throws -> [BookEntity] {
        RecentBooks.shared.books.filter { identifiers.contains($0.href) }.map(BookEntity.init)
    }
    func entities(matching string: String) async throws -> [BookEntity] {
        let s = RecentBooks.norm(string)
        let hits = RecentBooks.shared.books.filter { RecentBooks.norm($0.title).contains(s) }
        if !hits.isEmpty { return hits.map(BookEntity.init) }
        return RecentBooks.shared.find(string).map { [BookEntity($0)] } ?? []
    }
    func suggestedEntities() async throws -> [BookEntity] {
        RecentBooks.shared.books.map(BookEntity.init)
    }
}

@available(iOS 16.0, *)
struct PlayBookIntent: AppIntent {
    static var title: LocalizedStringResource = "Play an audiobook"
    static var description = IntentDescription("Opens Nutty and continues the book where you left off.")
    static var openAppWhenRun: Bool = true

    @Parameter(title: "Book")
    var book: BookEntity

    @MainActor
    func perform() async throws -> some IntentResult {
        NowPlaying.shared.siriPlay(href: book.id, title: book.title)
        return .result()
    }
}

@available(iOS 16.0, *)
struct ResumeIntent: AppIntent {
    static var title: LocalizedStringResource = "Resume listening"
    static var description = IntentDescription("Opens Nutty and continues the last book you were playing.")
    static var openAppWhenRun: Bool = true

    @MainActor
    func perform() async throws -> some IntentResult {
        let last = RecentBooks.shared.books.first
        NowPlaying.shared.siriPlay(href: last?.href ?? "", title: last?.title ?? "")
        return .result()
    }
}

@available(iOS 16.0, *)
struct NuttyShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: PlayBookIntent(), phrases: [
            "Play \(\.$book) in \(.applicationName)",
            "Listen to \(\.$book) in \(.applicationName)",
            "Resume \(\.$book) in \(.applicationName)",
            "Continue \(\.$book) in \(.applicationName)",
        ])
        AppShortcut(intent: ResumeIntent(), phrases: [
            "Resume \(.applicationName)",
            "Continue \(.applicationName)",
            "Play \(.applicationName)",
            "Continue listening in \(.applicationName)",
            "Resume my book in \(.applicationName)",
        ])
    }
}
