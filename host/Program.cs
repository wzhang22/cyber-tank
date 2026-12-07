// 赛博鱼缸 — native window shell.
// Hosts dist/cyber-tank.html in a borderless WebView2 window that can be pinned on top,
// dragged by its title bar and resized from its edges. All interaction is initiated by
// the page through window.chrome.webview.postMessage; see src/host.js and src/ui.js.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        Native.EnableDpiAwareness();            // before any window exists
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool created;
        using (var mutex = new Mutex(true, "CyberTank_SingleInstance", out created))
        {
            if (!created) { Native.FocusExisting(); return; }
            Application.Run(new TankForm(args));
        }
    }
}

static class Native
{
    public const int WM_NCLBUTTONDOWN = 0x00A1;
    public const int WM_GETMINMAXINFO = 0x0024;
    public const int SW_RESTORE = 9;

    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int x, y; }
    [StructLayout(LayoutKind.Sequential)]
    public struct MINMAXINFO { public POINT ptReserved, ptMaxSize, ptMaxPosition, ptMinTrackSize, ptMaxTrackSize; }

    [DllImport("user32.dll")] public static extern bool ReleaseCapture();
    [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int cmd);
    [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    // Both start the system's own modal move / resize loop, so the window behaves like any other.
    // The page reports the press asynchronously: if the button is already up by the time the
    // message arrives (a slow frame, a very quick click), starting the loop would leave the
    // window stuck following the cursor until the next click. So check the button first.
    public static bool LeftDown() { return (GetAsyncKeyState(0x01) & 0x8000) != 0; }

    public static void StartDrag(IntPtr h) { ReleaseCapture(); SendMessage(h, WM_NCLBUTTONDOWN, (IntPtr)2, IntPtr.Zero); }

    public static void StartResize(IntPtr h, string dir)
    {
        int ht = dir == "l" ? 10 : dir == "r" ? 11 : dir == "b" ? 15 : dir == "bl" ? 16 : 17;
        ReleaseCapture(); SendMessage(h, WM_NCLBUTTONDOWN, (IntPtr)ht, IntPtr.Zero);
    }

    public static void RoundCorners(IntPtr h)
    {
        try { int pref = 2; DwmSetWindowAttribute(h, 33, ref pref, sizeof(int)); } catch { }   // Windows 11 only
    }

    // Application.SetHighDpiMode only exists on .NET Core; on the .NET Framework that ships
    // with Windows we ask the OS directly. Per-monitor v2 keeps the 3D canvas sharp on
    // high-DPI screens and when the window moves between monitors.
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();

    public static void EnableDpiAwareness()
    {
        try { if (SetProcessDpiAwarenessContext((IntPtr)(-4))) return; } catch { }   // Windows 10 1703+
        try { SetProcessDPIAware(); } catch { }
    }

    public static void FocusExisting()
    {
        IntPtr h = FindWindow(null, TankForm.TITLE);
        if (h == IntPtr.Zero) return;
        ShowWindow(h, SW_RESTORE);
        SetForegroundWindow(h);
    }
}

class TankForm : Form
{
    public const string TITLE = "赛博鱼缸 CYBER TANK";
    private const int MINW = 560, MINH = 420;

    private readonly WebView2 web = new WebView2();
    private readonly JavaScriptSerializer json = new JavaScriptSerializer();
    private readonly string baseDir = AppDomain.CurrentDomain.BaseDirectory;
    private readonly string dataDir;
    private readonly string cfgPath;
    private readonly bool dev;
    private readonly System.Windows.Forms.Timer saveTimer = new System.Windows.Forms.Timer { Interval = 800 };
    private bool topmost, ready, dirty;

    public TankForm(string[] args)
    {
        dev = Array.IndexOf(args, "--dev") >= 0;
        dataDir = Path.Combine(baseDir, "data");
        cfgPath = Path.Combine(dataDir, "window.json");
        Text = TITLE;
        FormBorderStyle = FormBorderStyle.None;
        BackColor = Color.FromArgb(3, 5, 12);
        web.Dock = DockStyle.Fill;
        web.AllowExternalDrop = false;
        web.CoreWebView2InitializationCompleted += OnInit;
        web.NavigationCompleted += OnNavigated;
        web.WebMessageReceived += OnMessage;
        Controls.Add(web);
        LoadWindowState();
        saveTimer.Tick += (s, e) => { if (dirty) { dirty = false; SaveWindowState(); } };
        saveTimer.Start();
    }

    private static int ToInt(object v, int fallback)
    {
        try { return Convert.ToInt32(Convert.ToDouble(v)); } catch { return fallback; }
    }

