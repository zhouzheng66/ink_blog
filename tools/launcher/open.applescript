on run
    set bundlePath to POSIX path of (path to me)
    set launcherPath to bundlePath & "/../tools/launcher/open.zsh"
    try
        -- 与创作台使用同一入口，确认运行中的服务属于当前项目。
        do shell script "/bin/zsh -f " & quoted form of launcherPath
        open location "http://127.0.0.1:4321/"
    on error errorMessage
        display alert "博客未能打开" message (errorMessage & return & "也可以双击项目里的「备用启动.command」。") as warning buttons {"知道了"} default button 1
    end try
end run
