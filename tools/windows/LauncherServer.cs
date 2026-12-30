using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace InkBlog
{
    // 只管理本次启动的子进程，不接管正在使用相同端口的其他服务。
    internal sealed class LauncherServer : IDisposable
    {
        internal const string Studio = "http://127.0.0.1:4322/";
        internal const string Home = "http://127.0.0.1:4321/";
        internal readonly string Root;
        internal LauncherServer(string root) { Root = root; }
        internal string LogPath { get { return Path.Combine(Root, ".ink", "windows-launcher.log"); } }
        internal int Pid { get; private set; }
        internal bool Running { get { return child != null && !child.HasExited; } }
        internal bool CleanStop { get; private set; }

        private Process child;
        private StreamWriter log;
        private readonly object logLock = new object();
        private volatile bool listening;
        private volatile bool portInUse;

        internal void Start()
        {
            string runtime = Path.Combine(Root, "runtime");
            string node = Path.Combine(runtime, "node.exe");
            if (!File.Exists(node) || !File.Exists(Path.Combine(Root, "tools", "client-update", "launch.mjs")))
                throw new InvalidOperationException("缺少运行文件。请重新安装或完整解压，保留 InkBlog.exe 与项目目录的相对位置。");

            Directory.CreateDirectory(Path.GetDirectoryName(LogPath));
            try
            {
                log = new StreamWriter(LogPath, false, new UTF8Encoding(false)) { AutoFlush = true };
            }
            catch (IOException error)
            {
                throw new IOException("无法写入启动日志。请确认当前项目未在运行，且目录可写。", error);
            }
            var start = new ProcessStartInfo(node, "tools/client-update/launch.mjs") {
                WorkingDirectory = Root, UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
            };
            start.EnvironmentVariables["PATH"] = runtime + ";" + start.EnvironmentVariables["PATH"];
            start.EnvironmentVariables.Remove("NODE_OPTIONS");
            start.EnvironmentVariables.Remove("NODE_PATH");
            start.EnvironmentVariables.Remove("INK_MAC_STANDALONE");
            child = Process.Start(start);
            child.OutputDataReceived += Capture;
            child.ErrorDataReceived += Capture;
            child.BeginOutputReadLine();
            child.BeginErrorReadLine();
        }

        private void Capture(object sender, DataReceivedEventArgs args)
        {
            string line = args.Data;
            if (line == null) return;
            if (line == "INK_LAUNCHER_READY") listening = true;
            if (line.Contains("EADDRINUSE") || line.Contains("already in use")) portInUse = true;
            WriteLog(line);
        }

        internal void WriteLog(string text)
        {
            lock (logLock)
            {
                try { if (log != null) log.WriteLine(text); }
                catch (IOException) { /* 日志目录不可写时仍允许保存稿件并退出。 */ }
            }
        }

        private static string Get(string url)
        {
            var request = (HttpWebRequest)WebRequest.Create(url);
            request.Proxy = null;
            request.AllowAutoRedirect = false;
            request.KeepAlive = false;
            request.Timeout = request.ReadWriteTimeout = 15000;
            using (var response = (HttpWebResponse)request.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
            {
                if (response.StatusCode != HttpStatusCode.OK) throw new IOException("本地服务响应异常。");
                return reader.ReadToEnd();
            }
        }

        internal void WaitUntilReady()
        {
            var clock = Stopwatch.StartNew();
            while (!listening && Running && clock.Elapsed.TotalSeconds < 90) Thread.Sleep(200);
            if (!Running)
            {
                child.WaitForExit();
                throw new IOException(portInUse ? "本地端口已被占用，请先关闭其他博客实例。"
                                                : "本地服务启动失败，请查看启动日志。");
            }
            if (!listening) throw new TimeoutException("本地服务启动超时，请查看启动日志。");
            var health = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(Get(Studio + "api/health"));
            if (health == null || !health.ContainsKey("pid") || !health.ContainsKey("launcherPid") ||
                !object.Equals(health["launcherPid"], child.Id) ||
                !health.ContainsKey("ok") || !object.Equals(health["ok"], true))
                throw new IOException("无法确认创作台属于当前目录，请检查其他博客实例。");
            Pid = (int)health["pid"];
            if (!Get(Studio).Contains("id=\"editor\"") || !Get(Home).Contains("ink-version") || !Running)
                throw new IOException("创作台或博客首页未能正常加载。");
        }

        public void Dispose()
        {
            if (child != null)
            {
                if (Running)
                {
                    try { child.StandardInput.WriteLine("stop"); child.StandardInput.Close(); }
                    catch (IOException) { /* 子进程可能已经自行退出。 */ }
                    if (child.WaitForExit(10000)) CleanStop = child.ExitCode == 0;
                    else
                    {
                        WriteLog("本地服务未在规定时间内退出，正在停止本实例。");
                        try { child.Kill(); } catch (InvalidOperationException) { }
                    }
                }
                child.WaitForExit();
                child.Dispose();
            }
            lock (logLock)
            {
                if (log != null) log.Dispose();
                log = null;
            }
        }
    }
}
