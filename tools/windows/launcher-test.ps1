param([Parameter(Mandatory = $true)][string] $Root)

$ErrorActionPreference = 'Stop'
$exe = Join-Path (Resolve-Path -LiteralPath $Root).Path 'InkBlog.exe'
$log = Join-Path $Root '.ink/windows-launcher.log'

function Invoke-InkLauncherProbe([int] $ExpectedExit) {
    # Start outside the app directory, as Windows shortcuts and installers often do.
    $child = Start-Process -FilePath $exe -ArgumentList '--smoke-test' -WorkingDirectory $env:SystemRoot -PassThru
    try {
        $null = $child.Handle
        if (-not $child.WaitForExit(165000)) {
            $child.Kill()
            throw 'InkBlog launcher timed out'
        }
        if ($child.ExitCode -ne $ExpectedExit) {
            if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log -Encoding UTF8 -Tail 30 }
            throw "InkBlog launcher returned $($child.ExitCode), expected $ExpectedExit"
        }
    } finally {
        $child.Dispose()
    }
}

# Refuse to attach to an unrelated service on the studio port.
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 4322)
$listener.Start()
try {
    Invoke-InkLauncherProbe 1
    if ($listener.Pending()) { throw 'Launcher contacted a different studio instance' }
} finally {
    $listener.Stop()
}

Invoke-InkLauncherProbe 0
$network = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties()
foreach ($endpoint in $network.GetActiveTcpListeners()) {
    if ($endpoint.Address.Equals([System.Net.IPAddress]::Loopback) -and $endpoint.Port -in 4321, 4322, 4334, 4335) {
        throw "A local service still listens on $endpoint"
    }
}
Write-Output 'PASS: launcher, port conflict, studio, homepage and graceful shutdown'
