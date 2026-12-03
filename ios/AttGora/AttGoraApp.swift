import Contacts
import MessageUI
import SwiftUI
import UIKit
import UserNotifications
import WebKit

let dataDir: URL = {
    let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("AttGora", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
}()
let todosFile = dataDir.appendingPathComponent("todos.json")
let syncFile = dataDir.appendingPathComponent("sync.json")
let listsFile = dataDir.appendingPathComponent("lists.json")
let webRoot = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true)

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

@main
struct AttGoraApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            WebView().ignoresSafeArea(.container, edges: .all)
        }
    }
}

struct WebView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> WebController { WebController() }
    func updateUIViewController(_ controller: WebController, context: Context) {}
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        let snooze = UNNotificationAction(identifier: "snooze", title: "Snooza 5 min")
        center.setNotificationCategories([UNNotificationCategory(identifier: "alarm", actions: [snooze], intentIdentifiers: [])])
        return true
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list, .sound])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        let id = response.notification.request.identifier
        let next: Double? = response.actionIdentifier == "snooze" ? Date().addingTimeInterval(5 * 60).timeIntervalSinceReferenceDate : nil
        WebController.setAlarm(id, next)
        completionHandler()
    }
}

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

final class WebController: UIViewController, WKScriptMessageHandlerWithReply, WKNavigationDelegate, MFMessageComposeViewControllerDelegate {
    private static weak var current: WebController?
    private static var pendingAlarms: [(String, Double?)] = []

    private var webView: WKWebView!
    private var ready = false
    private var smsReply: ((Any?, String?) -> Void)?

    static func setAlarm(_ id: String, _ at: Double?) {
        if let c = current, c.ready { c.sendAlarm(id, at) } else { pendingAlarms.append((id, at)) }
    }

    private var theme: String {
        UserDefaults.standard.string(forKey: "theme") ?? (traitCollection.userInterfaceStyle == .dark ? "dark" : "light")
    }

    private func applyTheme() {
        let saved = UserDefaults.standard.string(forKey: "theme")
        view.window?.overrideUserInterfaceStyle = saved == nil ? .unspecified : saved == "dark" ? .dark : .light
        let background: UIColor = theme == "dark" ? UIColor(white: 0.118, alpha: 1)
            : theme == "mid" ? UIColor(red: 0.647, green: 0.647, blue: 0.643, alpha: 1) : .white
        view.backgroundColor = background
        webView.backgroundColor = background
        webView.evaluateJavaScript("document.documentElement.dataset.theme = '\(theme)'")
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        applyTheme()
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        WebController.current = self
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(SchemeHandler(), forURLScheme: "app")
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "native")
        config.userContentController.addUserScript(WKUserScript(
            source: "document.documentElement.dataset.theme = '\(theme)'", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = .systemBackground
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        #endif
        view.backgroundColor = .systemBackground
        view.addSubview(webView)
        webView.load(URLRequest(url: URL(string: "app://local/index.html")!))

        registerForTraitChanges([UITraitUserInterfaceStyle.self]) { (self: WebController, _) in
            self.applyTheme()
        }
    }

    private func sendAlarm(_ id: String, _ at: Double?) {
        webView.evaluateJavaScript("todo.setAlarm(\(jsString(id)), \(at.map { String($0) } ?? "null"))")
    }

    private func jsString(_ s: String) -> String {
        String(data: try! JSONSerialization.data(withJSONObject: [s]), encoding: .utf8)!.dropFirst().dropLast().description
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
            try? Data(json.utf8).write(to: todosFile, options: .atomic)
            scheduleAlarms(parsed)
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
            if let value = body["value"] as? String, ["light", "mid", "dark"].contains(value) {
                UserDefaults.standard.set(value, forKey: "theme")
                applyTheme()
            }
            replyHandler(true, nil)
        case "platform":
            replyHandler("ios", nil)
        case "ready":
            ready = true
            let pending = WebController.pendingAlarms
            WebController.pendingAlarms = []
            for (id, at) in pending { sendAlarm(id, at) }
            replyHandler(true, nil)
        case "getScale":
            replyHandler(UserDefaults.standard.object(forKey: "textScale") as? Double ?? 1.0, nil)
        case "setScale":
            UserDefaults.standard.set(body["value"] as? Double ?? 1.0, forKey: "textScale")
            replyHandler(true, nil)
        case "version":
            replyHandler(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "", nil)
        case "open":
            if let s = body["url"] as? String, let url = URL(string: s), url.scheme == "https" { UIApplication.shared.open(url) }
            replyHandler(true, nil)
        case "dialog":
            let alert = UIAlertController(title: body["title"] as? String, message: body["text"] as? String, preferredStyle: .alert)
            for (n, b) in (body["buttons"] as? [String] ?? ["OK"]).enumerated() {
                alert.addAction(UIAlertAction(title: b, style: .default) { _ in replyHandler(n, nil) })
            }
            present(alert, animated: true)
        case "menu":
            let sheet = UIAlertController(title: nil, message: nil, preferredStyle: .actionSheet)
            for (id, title) in flatten(body["items"] as? [[String: Any]] ?? []) {
                sheet.addAction(UIAlertAction(title: title, style: id == "delete" ? .destructive : .default) { _ in replyHandler(id, nil) })
            }
            sheet.addAction(UIAlertAction(title: "Avbryt", style: .cancel) { _ in replyHandler(nil, nil) })
            sheet.popoverPresentationController?.sourceView = view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            present(sheet, animated: true)
        case "saveFile":
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(body["name"] as? String ?? "Uppgift.txt")
            do {
                try Data((body["text"] as? String ?? "").utf8).write(to: url, options: .atomic)
            } catch {
                return replyHandler(nil, error.localizedDescription)
            }
            let share = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            share.completionWithItemsHandler = { _, completed, _, _ in replyHandler(completed, nil) }
            share.popoverPresentationController?.sourceView = view
            share.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            present(share, animated: true)
        case "contacts":
            fetchContacts { replyHandler($0, $0 == nil ? "denied" : nil) }
        case "sms":
            guard MFMessageComposeViewController.canSendText() else { return replyHandler(nil, "Den här enheten kan inte skicka meddelanden.") }
            let compose = MFMessageComposeViewController()
            if let to = body["to"] as? String, !to.isEmpty { compose.recipients = [to] }
            compose.body = body["text"] as? String
            compose.messageComposeDelegate = self
            smsReply = replyHandler
            present(compose, animated: true)
        default:
            replyHandler(nil, "unknown command")
        }
    }

