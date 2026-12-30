using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("Ink Blog")]
[assembly: System.Reflection.AssemblyProduct("Ink Blog")]
[assembly: System.Reflection.AssemblyVersion("1.1.0.0")]

namespace InkBlog
{
    internal static class Launcher
    {
        [STAThread]
        private static int Main(string[] args)
        {
            if (args.Length == 1 && args[0] == "--verify-host")
            {
                Console.WriteLine("INK_HOST_READY");
                return 0;
            }
            bool host = args.Length == 1 && args[0] == "--desktop-host";
            bool desktop = args.Length == 0 || host;
            try
            {
                string root = AppDomain.CurrentDomain.BaseDirectory;
                if (host) root = Path.GetFullPath(Path.Combine(root, ".."));
                if (desktop && !host && LauncherUpdate.StartHost(root)) return 0;
                var server = new LauncherServer(root);
                using (server)
                {
                    if (desktop)
                    {
                        Application.EnableVisualStyles();
                        Application.SetCompatibleTextRenderingDefault(false);
                        using (var window = new LauncherWindow(server)) Application.Run(window);
                    }
                    else
                    {
                        if (args.Length != 1 || (args[0] != "--smoke-test" && args[0] != "--headless")) return 2;
                        server.Start();
                        server.WaitUntilReady();
                        Console.WriteLine("INK_BLOG_READY " + server.Pid);
                        if (args[0] == "--headless")
                        {
                            // 自动化测试以管道通知退出。测试进程中断后 EOF 同样关闭服务。
                            var line = Task.Run<string>(() => Console.ReadLine());
                            while (!line.Wait(500)) if (!server.Running) return 1;
                            if (line.Result != null && line.Result != "stop") return 2;
                        }
                    }
                }
                if (!desktop && !server.CleanStop) throw new IOException("本地服务未正常退出。");
                return 0;
            }
            catch (Exception error)
            {
                if (desktop) MessageBox.Show(error.Message, "Ink Blog", MessageBoxButtons.OK, MessageBoxIcon.Error);
                else Console.Error.WriteLine(error);
                return 1;
            }
        }
    }

    internal sealed class LauncherWindow : Form
    {
        private readonly LauncherServer server;
        private readonly Label status = new Label { AutoSize = true };
        private readonly Button studio;
        private readonly Button home;
        private readonly Timer monitor = new Timer { Interval = 1500 };

        internal LauncherWindow(LauncherServer host)
        {
            server = host;
            Text = "Ink Blog · 本地服务";
            Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            Font = new Font("Microsoft YaHei UI", 10);
            AutoScaleMode = AutoScaleMode.Font;
            AutoSize = true;
            AutoSizeMode = AutoSizeMode.GrowAndShrink;
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(250, 249, 245);
            ForeColor = Color.FromArgb(37, 46, 61);

            var panel = new FlowLayoutPanel {
                AutoSize = true, FlowDirection = FlowDirection.TopDown,
                WrapContents = false, Padding = new Padding(22)
            };
            panel.Controls.Add(new Label {
                Text = "Ink Blog", AutoSize = true, Font = new Font("Segoe UI", 22, FontStyle.Bold)
            });
            status.Text = "正在准备创作台和博客预览…";
            status.Margin = new Padding(4, 6, 4, 16);
            panel.Controls.Add(status);
            var actions = new FlowLayoutPanel { AutoSize = true, WrapContents = false, Margin = System.Windows.Forms.Padding.Empty };
            studio = AddButton(actions, "打开创作台", LauncherServer.Studio);
            studio.BackColor = Color.FromArgb(34, 79, 185);
            studio.ForeColor = Color.White;
            home = AddButton(actions, "预览博客", LauncherServer.Home);
            studio.Enabled = home.Enabled = false;
            AddButton(actions, "文章目录", Path.Combine(server.Root, "src", "content", "posts"));
            AddButton(actions, "启动日志", server.LogPath);
            panel.Controls.Add(actions);
            panel.Controls.Add(new Label {
                Text = "使用期间可最小化此窗口。退出前请先保存稿件，等待发布结束。",
                AutoSize = true, Margin = new Padding(4, 16, 4, 0), ForeColor = Color.DimGray
            });
            Controls.Add(panel);
            Shown += Start;
            monitor.Tick += delegate {
                if (!server.Running) Failed("本地服务已停止，请查看启动日志后重新打开。");
            };
            FormClosed += delegate { monitor.Dispose(); };
        }

        private static Button AddButton(Control parent, string title, string target)
        {
            var button = new Button {
                Text = title, AutoSize = true, Padding = new Padding(8, 5, 8, 5),
                FlatStyle = FlatStyle.Flat, BackColor = Color.White
            };
            button.FlatAppearance.BorderSize = 0;
            button.Click += delegate {
                try { Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); }
                catch (Exception error) { MessageBox.Show(error.Message + "\n" + target, "Ink Blog"); }
            };
            parent.Controls.Add(button);
            return button;
        }

        private async void Start(object sender, EventArgs args)
        {
            try
            {
                server.Start();
                await Task.Run(new Action(server.WaitUntilReady));
                if (IsDisposed) return;
                status.Text = "已就绪   ·   创作台 4322   /   博客 4321";
                studio.Enabled = home.Enabled = true;
                monitor.Start();
                studio.PerformClick();
            }
            catch (Exception error)
            {
                if (IsDisposed) return;
                server.WriteLog(error.ToString());
                Failed("启动失败，请检查项目目录和启动日志。");
                MessageBox.Show(this, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private void Failed(string reason)
        {
            monitor.Stop();
            studio.Enabled = home.Enabled = false;
            status.ForeColor = Color.Firebrick;
            status.Text = reason;
        }

        protected override void OnFormClosing(FormClosingEventArgs args)
        {
            if (args.CloseReason == CloseReason.UserClosing && server.Running)
                args.Cancel = MessageBox.Show(this,
                    "退出将停止此项目的本地服务。请确认已保存文章并完成发布。现在退出吗？",
                    Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes;
            base.OnFormClosing(args);
        }
    }
}
