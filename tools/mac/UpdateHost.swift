import Foundation

// 保留用户安装的 .app 作为入口，更新的原生窗口使用独立签名的小型应用包。
// 不改写正在运行的应用，也不需要把部署镜像放进每个更新包。
enum UpdateHost {
    static let isHost = Bundle.main.object(forInfoDictionaryKey: "InkUpdateHost") as? Bool == true

    static var resources: URL {
        if isHost && CommandLine.arguments.count == 3 && CommandLine.arguments[1] == "--desktop-host" {
            return URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)
        }
        return Bundle.main.resourceURL ?? Bundle.main.bundleURL
    }

    static func select() {
        if CommandLine.arguments.dropFirst().first == "--verify-host" {
            guard isHost && Installation.bundled else { exit(1) }
            print("INK_HOST_READY")
            exit(0)
        }
        guard Installation.bundled, !isHost else { return }
        let root = Installation.project
        let binary = root.appendingPathComponent("engine/native/Ink.app/Contents/MacOS/Ink").path
        guard !FileManager.default.fileExists(atPath: root.appendingPathComponent(".ink/client-updates/pending.json").path),
              FileManager.default.isExecutableFile(atPath: binary) else { return }
        // 不完整的升级由旧入口先恢复项目。若系统拒绝执行新版也能继续用随包窗口。
        let arguments: [String] = [binary, "--desktop-host", resources.path(percentEncoded: false)]
        let args: [UnsafeMutablePointer<CChar>?] = arguments.map { strdup($0) } + [nil]
        defer { args.forEach { free($0) } }
        args.withUnsafeBufferPointer { buffer in
            _ = execv(binary, buffer.baseAddress!)
        }
    }
}
