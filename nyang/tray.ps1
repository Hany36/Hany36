# Keeps 냥배달 behind a small cat next to the clock instead of a console window.
# -Shortcut puts a shortcut on the desktop and exits.
param([switch]$Shortcut)
$here = $PSScriptRoot; $ico = Join-Path $here 'nyang.ico'
if ($Shortcut) {
  $l = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) '냥배달.lnk'))
  $l.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'; $l.Arguments = '"' + (Join-Path $here 'nyang.vbs') + '"'
  $l.WorkingDirectory = $here; $l.IconLocation = "$ico,0"; $l.Description = '냥배달 켜기'; $l.Save(); return
}
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$port = if ($env:NYANG_PORT) { $env:NYANG_PORT } else { '8787' }
# A second double click only asks the running one to show the QR again.
$again = New-Object Threading.EventWaitHandle($false, 'AutoReset', "NyangShow$port"); $first = $false
$lock = New-Object Threading.Mutex($true, "NyangTray$port", [ref]$first)
if (-not $first) { [void]$again.Set(); return }

$status = Join-Path $env:TEMP "nyang-$port-$PID.json"; $script:page = $null; $script:done = $false
$i = New-Object Diagnostics.ProcessStartInfo 'node', "start.mjs `"--status=$status`""
$i.WorkingDirectory = Join-Path $here 'transfer'; $i.UseShellExecute = $false; $i.CreateNoWindow = $true
$tray = New-Object Windows.Forms.NotifyIcon; $tray.Icon = New-Object Drawing.Icon($ico, [Windows.Forms.SystemInformation]::SmallIconSize)
$tray.Text = '냥배달 켜는 중'; $tray.Visible = $true
function Show-Qr { if ($script:page) { Start-Process rundll32 "url.dll,FileProtocolHandler $($script:page)" } }
function Stop-Nyang {
  if ($script:done) { return }; $script:done = $true; $timer.Stop()
  if ($node -and -not $node.HasExited) { & taskkill /pid $node.Id /t /f 2>$null | Out-Null }
  Remove-Item $status -ErrorAction SilentlyContinue; $tray.Visible = $false; $tray.Dispose(); [Windows.Forms.Application]::Exit()
}
$menu = New-Object Windows.Forms.ContextMenuStrip
$open = $menu.Items.Add('QR 열기'); $open.Enabled = $false; $open.add_Click({ Show-Qr })
$menu.Items.Add('냥배달 끄기').add_Click({ Stop-Nyang })
$tray.ContextMenuStrip = $menu
$tray.add_MouseClick({ if ($_.Button -eq 'Left') { Show-Qr } })
$timer = New-Object Windows.Forms.Timer; $timer.Interval = 400
$timer.add_Tick({
  if ($again.WaitOne(0)) { Show-Qr }
  $s = $null; if (Test-Path $status) { try { $s = Get-Content $status -Raw -Encoding UTF8 | ConvertFrom-Json } catch {} }
  if ($s.page -and -not $script:page) { $script:page = $s.page; $open.Enabled = $true; $tray.Text = '냥배달 켜짐 (눌러서 QR 열기)'; $tray.ShowBalloonTip(4000, '냥배달', '준비됐어요. QR을 폰으로 찍어 주세요.', 'None') }
  if ($node.HasExited -and -not $script:done) {
    $timer.Stop(); $m = if ($s.error) { $s.error } else { '냥배달이 갑자기 꺼졌어요. 다시 켜 주세요.' }
    [void][Windows.Forms.MessageBox]::Show($m, '냥배달'); Stop-Nyang
  }
})
try { $node = [Diagnostics.Process]::Start($i) } catch { [void][Windows.Forms.MessageBox]::Show('Node.js가 없어요. https://nodejs.org 에서 설치해 주세요.', '냥배달'); $tray.Dispose(); return }
$tray.ShowBalloonTip(4000, '냥배달', '켜는 중이에요. 10~20초쯤 걸려요.', 'None')
$timer.Start()
try { [Windows.Forms.Application]::Run() } finally { Stop-Nyang; $lock.ReleaseMutex() }
