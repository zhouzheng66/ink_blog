import AppKit
import WebKit

let studioURL = URL(string: "http://127.0.0.1:\(Installation.studio)/")!
let project = Installation.project

@MainActor
final class Studio: NSObject, NSApplicationDelegate, NSWindowDelegate {
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1150, height: 790),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
    let editor = WKWebView()
    var preview: NSWindow?
    private var service: BundledService?
    var checking = false
    var ready = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        installMenus()
        window.title = "博客创作台"
        window.minSize = NSSize(width: 720, height: 540)
        window.center()
        window.setFrameAutosaveName("Studio")
        window.delegate = self
        window.isReleasedWhenClosed = false
        editor.navigationDelegate = self
        editor.uiDelegate = self
        editor.configuration.userContentController.add(self, name: "preview")
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        start()
    }

    func start() {
        ready = false
        let label = NSTextField(labelWithString: "正在打开本地创作台…")
        label.alignment = .center
        let stack = NSStackView(views: [label])
        stack.orientation = .vertical
        stack.alignment = .centerX
        stack.distribution = .gravityAreas
        window.contentView = stack
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/bin/zsh")
        if Installation.bundled {
            label.stringValue = "正在准备创作台，首次打开需要解压运行环境…"
            task.arguments = ["-f", Installation.resources.appendingPathComponent("prepare.zsh").path, project.path]
        } else {
            task.arguments = ["-f", project.appendingPathComponent("tools/launcher/open.zsh").path]
        }
        let pipe = Pipe()
        task.standardError = pipe
        task.terminationHandler = { process in
            let message = String(decoding: pipe.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
            DispatchQueue.main.async {
                if process.terminationStatus != 0 { self.failed(message) }
                else if Installation.bundled { self.startBundled() }
                else { self.editor.load(URLRequest(url: studioURL)) }
            }
        }
        do { try task.run() } catch { failed(error.localizedDescription) }
    }

    private func startBundled() {
        let instance = BundledService()
        service = instance
        Task { @MainActor in
            do {
                try instance.start()
                try await instance.waitUntilReady()
                guard service === instance else { return }
                editor.load(URLRequest(url: studioURL))
            } catch {
                if service === instance { failed(error.localizedDescription) }
            }
        }
    }

    func applicationWillTerminate(_ notification: Notification) { service?.stop() }

    func failed(_ message: String) {
        service?.stop()
        service = nil
        let alert = NSAlert()
        alert.messageText = "无法打开创作台"
        alert.informativeText = Installation.bundled ? message : message + "\n请确认应用位于博客项目根目录，且已允许访问文稿。"
        alert.addButton(withTitle: "重试")
        alert.addButton(withTitle: "退出")
        if alert.runModal() == .alertFirstButtonReturn { start() }
        else { NSApp.terminate(nil) }
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if sender === window { NSApp.terminate(nil); return false }
        return true
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard ready else { return .terminateNow }
        guard !checking else { return .terminateCancel }
        checking = true
        editor.evaluateJavaScript("window.inkState?.()") { value, _ in
            let state = value as? String
            var quit = state == "clean"
            if !quit {
                let alert = NSAlert()
                if state == "busy" {
                    alert.messageText = "操作进行中，请稍后再退出"
                    alert.addButton(withTitle: "知道了")
                    alert.runModal()
                } else {
                    alert.messageText = state == "dirty" ? "有未保存的修改" : "无法确认修改是否已保存"
                    alert.informativeText = "退出将丢失未保存的内容。"
                    alert.addButton(withTitle: "继续编辑")
                    alert.addButton(withTitle: "放弃并退出")
                    quit = alert.runModal() == .alertSecondButtonReturn
                }
            }
            self.checking = false
            sender.reply(toApplicationShouldTerminate: quit)
        }
        return .terminateLater
    }
}

UpdateHost.select()
let app = NSApplication.shared
let studio = Studio()
app.setActivationPolicy(.regular)
app.delegate = studio
app.run()
