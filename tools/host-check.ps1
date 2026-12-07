# End-to-end check of the native window shell on the real desktop: launches
# dist\CyberTank.exe, looks for its window, confirms it is borderless, takes a desktop
# screenshot, then drives the title-bar drag, the pin button and a corner resize with
# synthetic mouse input and closes the window.
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\host-check.ps1
# While this runs it moves the real mouse cursor for a few seconds.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root 'dist\CyberTank.exe'
$out = Join-Path $root 'shots'
New-Item -ItemType Directory -Force -Path $out | Out-Null
$results = @()
function Check($name, $ok, $detail = '') { $script:results += [bool]$ok; Write-Host ("{0}  {1}  {2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $name, $detail) }

Add-Type -ReferencedAssemblies System.Drawing @'
using System;
using System.Runtime.InteropServices;
public static class W {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  // The shell is borderless and its title is Chinese, so look the window up by owner
  // process instead of by name: this stays correct whatever the script encoding is.
  public static IntPtr FindByPid(int want) {
    IntPtr found = IntPtr.Zero; long best = -1;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h)) return true;
      uint p; GetWindowThreadProcessId(h, out p);
      if (p != (uint)want) return true;
      RECT r; GetWindowRect(h, out r);
      long area = (long)(r.R - r.L) * (r.B - r.T);
      if (area > best) { best = area; found = h; }   // the tank window, not a message box
      return true;
    }, IntPtr.Zero);
    return found;
  }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, uint d, IntPtr e);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint flags);   // GA_ROOT = 2
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool alt);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  // Synthetic input goes to whatever window is on top at that pixel, so a window the user
  // raised in the meantime would silently eat the drag and look like a product failure.
  // Report which process owns the topmost window at a point (root owner, since the WebView2
  // child windows belong to msedgewebview2.exe).
  public static int RootPidAt(int x, int y) {
    IntPtr w = WindowFromPoint(new POINT { X = x, Y = y });
    if (w == IntPtr.Zero) return 0;
    uint p; GetWindowThreadProcessId(GetAncestor(w, 2), out p);
    return (int)p;
  }
  public static void Front(IntPtr h) { SwitchToThisWindow(h, true); BringWindowToTop(h); SetForegroundWindow(h); }
  public static void Down() { mouse_event(0x0002, 0, 0, 0, IntPtr.Zero); }
  public static void Up() { mouse_event(0x0004, 0, 0, 0, IntPtr.Zero); }
  public static void Key(byte vk) { keybd_event(vk, 0, 0, IntPtr.Zero); System.Threading.Thread.Sleep(60); keybd_event(vk, 0, 2, IntPtr.Zero); System.Threading.Thread.Sleep(400); }
  public static void Click(int x, int y) { SetCursorPos(x, y); System.Threading.Thread.Sleep(120); Down(); System.Threading.Thread.Sleep(80); Up(); System.Threading.Thread.Sleep(250); }
}
'@
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
# The shell is per-monitor-DPI aware; this script must be too, or window rectangles come
# back in virtualised pixels while SetCursorPos works in physical ones and every click misses.
try { [W]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch { }
try { [W]::SetProcessDPIAware() | Out-Null } catch { }

function Rect($h) { $r = New-Object W+RECT; [W]::GetWindowRect($h, [ref]$r) | Out-Null; return $r }
function Topmost($h) { return ([W]::GetWindowLong($h, -20) -band 0x8) -ne 0 }

$cursor0 = New-Object W+POINT
[W]::GetCursorPos([ref]$cursor0) | Out-Null
$proc = Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe) -PassThru
$h = [IntPtr]::Zero
for ($i = 0; $i -lt 60 -and $h -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 500; $h = [W]::FindByPid($proc.Id) }
Check 'the window appears' ($h -ne [IntPtr]::Zero) ("pid " + $proc.Id)
if ($h -eq [IntPtr]::Zero) {
  Write-Host ("process exited: " + $proc.HasExited + "  exit code: " + $(if ($proc.HasExited) { $proc.ExitCode } else { 'n/a' }))
  Write-Host ("webview2 children: " + ((Get-Process msedgewebview2 -ErrorAction SilentlyContinue | Measure-Object).Count))
  if (-not $proc.HasExited) { $proc.Kill() }
  exit 1
}