    func messageComposeViewController(_ controller: MFMessageComposeViewController, didFinishWith result: MessageComposeResult) {
        controller.dismiss(animated: true)
        if result == .sent, let to = controller.recipients?.first { countUse(to) }
        smsReply?(result == .sent ? "sent" : result == .cancelled ? "cancelled" : "failed", nil)
        smsReply = nil
    }

    private func flatten(_ items: [[String: Any]], parent: String = "") -> [(String, String)] {
        items.flatMap { item -> [(String, String)] in
            let title = item["title"] as? String ?? ""
            if let sub = item["submenu"] as? [[String: Any]] { return flatten(sub, parent: title) }
            guard let id = item["id"] as? String else { return [] }
            let full = parent.isEmpty ? title : "\(parent): \(title)"
            return [(id, item["checked"] as? Bool == true ? full + " ✓" : full)]
        }
    }

    private func scheduleAlarms(_ items: [[String: Any]]) {
        let center = UNUserNotificationCenter.current()
        center.removeAllPendingNotificationRequests()
        let now = Date().timeIntervalSinceReferenceDate
        let upcoming = items.compactMap { item -> (String, String, Double)? in
            guard item["done"] as? Bool != true, let id = item["id"] as? String, let at = item["alarm"] as? Double, at > now else { return nil }
            return (id, item["title"] as? String ?? "", at)
        }.sorted { $0.2 < $1.2 }.prefix(60)
        guard !upcoming.isEmpty else { return }
        center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
            guard granted else { return }
            for (id, title, at) in upcoming {
                let content = UNMutableNotificationContent()
                content.title = "Alarm"
                content.body = title
                content.sound = .default
                content.categoryIdentifier = "alarm"
                let trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(1, at - Date().timeIntervalSinceReferenceDate), repeats: false)
                center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
            }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let u = navigationAction.request.url, u.scheme != "app" {
            if u.scheme == "https" { UIApplication.shared.open(u) }
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        ready = false
        webView.reload()
    }
}
