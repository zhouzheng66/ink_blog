using System;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;

namespace InkBlog
{
    internal static class LauncherUpdate
    {
        // 原始启动器始终可用。新版窗口从单独的副本运行，避免锁定下次要切换的 engine 目录。
        internal static bool StartHost(string root)
        {
            var candidate = Path.Combine(root, "engine", "native", "InkBlog.exe");
            if (File.Exists(Path.Combine(root, ".ink", "client-updates", "pending.json")) ||
                !File.Exists(candidate)) return false;
            try
            {
                var bytes = File.ReadAllBytes(candidate);
                string id;
                using (var sha = SHA256.Create()) id = BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "");
                var client = Path.Combine(root, "runtime", "InkHost-" + id + ".exe");
                if (!File.Exists(client))
                {
                    using (var file = new FileStream(client, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                        file.Write(bytes, 0, bytes.Length);
                }
                using (var sha = SHA256.Create())
                    if (BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(client))).Replace("-", "") != id)
                        return false;
                return Process.Start(new ProcessStartInfo(client, "--desktop-host") {
                    UseShellExecute = false, WorkingDirectory = root
                }) != null;
            }
            catch (IOException) { return false; }
            catch (UnauthorizedAccessException) { return false; }
            catch (System.ComponentModel.Win32Exception) { return false; }
        }
    }
}
