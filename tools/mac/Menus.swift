import AppKit
import WebKit

extension Studio {
    func installMenus() {
        let bar = NSMenu()
        func group(_ title: String) -> NSMenu {
            let menu = NSMenu(title: title)
            bar.addItem(withTitle: title, action: nil, keyEquivalent: "").submenu = menu
            return menu
        }
        let main = group("博客创作台")
        main.addItem(withTitle: "隐藏博客创作台", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        main.addItem(withTitle: "退出博客创作台", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let file = group("文章")
        for (title, key, command) in [("新建文章","n","new"), ("保存到本地","s","save"),
                                      ("预览文章","p","preview"), ("专注写作","F","focus"),
                                      ("所有文章","1","back"), ("搜索文章","k","search")] {
            let item = file.addItem(withTitle: title, action: #selector(commandSelected(_:)), keyEquivalent: key)
            item.target = self
            item.representedObject = command
        }
        file.addItem(.separator())
        file.addItem(withTitle: "在访达中显示文章目录", action: #selector(revealPosts), keyEquivalent: "").target = self
        file.addItem(withTitle: "在访达中显示项目", action: #selector(revealProject), keyEquivalent: "").target = self
        file.addItem(withTitle: "关闭窗口", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let edit = group("编辑")
        for (title, key, action) in [("撤销","z","undo:"), ("重做","Z","redo:"), ("剪切","x","cut:"),
                                     ("复制","c","copy:"), ("粘贴","v","paste:"), ("全选","a","selectAll:")] {
            edit.addItem(withTitle: title, action: NSSelectorFromString(action), keyEquivalent: key)
        }
        let windows = group("窗口")
        windows.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: "预览博客首页", action: #selector(home), keyEquivalent: "2").target = self
        NSApp.windowsMenu = windows
        NSApp.mainMenu = bar
    }

    @objc func home() { showPreview(URL(string: "http://127.0.0.1:\(Installation.blog)/")!) }

    @objc func revealProject() { NSWorkspace.shared.open(project) }

    @objc func revealPosts() {
        NSWorkspace.shared.open(project.appendingPathComponent("src/content/posts"))
    }

    @objc func commandSelected(_ item: NSMenuItem) {
        guard ready, let command = item.representedObject as? String else { return }
        window.makeKeyAndOrderFront(nil)
        editor.evaluateJavaScript("window.inkCommand('\(command)')")
    }
}
