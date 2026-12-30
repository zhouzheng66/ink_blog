import Foundation

// 独立版的只读资源随应用移动。项目与稿件留在用户目录，两个版本共用。
enum Installation {
    static let bundled = Bundle.main.object(forInfoDictionaryKey: "InkBundled") as? Bool == true
    // 由原项目包迁移的本机入口可沿用 4322，后续原生窗口也读取同一个入口的标记。
    static let offset = bundled && !FileManager.default.fileExists(
        atPath: resources.appendingPathComponent("InkStandardPorts").path
    ) ? 10000 : 0
    static let blog = 4321 + offset
    static let studio = 4322 + offset
    static let preview = 4334 + offset
    static let wall = 4335 + offset
    static let resources = UpdateHost.resources
    static let project: URL = {
        if !bundled { return Bundle.main.bundleURL.deletingLastPathComponent() }
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return support.appendingPathComponent("InkBlog/Desktop", isDirectory: true)
    }()
}

// 仅管理此应用启动的服务。父进程退出或异常终止时，管道关闭也会让 Node 退出。
@MainActor
final class BundledService {
    let child = Process()
    private let control = Pipe()
    private let log = Installation.project.appendingPathComponent(".ink/launcher.log")
    private var stopping = false

    func start() throws {
        let root = Installation.project
        let node = root.appendingPathComponent("runtime/bin/node")
        var environment = ProcessInfo.processInfo.environment
        for key in ["NODE_OPTIONS", "NODE_PATH", "INK_BUNDLED_IMAGES"] { environment.removeValue(forKey: key) }
        environment["INK_MAC_STANDALONE"] = Installation.offset == 0 ? "0" : "1"
        environment["PATH"] = node.deletingLastPathComponent().path + ":/usr/bin:/bin:/usr/sbin:/sbin"
        let images = Installation.resources.appendingPathComponent("images")
        if FileManager.default.fileExists(atPath: images.path) {
            environment["INK_BUNDLED_IMAGES"] = images.path
        }
        try FileManager.default.createDirectory(at: log.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data().write(to: log, options: .atomic)
        let output = try FileHandle(forWritingTo: log)
        defer { try? output.close() }
        child.environment = environment
        child.currentDirectoryURL = root
        child.executableURL = node
        child.arguments = ["tools/client-update/launch.mjs"]
        child.standardInput = control
        child.standardOutput = output
        child.standardError = output
        try child.run()
    }

    func waitUntilReady() async throws {
        for _ in 0..<240 {
            guard child.isRunning else {
                let message = (try? String(contentsOf: log, encoding: .utf8)) ?? ""
                if message.contains("EADDRINUSE") || message.contains("already in use") || message.contains("端口正被") {
                    throw StartupError("本地端口被占用。请先保存文章并退出另一个博客服务，再重试。")
                }
                throw StartupError("服务启动失败。请检查 " + log.path)
            }
            if let text = try? String(contentsOf: log, encoding: .utf8),
               text.contains("INK_LAUNCHER_READY") {
                let request = URLRequest(url: studioURL.appendingPathComponent("api/health"),
                                         cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 5)
                let (data, _) = try await URLSession.shared.data(for: request)
                struct Health: Decodable { let ok: Bool; let launcherPid: Int32 }
                let status = try JSONDecoder().decode(Health.self, from: data)
                guard status.ok, status.launcherPid == child.processIdentifier, child.isRunning else {
                    throw StartupError("无法确认创作台属于当前应用。")
                }
                return
            }
            try await Task.sleep(for: .milliseconds(250))
        }
        throw StartupError("服务启动超时。请检查 " + log.path)
    }

    func stop() {
        if stopping { return }
        stopping = true
        try? control.fileHandleForWriting.close()
    }
}

private struct StartupError: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}
