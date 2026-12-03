import Cocoa
import Contacts
import UniformTypeIdentifiers
import WebKit

let dataDir: URL = {
    let dir = ProcessInfo.processInfo.environment["TODO_DATA_DIR"].map { URL(fileURLWithPath: $0, isDirectory: true) }
        ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Todo", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
}()
let todosFile = dataDir.appendingPathComponent("todos.json")
let syncFile = dataDir.appendingPathComponent("sync.json")
let listsFile = dataDir.appendingPathComponent("lists.json")
let webRoot = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true)

final class SchemeHandler: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let rel = url.path == "/" ? "index.html" : String(url.path.dropFirst())
        let file = webRoot.appendingPathComponent(rel).standardizedFileURL
        let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "svg": "image/svg+xml"]
        let found = file.path.hasPrefix(webRoot.standardizedFileURL.path) ? try? Data(contentsOf: file) : nil
        let headers = ["Content-Type": found == nil ? "text/plain" : types[file.pathExtension] ?? "application/octet-stream", "Cache-Control": "no-store"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: found == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(found ?? Data("not found".utf8))
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class MenuPicker: NSObject {
    var picked: String?
    @objc func pick(_ sender: NSMenuItem) { picked = sender.representedObject as? String }

    func build(_ items: [[String: Any]], into menu: NSMenu) {
        for item in items {
            if item["separator"] as? Bool == true { menu.addItem(.separator()); continue }
            let entry = NSMenuItem(title: item["title"] as? String ?? "", action: #selector(pick(_:)), keyEquivalent: "")
            entry.target = self
            entry.representedObject = item["id"] as? String
            entry.state = item["checked"] as? Bool == true ? .on : .off
            if let sub = item["submenu"] as? [[String: Any]] {
                let submenu = NSMenu()
                build(sub, into: submenu)
                entry.submenu = submenu
                entry.action = nil
            }
            menu.addItem(entry)
        }
    }
}

final class PickerPanel: NSObject, NSWindowDelegate, NSTableViewDataSource, NSTableViewDelegate, NSSearchFieldDelegate {
    let panel = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 260, height: 440),
                        styleMask: [.titled, .closable, .resizable, .utilityWindow], backing: .buffered, defer: false)
    private let heading = NSTextField(labelWithString: "")
    private let message = NSTextField(wrappingLabelWithString: "")
    private let frequent = NSStackView()
    private let search = NSSearchField()
    private let table = NSTableView()
    private var contacts: [(name: String, phone: String, uses: Int)] = []
    private var shown: [(name: String, phone: String)] = []
    private var top: [(name: String, phone: String)] = []
    private var quiet = false
    var onPick: (String, String) -> Void = { _, _ in }
    var onClose: () -> Void = {}

    override init() {
        super.init()
        panel.title = "Dela"
        panel.isFloatingPanel = true
        panel.hidesOnDeactivate = false
        panel.becomesKeyOnlyIfNeeded = false
        panel.isReleasedWhenClosed = false
        panel.minSize = NSSize(width: 220, height: 260)
        panel.delegate = self
        heading.font = .boldSystemFont(ofSize: 13)
        message.textColor = .systemRed
        message.font = .systemFont(ofSize: 12)
        message.isHidden = true
        frequent.orientation = .vertical
        frequent.alignment = .leading
        frequent.spacing = 2
        search.placeholderString = "Sök kontakt eller skriv nummer"
        search.font = .systemFont(ofSize: 19.5)
        search.controlSize = .large
        search.delegate = self
        let column = NSTableColumn(identifier: .init("name"))
        column.resizingMask = .autoresizingMask
        table.addTableColumn(column)
        table.headerView = nil
        table.style = .plain
        table.rowHeight = 20
        table.intercellSpacing = NSSize(width: 0, height: 0)
        table.dataSource = self
        table.delegate = self
        table.target = self
        table.action = #selector(rowClicked)
        let scroll = NSScrollView()
        scroll.documentView = table
        scroll.hasVerticalScroller = true
        scroll.drawsBackground = false
        let stack = NSStackView(views: [heading, frequent, search, message, scroll])
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 8
        stack.edgeInsets = NSEdgeInsets(top: 10, left: 12, bottom: 12, right: 12)
        stack.translatesAutoresizingMaskIntoConstraints = false
        let content = NSView()
        content.addSubview(stack)
        panel.contentView = content
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            stack.topAnchor.constraint(equalTo: content.topAnchor),
            stack.bottomAnchor.constraint(equalTo: content.bottomAnchor),
            search.widthAnchor.constraint(equalTo: stack.widthAnchor, constant: -24),
            search.heightAnchor.constraint(equalToConstant: 33),
            message.widthAnchor.constraint(equalTo: stack.widthAnchor, constant: -24),
            scroll.widthAnchor.constraint(equalTo: stack.widthAnchor, constant: -24),
        ])
        scroll.setContentHuggingPriority(.defaultLow, for: .vertical)
    }

    func open(heading text: String, beside main: NSWindow) {
        heading.stringValue = text
        search.stringValue = ""
        showMessage("")
        if !panel.isVisible && !panel.setFrameUsingName("SharePicker") {
            panel.setFrameTopLeftPoint(NSPoint(x: main.frame.maxX + 8, y: main.frame.maxY))
        }
        panel.setFrameAutosaveName("SharePicker")
        panel.makeKeyAndOrderFront(nil)
        panel.makeFirstResponder(search)
        fetchContacts { [weak self] found in
            guard let self else { return }
            guard let found else { return self.showMessage("AttGöra får inte läsa kontakterna. Tillåt det i Systeminställningar, eller skriv ett nummer.") }
            self.contacts = found.map { ($0["name"] as? String ?? "", $0["phone"] as? String ?? "", $0["uses"] as? Int ?? 0) }
            self.paint()
        }
        paint()
    }

    func setHeading(_ text: String) { heading.stringValue = text }

    func showMessage(_ text: String) {
        message.stringValue = text
        message.isHidden = text.isEmpty
    }

    func close() {
        quiet = true
        panel.close()
        quiet = false
    }

    func windowWillClose(_ notification: Notification) { if !quiet { onClose() } }

    private func paint() {
        top = contacts.filter { $0.uses > 0 }.sorted { $0.uses > $1.uses }.prefix(3).map { ($0.name, $0.phone) }
        frequent.arrangedSubviews.forEach { $0.removeFromSuperview() }
        for (n, c) in top.enumerated() {
            let b = NSButton(title: c.name, target: self, action: #selector(frequentClicked(_:)))
            b.isBordered = false
            b.font = .systemFont(ofSize: 13, weight: .semibold)
            b.contentTintColor = .controlAccentColor
            b.tag = n
            frequent.addArrangedSubview(b)
        }
        frequent.isHidden = top.isEmpty
        let q = search.stringValue.trimmingCharacters(in: .whitespaces)
        let ql = q.lowercased(), qd = phoneDigits(q)
        shown = []
        if q.range(of: #"^\+?[\d\s\-()]{5,}$"#, options: .regularExpression) != nil { shown.append(("Skicka till \(q)", qd)) }
        shown += contacts.filter { ql.isEmpty || $0.name.lowercased().contains(ql) || (qd.count > 2 && phoneDigits($0.phone).contains(qd)) }
            .map { ($0.name.isEmpty ? $0.phone : $0.name, $0.phone) }
        table.reloadData()
    }

    func controlTextDidChange(_ obj: Notification) { paint() }

    func control(_ control: NSControl, textView: NSTextView, doCommandBy selector: Selector) -> Bool {
        if selector == #selector(NSResponder.insertNewline(_:)), let first = shown.first { onPick(first.phone, first.name); return true }
        if selector == #selector(NSResponder.cancelOperation(_:)) { panel.performClose(nil); return true }
        return false
    }

    func numberOfRows(in tableView: NSTableView) -> Int { shown.count }

    func tableView(_ tableView: NSTableView, viewFor tableColumn: NSTableColumn?, row: Int) -> NSView? {
        let label = NSTextField(labelWithString: shown[row].name)
        label.font = .systemFont(ofSize: 13)
        label.lineBreakMode = .byTruncatingTail
        return label
    }

    @objc private func rowClicked() {
        guard table.clickedRow >= 0 else { return }
        let c = shown[table.clickedRow]
        onPick(c.phone, c.name)
    }

    @objc private func frequentClicked(_ sender: NSButton) {
        let c = top[sender.tag]
        onPick(c.phone, c.name)
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    var window: NSWindow!
    var webView: WKWebView!
    var items: [[String: Any]] = []
    var alarmShowing = false
    lazy var picker: PickerPanel = {
        let p = PickerPanel()
        p.onPick = { [weak self] phone, name in self?.webView.evaluateJavaScript("pickerChose(\(self!.jsString(phone)), \(self!.jsString(name)))") }
        p.onClose = { [weak self] in self?.webView.evaluateJavaScript("stopSelecting(true)") }
        return p
    }()

    var version: String { Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0" }

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()
        items = (try? Data(contentsOf: todosFile)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [[String: Any]] } ?? []

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(SchemeHandler(), forURLScheme: "app")
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "native")
        config.userContentController.addUserScript(themeScript())
        webView = WKWebView(frame: .zero, configuration: config)
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground")
        if #available(macOS 13.3, *) { webView.isInspectable = true }

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 440, height: 560),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Att göra"
        window.minSize = NSSize(width: 380, height: 420)
        applyWindowTheme()
        window.tabbingMode = .disallowed
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.contentView = webView
        window.center()
        window.setFrameAutosaveName("TodoMain")
        window.makeKeyAndOrderFront(nil)
        webView.load(URLRequest(url: URL(string: "app://local/index.html")!))
        NSApp.activate(ignoringOtherApps: true)

        Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in self?.checkAlarms() }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        window.makeKeyAndOrderFront(nil)
        return true
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else { return replyHandler(nil, "bad message") }
        switch cmd {
        case "load":
            replyHandler((try? String(contentsOf: todosFile, encoding: .utf8)) ?? "[]", nil)
        case "save":
            guard let json = body["json"] as? String,
                  let parsed = try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [[String: Any]]
            else { return replyHandler(nil, "bad json") }
            items = parsed
            try? Data(json.utf8).write(to: todosFile, options: .atomic)
            replyHandler(true, nil)
        case "loadLists":
            replyHandler((try? String(contentsOf: listsFile, encoding: .utf8)) ?? "{}", nil)
        case "saveLists":
            try? Data((body["json"] as? String ?? "{}").utf8).write(to: listsFile, options: .atomic)
            replyHandler(true, nil)
        case "loadSync":
            replyHandler((try? String(contentsOf: syncFile, encoding: .utf8)) ?? "{}", nil)
        case "saveSync":
            try? Data((body["json"] as? String ?? "{}").utf8).write(to: syncFile, options: .atomic)
            replyHandler(true, nil)
        case "setTheme":
            applyTheme(body["value"] as? String ?? "")
            replyHandler(true, nil)
        case "platform":
            replyHandler("mac", nil)
        case "ready":
            replyHandler(true, nil)
        case "getScale":
            replyHandler(UserDefaults.standard.object(forKey: "textScale") as? Double ?? 1.0, nil)
        case "setScale":
            UserDefaults.standard.set(body["value"] as? Double ?? 1.0, forKey: "textScale")
            replyHandler(true, nil)
        case "version":
            replyHandler(version, nil)
        case "open":
            if let s = body["url"] as? String, let url = URL(string: s), url.scheme == "https" { NSWorkspace.shared.open(url) }
            replyHandler(true, nil)
        case "dialog":
            NSApp.activate(ignoringOtherApps: true)
            let alert = NSAlert()
            alert.messageText = body["title"] as? String ?? ""
            alert.informativeText = body["text"] as? String ?? ""
            for b in body["buttons"] as? [String] ?? ["OK"] { alert.addButton(withTitle: b) }
            replyHandler(alert.runModal().rawValue - NSApplication.ModalResponse.alertFirstButtonReturn.rawValue, nil)
        case "menu":
            let picker = MenuPicker()
            let menu = NSMenu()
            picker.build(body["items"] as? [[String: Any]] ?? [], into: menu)
            menu.popUp(positioning: nil, at: webView.convert(window.mouseLocationOutsideOfEventStream, from: nil), in: webView)
            replyHandler(picker.picked, nil)
        case "saveFile":
            NSApp.activate(ignoringOtherApps: true)
            let panel = NSSavePanel()
            panel.nameFieldStringValue = body["name"] as? String ?? "Uppgift.txt"
            panel.allowedContentTypes = [.plainText]
            panel.directoryURL = FileManager.default.urls(for: .desktopDirectory, in: .userDomainMask).first
            guard panel.runModal() == .OK, let url = panel.url else { return replyHandler(false, nil) }
            do {
                try Data((body["text"] as? String ?? "").utf8).write(to: url, options: .atomic)
                replyHandler(true, nil)
            } catch {
                replyHandler(nil, error.localizedDescription)
            }
        case "contacts":
            fetchContacts { replyHandler($0, $0 == nil ? "denied" : nil) }
        case "pickerOpen":
            picker.open(heading: body["heading"] as? String ?? "", beside: window)
            replyHandler(true, nil)
        case "pickerHeading":
            picker.setHeading(body["heading"] as? String ?? "")
            replyHandler(true, nil)
        case "pickerMessage":
            picker.showMessage(body["text"] as? String ?? "")
            replyHandler(true, nil)
        case "pickerClose":
            picker.close()
            replyHandler(true, nil)
        case "sms":
            let (result, error) = sendMessage(to: body["to"] as? String ?? "", text: body["text"] as? String ?? "")
            replyHandler(result, error)
        default:
            replyHandler(nil, "unknown command")
        }
    }

    private func sendMessage(to: String, text: String) -> (Any?, String?) {
        guard !to.isEmpty else { return (nil, "Välj en mottagare.") }
        func quoted(_ s: String) -> String {
            s.components(separatedBy: "\n").map { "\"" + $0.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"") + "\"" }
                .joined(separator: " & linefeed & ")
        }
        let source = """
        tell application "Messages"
            try
                send \(quoted(text)) to participant \(quoted(to)) of (1st account whose service type = iMessage)
            on error
                send \(quoted(text)) to participant \(quoted(to)) of (1st account whose service type = SMS)
            end try
        end tell
        """
        var error: NSDictionary?
        NSAppleScript(source: source)?.executeAndReturnError(&error)
        guard let error else { countUse(to); return ("sent", nil) }
        if error[NSAppleScript.errorNumber] as? Int == -1743 {
            return (nil, "Tillåt AttGöra att styra Meddelanden i Systeminställningar → Integritet och säkerhet → Automation.")
        }
        return (nil, "Meddelanden kunde inte skicka: \(error[NSAppleScript.errorMessage] as? String ?? "okänt fel").")
    }

    private func checkAlarms() {
        let now = Date().timeIntervalSinceReferenceDate
        guard !alarmShowing,
              let index = items.firstIndex(where: { $0["done"] as? Bool != true && ($0["alarm"] as? Double ?? .infinity) <= now }),
              let id = items[index]["id"] as? String
        else { return }
        if now - (items[index]["alarm"] as? Double ?? now) > 10 * 60 {
            items[index]["alarm"] = Double.infinity
            webView.evaluateJavaScript("todo.setAlarm(\(jsString(id)), null)")
            return
        }
        alarmShowing = true
        NSSound(named: "Glass")?.play()
        NSApp.activate(ignoringOtherApps: true)
        let alert = NSAlert()
        alert.messageText = "Alarm"
        alert.informativeText = items[index]["title"] as? String ?? ""
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Snooza 5 min")
        let snooze = alert.runModal() == .alertSecondButtonReturn
        let next: Double? = snooze ? Date().addingTimeInterval(5 * 60).timeIntervalSinceReferenceDate : nil
        if let i = items.firstIndex(where: { $0["id"] as? String == id }) { items[i]["alarm"] = next ?? .infinity }
        webView.evaluateJavaScript("todo.setAlarm(\(jsString(id)), \(next.map { String($0) } ?? "null"))")
        alarmShowing = false
    }

    private func jsString(_ s: String) -> String {
        String(data: try! JSONSerialization.data(withJSONObject: [s]), encoding: .utf8)!.dropFirst().dropLast().description
    }

    private func js(_ code: String) {
        window.makeKeyAndOrderFront(nil)
        webView.evaluateJavaScript(code)
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        sender.orderOut(nil)
        return false
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let u = navigationAction.request.url, u.scheme != "app" {
            if u.scheme == "https" { NSWorkspace.shared.open(u) }
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    @objc func newTask(_ sender: Any?) { js("todo.focusNew()") }
    @objc func biggerText(_ sender: Any?) { js("todo.scaleBy(0.1)") }
    @objc func smallerText(_ sender: Any?) { js("todo.scaleBy(-0.1)") }
    @objc func normalText(_ sender: Any?) { js("todo.resetScale()") }
    @objc func checkUpdates(_ sender: Any?) { js("todo.checkForUpdates(true)") }
    @objc func openSync(_ sender: Any?) { js("todo.openSync()") }
    @objc func showWindow(_ sender: Any?) { window.makeKeyAndOrderFront(nil) }

    private var theme: String { UserDefaults.standard.string(forKey: "theme") ?? "light" }
    private var themeItems: [NSMenuItem] = []

    private func themeScript() -> WKUserScript {
        WKUserScript(source: "document.documentElement.dataset.theme = \(jsString(theme))",
                     injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }

    private func applyWindowTheme() {
        window.appearance = NSAppearance(named: theme == "dark" ? .darkAqua : .aqua)
        window.backgroundColor = theme == "dark" ? NSColor(white: 0.118, alpha: 1)
            : theme == "mid" ? NSColor(srgbRed: 0.647, green: 0.647, blue: 0.643, alpha: 1) : .white
        window.titlebarAppearsTransparent = theme == "mid"
        for item in themeItems { item.state = item.representedObject as? String == theme ? .on : .off }
    }

    @objc func setTheme(_ sender: NSMenuItem) {
        guard let value = sender.representedObject as? String else { return }
        applyTheme(value)
    }

    private func applyTheme(_ value: String) {
        guard ["light", "mid", "dark"].contains(value) else { return }
        UserDefaults.standard.set(value, forKey: "theme")
        applyWindowTheme()
        webView.configuration.userContentController.removeAllUserScripts()
        webView.configuration.userContentController.addUserScript(themeScript())
        webView.evaluateJavaScript("document.documentElement.dataset.theme = \(jsString(value))")
    }

    private func buildMenu() {
        let main = NSMenu()
        func add(_ title: String, _ build: (NSMenu) -> Void) -> NSMenu {
            let item = NSMenuItem(); main.addItem(item)
            let menu = NSMenu(title: title); build(menu); item.submenu = menu
            return menu
        }
        _ = add("AttGöra") { m in
            m.addItem(withTitle: "Om AttGöra", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
            m.addItem(withTitle: "Sök efter uppdateringar…", action: #selector(checkUpdates(_:)), keyEquivalent: "")
            m.addItem(withTitle: "Synk…", action: #selector(openSync(_:)), keyEquivalent: "")
            m.addItem(.separator())
            m.addItem(withTitle: "Göm AttGöra", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
            m.addItem(.separator())
            m.addItem(withTitle: "Avsluta AttGöra", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        }
        _ = add("Arkiv") { m in
            m.addItem(withTitle: "Ny uppgift", action: #selector(newTask(_:)), keyEquivalent: "n")
            m.addItem(withTitle: "Stäng", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        }
        _ = add("Redigera") { m in
            m.addItem(withTitle: "Ångra", action: Selector(("undo:")), keyEquivalent: "z")
            m.addItem(withTitle: "Gör om", action: Selector(("redo:")), keyEquivalent: "Z")
            m.addItem(.separator())
            m.addItem(withTitle: "Klipp ut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
            m.addItem(withTitle: "Kopiera", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
            m.addItem(withTitle: "Klistra in", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
            m.addItem(withTitle: "Markera allt", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        }
        _ = add("Visa") { m in
            m.addItem(withTitle: "Större text", action: #selector(biggerText(_:)), keyEquivalent: "+")
            m.addItem(withTitle: "Mindre text", action: #selector(smallerText(_:)), keyEquivalent: "-")
            m.addItem(withTitle: "Normal textstorlek", action: #selector(normalText(_:)), keyEquivalent: "0")
            m.addItem(.separator())
            let looks = NSMenu(title: "Utseende")
            for (id, title) in [("light", "Ljust"), ("mid", "Mellan"), ("dark", "Mörkt")] {
                let item = looks.addItem(withTitle: title, action: #selector(setTheme(_:)), keyEquivalent: "")
                item.representedObject = id
                item.state = id == theme ? .on : .off
                themeItems.append(item)
            }
            m.addItem(withTitle: "Utseende", action: nil, keyEquivalent: "").submenu = looks
        }
        let win = add("Fönster") { m in
            m.addItem(withTitle: "Minimera", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
            m.addItem(withTitle: "Att göra", action: #selector(showWindow(_:)), keyEquivalent: "")
        }
        NSApp.windowsMenu = win
        NSApp.mainMenu = main
    }
}

func contactUses() -> [String: Int] { UserDefaults.standard.dictionary(forKey: "smsUses") as? [String: Int] ?? [:] }

func phoneDigits(_ s: String) -> String { String(s.filter { $0.isNumber || $0 == "+" }) }

func countUse(_ phone: String) {
    var uses = contactUses()
    uses[phoneDigits(phone), default: 0] += 1
    UserDefaults.standard.set(uses, forKey: "smsUses")
}

func fetchContacts(_ done: @escaping ([[String: Any]]?) -> Void) {
    let store = CNContactStore()
    store.requestAccess(for: .contacts) { granted, _ in
        guard granted else { return DispatchQueue.main.async { done(nil) } }
        DispatchQueue.global(qos: .userInitiated).async {
            let keys = [CNContactGivenNameKey, CNContactFamilyNameKey, CNContactOrganizationNameKey, CNContactPhoneNumbersKey] as [CNKeyDescriptor]
            let uses = contactUses()
            var out: [[String: Any]] = []
            try? store.enumerateContacts(with: CNContactFetchRequest(keysToFetch: keys)) { c, _ in
                let phones = c.phoneNumbers.filter { $0.label?.lowercased().contains("fax") != true }
                guard let pick = phones.first(where: { $0.label == CNLabelPhoneNumberMobile || $0.label == CNLabelPhoneNumberiPhone }) ?? phones.first else { return }
                let name = [c.givenName, c.familyName].filter { !$0.isEmpty }.joined(separator: " ")
                let phone = pick.value.stringValue
                out.append(["name": name.isEmpty ? c.organizationName : name, "phone": phone, "uses": uses[phoneDigits(phone)] ?? 0])
            }
            out.sort { ($0["name"] as! String).localizedCaseInsensitiveCompare($1["name"] as! String) == .orderedAscending }
            DispatchQueue.main.async { done(out) }
        }
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