    private void LoadWindowState()
    {
        int w = 960, h = 680, x = int.MinValue, y = int.MinValue;
        topmost = false;
        try
        {
            if (File.Exists(cfgPath))
            {
                var d = json.Deserialize<Dictionary<string, object>>(File.ReadAllText(cfgPath));
                if (d != null)
                {
                    if (d.ContainsKey("w")) w = Math.Max(MINW, Math.Min(4000, ToInt(d["w"], w)));
                    if (d.ContainsKey("h")) h = Math.Max(MINH, Math.Min(3000, ToInt(d["h"], h)));
                    if (d.ContainsKey("x")) x = ToInt(d["x"], x);
                    if (d.ContainsKey("y")) y = ToInt(d["y"], y);
                    if (d.ContainsKey("topmost")) topmost = Convert.ToBoolean(d["topmost"]);
                }
            }
        }
        catch { /* a broken config just means default placement */ }

        // only keep the saved position if the window still fits on a screen
        bool onScreen = false;
        if (x != int.MinValue && y != int.MinValue)
        {
            foreach (var s in Screen.AllScreens)
            {
                if (s.WorkingArea.Contains(new Rectangle(x + 60, y + 30, Math.Max(1, w - 120), Math.Max(1, h - 60)))) { onScreen = true; break; }
            }
        }
        if (!onScreen)
        {
            var wa = Screen.PrimaryScreen.WorkingArea;
            x = wa.X + (wa.Width - w) / 2;
            y = wa.Y + (wa.Height - h) / 2;
        }
        StartPosition = FormStartPosition.Manual;
        Bounds = new Rectangle(x, y, w, h);
        TopMost = topmost;
    }

    private void SaveWindowState()
    {
        try
        {
            if (WindowState != FormWindowState.Normal) return;
            var d = new Dictionary<string, object>
            {
                { "x", Bounds.X }, { "y", Bounds.Y }, { "w", Bounds.Width }, { "h", Bounds.Height }, { "topmost", topmost },
            };
            Directory.CreateDirectory(dataDir);
            File.WriteAllText(cfgPath, json.Serialize(d));
        }
        catch { /* never let saving break the app */ }
    }

    protected override async void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        Native.RoundCorners(Handle);
        try
        {
            Directory.CreateDirectory(dataDir);
            var env = await CoreWebView2Environment.CreateAsync(null, dataDir);
            await web.EnsureCoreWebView2Async(env);
        }
        catch (Exception ex)
        {
            MessageBox.Show(this, "无法初始化 WebView2：\n" + ex.Message + "\n\n请确认已安装 Microsoft Edge WebView2 Runtime（通常随 Edge 一起安装）。", TITLE, MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    private void OnInit(object sender, CoreWebView2InitializationCompletedEventArgs e)
    {
        if (!e.IsSuccess) return;                 // OnLoad already reported it
        var s = web.CoreWebView2.Settings;
        s.AreDefaultContextMenusEnabled = dev;
        s.AreDevToolsEnabled = dev;
        s.IsZoomControlEnabled = false;
        s.AreBrowserAcceleratorKeysEnabled = false;
        s.IsStatusBarEnabled = false;
        s.IsSwipeNavigationEnabled = false;
        s.IsPinchZoomEnabled = false;
        web.DefaultBackgroundColor = BackColor;
        string page = Path.Combine(baseDir, "cyber-tank.html");
        if (!File.Exists(page))
        {
            MessageBox.Show(this, "找不到 cyber-tank.html，请把它放在程序同一目录。", TITLE, MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
            return;
        }
        web.Source = new Uri(page);
    }

    private void Post(string type, bool value)
    {
        if (!ready) return;
        string msg = "{\"type\":\"" + type + "\",\"value\":" + (value ? "true" : "false") + ",\"topmost\":" + (topmost ? "true" : "false") + "}";
        web.CoreWebView2.PostWebMessageAsString(msg);
    }

    private void OnNavigated(object sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        ready = true;
        Post("host", topmost);
    }

    private void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        Dictionary<string, object> m;
        try { m = json.Deserialize<Dictionary<string, object>>(e.TryGetWebMessageAsString()); }
        catch { return; }
        if (m == null || !m.ContainsKey("type")) return;
        switch (Convert.ToString(m["type"]))
        {
            case "drag": if (Native.LeftDown()) Native.StartDrag(Handle); break;
            case "resize": if (Native.LeftDown()) Native.StartResize(Handle, m.ContainsKey("dir") ? Convert.ToString(m["dir"]) : "br"); break;
            case "topmost":
                topmost = m.ContainsKey("value") && Convert.ToBoolean(m["value"]);
                TopMost = topmost;
                Post("topmost", topmost);
                dirty = true;
                break;
            case "min": WindowState = FormWindowState.Minimized; break;
            case "close": Close(); break;
        }
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == Native.WM_GETMINMAXINFO)
        {
            var mm = (Native.MINMAXINFO)Marshal.PtrToStructure(m.LParam, typeof(Native.MINMAXINFO));
            mm.ptMinTrackSize = new Native.POINT { x = MINW, y = MINH };
            Marshal.StructureToPtr(mm, m.LParam, false);
            m.Result = IntPtr.Zero;
            return;
        }
        base.WndProc(ref m);
    }

    protected override void OnMove(EventArgs e) { base.OnMove(e); dirty = true; }
    protected override void OnResizeEnd(EventArgs e) { base.OnResizeEnd(e); dirty = true; }
    protected override void OnFormClosing(FormClosingEventArgs e) { SaveWindowState(); base.OnFormClosing(e); }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { saveTimer.Stop(); saveTimer.Dispose(); web.Dispose(); }
        base.Dispose(disposing);
    }
}
