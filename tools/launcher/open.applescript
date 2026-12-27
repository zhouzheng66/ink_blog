on run
    set bundlePath to POSIX path of (path to me)
    set launcherPath to bundlePath & "/../tools/launcher/open.zsh"
    try
        -- 正在运行时可直接打开网址，无需重新访问项目目录。
        set probe to "/usr/bin/curl -qfs --noproxy '*' --max-time 2 http://127.0.0.1:4322/api/health | /usr/bin/grep -q '" & quote & "ok" & quote & ":true' && /usr/bin/curl -qfs --noproxy '*' --max-time 2 http://127.0.0.1:4321/ >/dev/null"
        try
            do shell script probe
        on error
            do shell script "/bin/zsh -f " & quoted form of launcherPath
        end try
        open location "http://127.0.0.1:4321/"
    on error errorMessage
        display alert "博客未能打开" message (errorMessage & return & "也可以双击项目里的「备用启动.command」。") as warning buttons {"知道了"} default button 1
    end try
end run