Start-Sleep -Seconds 10                         # let WebView2 and the page boot
$scale = [W]::GetDpiForWindow($h) / 96.0
if ($scale -le 0) { $scale = 1 }
Write-Host ("window dpi scale: {0}" -f $scale)
$r = Rect $h
$w = $r.R - $r.L; $ht = $r.B - $r.T
$style = [W]::GetWindowLong($h, -16)
Check 'the window is borderless' (($style -band 0x00C00000) -eq 0) ("{0}x{1} at {2},{3}" -f $w, $ht, $r.L, $r.T)
Check 'the process is still running' (-not $proc.HasExited)

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save((Join-Path $out 'host-desktop.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Host "screenshot shots\host-desktop.png"

# ── a first launch shows the help panel; close it the way a user would (Esc) so the
#    corner grips underneath it can be reached. The title bar itself stays usable.
[W]::Front($h)
Start-Sleep -Milliseconds 600
[W]::Key(0x1B)

function InFront($x, $y) {
  $owner = [W]::RootPidAt($x, $y)
  if ($owner -eq $proc.Id) { return $true }
  $n = try { (Get-Process -Id $owner -ErrorAction Stop).ProcessName } catch { 'unknown' }
  Write-Host ("      blocked at {0},{1} by pid {2} ({3})" -f $x, $y, $owner, $n)
  return $false
}

# ── drag by the title bar
Start-Sleep -Milliseconds 400
$cx = $r.L + [int](220 * $scale); $cy = $r.T + [int](20 * $scale)
Check 'the tank window is in front at the title bar' (InFront $cx $cy)
[W]::SetCursorPos($cx, $cy); Start-Sleep -Milliseconds 300
[W]::Down(); Start-Sleep -Milliseconds 400          # the page must report the press before we move
for ($i = 1; $i -le 12; $i++) { [W]::SetCursorPos($cx + $i * 10, $cy + $i * 4); Start-Sleep -Milliseconds 40 }
[W]::Up(); Start-Sleep -Milliseconds 500
$r2 = Rect $h
Check 'dragging the title bar moves the window' (($r2.L - $r.L) -ge 60 -and ($r2.T - $r.T) -ge 20) ("moved by {0},{1}" -f ($r2.L - $r.L), ($r2.T - $r.T))

# ── pin button: 4 buttons of 34 CSS px with 6 px right padding, so its centre sits 125 px in
$px = $r2.R - [int](125 * $scale); $py = $r2.T + [int](20 * $scale)
Check 'the tank window is in front at the pin button' (InFront $px $py)
$before = Topmost $h
[W]::Click($px, $py); Start-Sleep -Milliseconds 500
$after = Topmost $h
Check 'the pin button toggles always-on-top' ($after -ne $before) ("topmost $before -> $after")
[W]::Click($px, $py); Start-Sleep -Milliseconds 500
Check 'the pin button toggles it back' ((Topmost $h) -eq $before)

# ── resize from the bottom-right corner
$r3 = Rect $h
Check 'the tank window is in front at the corner grip' (InFront ($r3.R - [int](4 * $scale)) ($r3.B - [int](4 * $scale)))
[W]::SetCursorPos($r3.R - [int](4 * $scale), $r3.B - [int](4 * $scale)); Start-Sleep -Milliseconds 300
[W]::Down(); Start-Sleep -Milliseconds 400
for ($i = 1; $i -le 10; $i++) { [W]::SetCursorPos($r3.R - [int](4 * $scale) + $i * 8, $r3.B - [int](4 * $scale) + $i * 5); Start-Sleep -Milliseconds 40 }
[W]::Up(); Start-Sleep -Milliseconds 500
$r4 = Rect $h
Check 'dragging the corner resizes the window' ((($r4.R - $r4.L) - ($r3.R - $r3.L)) -ge 40 -and (($r4.B - $r4.T) - ($r3.B - $r3.T)) -ge 25) ("{0}x{1} -> {2}x{3}" -f ($r3.R - $r3.L), ($r3.B - $r3.T), ($r4.R - $r4.L), ($r4.B - $r4.T))

# ── close
$bmp2 = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$g2 = [System.Drawing.Graphics]::FromImage($bmp2)
$g2.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp2.Save((Join-Path $out 'host-after.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$g2.Dispose(); $bmp2.Dispose()
Write-Host "screenshot shots\host-after.png"
[W]::PostMessage($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
for ($i = 0; $i -lt 20 -and -not $proc.HasExited; $i++) { Start-Sleep -Milliseconds 250 }
Check 'closing the window exits the process' $proc.HasExited
Check 'window geometry was saved' (Test-Path (Join-Path $root 'dist\data\window.json'))
[W]::SetCursorPos($cursor0.X, $cursor0.Y) | Out-Null

Write-Host $(if ($results -notcontains $false) { 'ALL PASS' } else { 'SOME FAILED' })
exit $(if ($results -notcontains $false) { 0 } else { 1 })
