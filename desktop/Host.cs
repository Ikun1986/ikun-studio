// IKUN Studio native Windows host. Kept compatible with the .NET Framework 4.8 compiler.
using System;
using System.Diagnostics;
using System.ComponentModel;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8")]

namespace IkunStudio
{
    internal static class Program
    {
        internal const string AppTitle = "IKUN Studio";
        internal const string DefaultLocale = "zh-CN";
        internal static readonly int BackendPort = ResolveBackendPort();
        internal static string ShotPath;
        internal static bool ShotExit;
        internal static bool StartInTray;

        private static int ResolveBackendPort()
        {
            int port;
            return Int32.TryParse(Environment.GetEnvironmentVariable("IKUN_PORT"), out port) && port > 0 && port <= 65535
                ? port : 5178;
        }

        [DllImport("kernel32.dll")]
        private static extern uint SetErrorMode(uint mode);

        [STAThread]
        private static int Main(string[] args)
        {
            // Report loader failures in the app instead of a second process-blocking Windows dialog.
            const uint failCriticalErrors = 0x0001;
            const uint noFaultDialog = 0x0002;
            const uint noOpenFileDialog = 0x8000;
            uint errorMode = failCriticalErrors | noFaultDialog | noOpenFileDialog;
            uint previous = SetErrorMode(errorMode);
            SetErrorMode(previous | errorMode);
            CoreWebView2Environment.SetLoaderDllFolderPath(DistDir);
            if (Array.IndexOf(args, "--check-backend") >= 0) return CheckBackend();
            if (Array.IndexOf(args, "--check-webview2") >= 0) return CheckWebView2();
            foreach (string arg in args)
            {
                if (arg.StartsWith("--shot=", StringComparison.OrdinalIgnoreCase)) ShotPath = arg.Substring(7);
                if (arg == "--shot-exit") ShotExit = true;
                if (arg == "--tray") StartInTray = true;
            }

            RunSingleInstance();
            return 0;
        }

        internal static string FixedWebView2Directory()
        {
            string folder = Path.Combine(DistDir, "runtime", "webview2");
            return File.Exists(Path.Combine(folder, "msedgewebview2.exe")) ? folder : null;
        }

        internal static CoreWebView2EnvironmentOptions WebViewOptions(string locale)
        {
            return new CoreWebView2EnvironmentOptions { Language = locale == "en-US" ? locale : DefaultLocale };
        }

        private static int CheckWebView2()
        {
            try
            {
                string folder = FixedWebView2Directory();
                string version = CoreWebView2Environment.GetAvailableBrowserVersionString(folder);
                if (String.IsNullOrWhiteSpace(version))
                    throw new InvalidOperationException("The WebView2 runtime did not report a version.");
                string locale = WebViewOptions(new DesktopPreferences(BackendHome).Locale).Language;
                TraceStartup("webview2 version: " + version + (folder == null ? " (Evergreen)" : " (packaged)") + ", language=" + locale);
                return 0;
            }
            catch (Exception error)
            {
                TraceStartup("webview2 check failed: " + error.Message);
                return 1;
            }
        }

        private static int CheckBackend()
        {
            try
            {
                using (BackendSession backend = new BackendSession(Console.Error.WriteLine))
                {
                    backend.Start();
                    if (!CheckPage("/", "/studio.js") || !CheckPage("/studio.js", "function boot("))
                        throw new InvalidOperationException("The desktop workbench assets are unavailable.");
                    TraceStartup("backend check passed; desktop workbench assets available");
                    return 0;
                }
            }
            catch (Exception error)
            {
                TraceStartup("backend check failed: " + error.Message);
                Console.Error.WriteLine(error.Message);
                return 1;
            }
        }

        private static bool CheckPage(string path, string marker)
        {
            HttpWebRequest request = (HttpWebRequest)WebRequest.Create(BackendOrigin + path);
            request.Proxy = null;
            request.AllowAutoRedirect = false;
            request.Timeout = request.ReadWriteTimeout = 3000;
            using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
            using (StreamReader reader = new StreamReader(response.GetResponseStream()))
                return response.StatusCode == HttpStatusCode.OK &&
                    reader.ReadToEnd().IndexOf(marker, StringComparison.Ordinal) >= 0;
        }

        private static void RunSingleInstance()
        {
            string name;
            using (SHA256 sha = SHA256.Create())
            {
                string location = BackendHome.TrimEnd(Path.DirectorySeparatorChar).ToUpperInvariant();
                name = @"Local\IKUNStudio-" + BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(location))).Replace("-", "");
            }
            bool first;
            using (EventWaitHandle activate = new EventWaitHandle(false, EventResetMode.AutoReset, name + "-activate"))
            using (Mutex instance = new Mutex(true, name + "-instance", out first))
            {
                if (!first)
                {
                    activate.Set();
                    return;
                }
                RegisteredWaitHandle activation = null;
                try
                {
                    using (BackendSession backend = new BackendSession())
                    {
                        Task ready = Task.Run(new Action(backend.Start));
                        Application.EnableVisualStyles();
                        Application.SetCompatibleTextRenderingDefault(false);
                        using (MainForm form = new MainForm(ready))
                        {
                            form.Shown += delegate
                            {
                                activation = ThreadPool.RegisterWaitForSingleObject(activate, form.RequestRestore, null, Timeout.Infinite, false);
                            };
                            Application.Run(form);
                        }
                    }
                }
                finally
                {
                    if (activation != null) activation.Unregister(null);
                    instance.ReleaseMutex();
                }
            }
        }

        internal static string InstallDir
        {
            get { return Path.GetDirectoryName(typeof(Program).Assembly.Location); }
        }

        internal static string DistDir
        {
            get { return Path.Combine(InstallDir, "dist"); }
        }

        internal static string BackendHome
        {
            get
            {
                string path = Environment.GetEnvironmentVariable("IKUN_HOME");
                return String.IsNullOrWhiteSpace(path) ? DistDir : Path.GetFullPath(path);
            }
        }

        internal static string BackendOrigin
        {
            get { return "http://127.0.0.1:" + BackendPort.ToString(CultureInfo.InvariantCulture); }
        }

        internal static string FindNode()
        {
            string candidate = Environment.GetEnvironmentVariable("IKUN_NODE_EXE");
            if (ValidNode(candidate)) return candidate;
            string configuration = Path.Combine(DistDir, "ikun-node-path.txt");
            try
            {
                if (File.Exists(configuration))
                {
                    candidate = File.ReadAllText(configuration).Trim();
                    if (ValidNode(candidate)) return candidate;
                }
            }
            catch (IOException) { TraceStartup("configured Node path could not be read"); }
            catch (UnauthorizedAccessException) { TraceStartup("configured Node path access denied"); }
            return null;
        }

        private static bool ValidNode(string path)
        {
            return !String.IsNullOrWhiteSpace(path) && Path.IsPathRooted(path) && File.Exists(path)
                && String.Equals(Path.GetFileName(path), "node.exe", StringComparison.OrdinalIgnoreCase);
        }

        internal static bool BackendAlive(int timeoutMs)
        {
            try
            {
                HttpWebRequest request = (HttpWebRequest)WebRequest.Create(BackendOrigin + "/api/health");
                request.Timeout = timeoutMs;
                request.ReadWriteTimeout = timeoutMs;
                request.Proxy = null;
                request.AllowAutoRedirect = false;
                request.KeepAlive = false;
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                using (StreamReader reader = new StreamReader(response.GetResponseStream()))
                {
                    char[] buffer = new char[2048];
                    int length = reader.ReadBlock(buffer, 0, buffer.Length);
                    return response.StatusCode == HttpStatusCode.OK &&
                        Regex.IsMatch(new String(buffer, 0, length), "\"app\"\\s*:\\s*\"ikun-studio\"");
                }
            }
            catch (WebException) { return false; }
            catch (IOException) { return false; }
        }

        internal static bool IsLocalPage(string address)
        {
            Uri uri;
            return Uri.TryCreate(address, UriKind.Absolute, out uri) &&
                uri.Scheme == Uri.UriSchemeHttp && uri.Host == "127.0.0.1" && uri.Port == BackendPort;
        }

        internal static void OpenBrowser(string address)
        {
            Uri uri;
            if (Uri.TryCreate(address, UriKind.Absolute, out uri) &&
                (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
                Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
        }

        internal static void TraceStartup(string milestone)
        {
            string file = Environment.GetEnvironmentVariable("IKUN_STARTUP_TRACE");
            if (String.IsNullOrWhiteSpace(file)) return;
            try { File.AppendAllText(file, DateTime.Now.ToString("o") + " " + milestone + Environment.NewLine); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }

    internal sealed class BackendSession : IDisposable
    {
        private readonly object _gate = new object();
        private readonly CancellationTokenSource _stop = new CancellationTokenSource();
        private readonly CancellationToken _token;
        private readonly Action<string> _diagnostic;
        private Process _process;

        internal BackendSession(Action<string> diagnostic = null)
        {
            _token = _stop.Token;
            _diagnostic = diagnostic;
        }

        internal void Start()
        {
            _token.ThrowIfCancellationRequested();
            if (Program.BackendAlive(1000))
            {
                Program.TraceStartup("existing IKUN backend ready");
                return;
            }

            string source = Path.Combine(Program.InstallDir, "server.mjs");
            string node = File.Exists(source) ? Program.FindNode() : null;
            string bundled = Path.Combine(Program.DistDir, "runtime", "ikun-core.exe");
            if (!File.Exists(bundled)) bundled = Path.Combine(Program.DistDir, "ikun-core.exe");
            string executable = node ?? bundled;
            string runtime = node == null ? "portable" : "configured Node";
            if (!File.Exists(executable))
                throw new InvalidOperationException("找不到工作台后端程序 / IKUN backend executable was not found.");

            ProcessStartInfo start = new ProcessStartInfo(executable, node == null ? "" : "\"" + source + "\"");
            start.WorkingDirectory = Program.DistDir;
            start.UseShellExecute = false;
            start.CreateNoWindow = true;
            start.EnvironmentVariables.Remove("IKUN_EMBEDDED");
            start.EnvironmentVariables["IKUN_NO_OPEN"] = "1";
            start.EnvironmentVariables["IKUN_PORT"] = Program.BackendPort.ToString(CultureInfo.InvariantCulture);
            start.EnvironmentVariables["IKUN_HOME"] = Program.BackendHome;
            using (Process host = Process.GetCurrentProcess())
                start.EnvironmentVariables["IKUN_HOST_PID"] = host.Id.ToString(CultureInfo.InvariantCulture);
            if (_diagnostic != null)
            {
                start.RedirectStandardError = true;
                start.StandardErrorEncoding = Encoding.UTF8;
                _diagnostic("Starting " + runtime + " backend. Source available: " + File.Exists(source));
            }

            lock (_gate)
            {
                _token.ThrowIfCancellationRequested();
                _process = Process.Start(start);
                if (_process == null) throw new InvalidOperationException("The backend process could not be created.");
                if (_diagnostic != null)
                {
                    _process.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e)
                    {
                        if (e.Data != null && Regex.IsMatch(e.Data, "^Error: (?:EPERM|EACCES|ENOENT|EINVAL):"))
                            _diagnostic(e.Data);
                    };
                    _process.BeginErrorReadLine();
                }
                Program.TraceStartup(runtime + " backend process started");
            }

            Stopwatch time = Stopwatch.StartNew();
            while (time.Elapsed < TimeSpan.FromSeconds(12))
            {
                _token.ThrowIfCancellationRequested();
                lock (_gate)
                {
                    _token.ThrowIfCancellationRequested();
                    if (_process.HasExited)
                        throw new InvalidOperationException("后端启动失败 / Backend exit code: 0x" + _process.ExitCode.ToString("X8"));
                }
                if (Program.BackendAlive(450))
                {
                    Program.TraceStartup("backend health verified");
                    return;
                }
                Thread.Sleep(200);
            }
            throw new TimeoutException("等待工作台后端超时 / Timed out waiting for local backend on port " + Program.BackendPort);
        }

        public void Dispose()
        {
            _stop.Cancel();
            lock (_gate)
            {
                if (_process != null)
                {
                    try
                    {
                        if (!_process.HasExited)
                        {
                            _process.Kill();
                            _process.WaitForExit(2000);
                        }
                    }
                    catch (InvalidOperationException) { }
                    catch (Win32Exception) { }
                    finally { _process.Dispose(); _process = null; }
                }
            }
            _stop.Dispose();
        }
    }

    internal sealed class DesktopPreferences
    {
        private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private readonly string _file;
        internal bool CloseToTray = true;
        internal bool Maximized;
        internal Rectangle Bounds;
        internal string Locale = Program.DefaultLocale;
        internal string Theme = "light";

        internal DesktopPreferences(string home)
        {
            _file = Path.Combine(home, "data", "desktop-window.ini");
            try
            {
                if (!File.Exists(_file)) return;
                foreach (string line in File.ReadLines(_file))
                {
                    string[] parts = line.Split(new char[] { '=' }, 2);
                    if (parts.Length != 2) continue;
                    bool value;
                    if (parts[0] == "closeToTray" && Boolean.TryParse(parts[1], out value)) CloseToTray = value;
                    if (parts[0] == "maximized" && Boolean.TryParse(parts[1], out value)) Maximized = value;
                    if (parts[0] == "locale" && parts[1] == "en-US") Locale = "en-US";
                    if (parts[0] == "theme" && (parts[1] == "dark" || parts[1] == "system")) Theme = parts[1];
                    if (parts[0] == "bounds") Bounds = ParseBounds(parts[1]);
                }
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }

        private static Rectangle ParseBounds(string value)
        {
            string[] dimensions = value.Split(',');
            int x, y, width, height;
            return dimensions.Length == 4 && Int32.TryParse(dimensions[0], out x) &&
                Int32.TryParse(dimensions[1], out y) && Int32.TryParse(dimensions[2], out width) &&
                Int32.TryParse(dimensions[3], out height) && width > 0 && height > 0
                ? new Rectangle(x, y, width, height) : Rectangle.Empty;
        }

        internal Rectangle VisibleBounds(Size minimum)
        {
            if (Bounds.IsEmpty) return Rectangle.Empty;
            Rectangle screen = Screen.FromRectangle(Bounds).WorkingArea;
            int width = Math.Min(Math.Max(minimum.Width, Bounds.Width), screen.Width);
            int height = Math.Min(Math.Max(minimum.Height, Bounds.Height), screen.Height);
            int x = Math.Max(screen.Left, Math.Min(Bounds.X, screen.Right - width));
            int y = Math.Max(screen.Top, Math.Min(Bounds.Y, screen.Bottom - height));
            return new Rectangle(x, y, width, height);
        }

        internal void Save()
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_file));
            string temp = _file + "." + Process.GetCurrentProcess().Id + ".tmp";
            try
            {
                File.WriteAllLines(temp, new string[] {
                    "closeToTray=" + CloseToTray,
                    "maximized=" + Maximized,
                    "locale=" + Locale,
                    "theme=" + Theme,
                    "bounds=" + String.Join(",", new int[] { Bounds.X, Bounds.Y, Bounds.Width, Bounds.Height })
                });
                if (File.Exists(_file)) File.Replace(temp, _file, null);
                else File.Move(temp, _file);
            }
            finally
            {
                if (File.Exists(temp)) File.Delete(temp);
            }
        }

        private static string LoginCommand
        {
            get { return "\"" + Application.ExecutablePath + "\" --tray"; }
        }

        internal static bool LaunchAtLogin()
        {
            using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunKey))
            {
                string saved = key == null ? null : key.GetValue(Program.AppTitle) as string;
                return String.Equals(saved, LoginCommand, StringComparison.OrdinalIgnoreCase);
            }
        }

        internal static void SetLaunchAtLogin(bool enabled)
        {
            using (RegistryKey key = Registry.CurrentUser.CreateSubKey(RunKey))
            {
                if (key == null) throw new InvalidOperationException("Windows startup settings are unavailable.");
                string current = key.GetValue(Program.AppTitle) as string;
                if (!String.IsNullOrEmpty(current) && !String.Equals(current, LoginCommand, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException("A different IKUN Studio installation owns the startup entry.");
                if (enabled) key.SetValue(Program.AppTitle, LoginCommand, RegistryValueKind.String);
                else key.DeleteValue(Program.AppTitle, false);
            }
        }
    }

    internal sealed class MainForm : Form
    {
        private WebView2 _view;
        private CoreWebView2Environment _environment;
        private MonitorForm _monitor;
        private readonly Task _backendReady;
        private readonly CancellationTokenSource _closing = new CancellationTokenSource();
        private readonly DesktopPreferences _preferences;
        private readonly SplashPanel _splash;
        private readonly NotifyIcon _tray;
        private readonly ContextMenuStrip _trayMenu;
        private readonly ToolStripMenuItem _restoreItem;
        private readonly ToolStripMenuItem _closeToTrayItem;
        private readonly ToolStripMenuItem _launchAtLoginItem;
        private readonly ToolStripMenuItem _exitItem;
        private readonly Icon _brandIcon;
        private bool _exitRequested;
        private bool _wasMaximized;
        private bool _startupNavigationReady;
        private bool _startupPageReady;
        private bool _startupRevealing;
        private bool _startupFailed;

        internal MainForm(Task backendReady)
        {
            _backendReady = backendReady;
            _preferences = new DesktopPreferences(Program.BackendHome);
            Text = Program.AppTitle;
            AutoScaleDimensions = new SizeF(96, 96);
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(1280, 820);
            MinimumSize = new Size(500, 360);
            FormBorderStyle = FormBorderStyle.Sizable;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.White;

            Rectangle visible = _preferences.VisibleBounds(MinimumSize);
            if (!visible.IsEmpty)
            {
                StartPosition = FormStartPosition.Manual;
                Bounds = visible;
            }
            _wasMaximized = _preferences.Maximized;
            Resize += delegate
            {
                if (WindowState != FormWindowState.Minimized) _wasMaximized = WindowState == FormWindowState.Maximized;
            };
            // Restore maximized state after Windows has a monitor and a real normal placement.
            Shown += OnFirstShow;

            string iconPath = Path.Combine(Program.DistDir, "icon.ico");
            if (File.Exists(iconPath))
            {
                _brandIcon = new Icon(iconPath);
                Icon = _brandIcon;
            }
            _trayMenu = new ContextMenuStrip();
            _restoreItem = new ToolStripMenuItem("", null, delegate { RestoreWindow(); });
            _closeToTrayItem = new ToolStripMenuItem("", null, delegate
            {
                ApplyDesktopUpdate(delegate { SetCloseToTray(!_preferences.CloseToTray); }, true);
            });
            _launchAtLoginItem = new ToolStripMenuItem("", null, delegate
            {
                ApplyDesktopUpdate(delegate { DesktopPreferences.SetLaunchAtLogin(!DesktopPreferences.LaunchAtLogin()); }, true);
            });
            _exitItem = new ToolStripMenuItem("", null, delegate { ExitStudio(); });
            _trayMenu.Items.AddRange(new ToolStripItem[] { _restoreItem, _closeToTrayItem, _launchAtLoginItem, new ToolStripSeparator(), _exitItem });
            _trayMenu.Opening += delegate { RefreshTray(); };
            _tray = new NotifyIcon();
            _tray.Icon = _brandIcon;
            _tray.Text = Program.AppTitle;
            _tray.ContextMenuStrip = _trayMenu;
            _tray.Visible = _brandIcon != null;
            _tray.DoubleClick += delegate { RestoreWindow(); };
            _tray.BalloonTipClicked += delegate { RestoreWindow(); };

            _splash = new SplashPanel(_preferences.Theme, Language("正在准备工作台…", "Preparing your workbench…"));
            _splash.Dock = DockStyle.Fill;
            BackColor = _splash.BackColor;
            Controls.Add(_splash);
            FormClosing += OnFormClosing;
            FormClosed += delegate { Release(); };
        }

        private string Language(string chinese, string english)
        {
            return _preferences.Locale == "en-US" ? english : chinese;
        }

        private async void OnFirstShow(object sender, EventArgs e)
        {
            Shown -= OnFirstShow;
            Program.TraceStartup("native window created");
            if (_preferences.Maximized) WindowState = FormWindowState.Maximized;
            if (Program.StartInTray && _tray.Visible) Hide();
            try
            {
                await _backendReady;
                if (_closing.IsCancellationRequested || IsDisposed) return;
                await ShowWebView();
            }
            catch (Exception error)
            {
                Program.TraceStartup("startup error: " + error.GetType().Name + " (0x" + error.HResult.ToString("X8") + ")");
                if (!_closing.IsCancellationRequested && !IsDisposed) ShowFailure(error.Message);
                if (Program.ShotExit && !_closing.IsCancellationRequested && !IsDisposed) ExitStudio();
            }
        }

        private async Task ShowWebView()
        {
            string profile = Environment.GetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER");
            if (String.IsNullOrWhiteSpace(profile)) profile = Path.Combine(Program.BackendHome, "ikun-data", "WebView2");
            try { Directory.CreateDirectory(profile); }
            catch (Exception error)
            {
                if (!(error is IOException) && !(error is UnauthorizedAccessException)) throw;
                profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "IKUN Studio", "WebView2");
                Directory.CreateDirectory(profile);
            }
            Program.TraceStartup("initializing WebView2");
            CoreWebView2EnvironmentOptions options = Program.WebViewOptions(_preferences.Locale);
            Task<CoreWebView2Environment> environmentTask = CoreWebView2Environment.CreateAsync(Program.FixedWebView2Directory(), profile, options);
            if (await Task.WhenAny(environmentTask, Task.Delay(12000)) != environmentTask)
                throw new TimeoutException(Language("WebView2 运行时未在规定时间内响应。", "The WebView2 runtime did not respond in time."));
            CoreWebView2Environment environment = await environmentTask;
            _environment = environment;
            if (_closing.IsCancellationRequested || IsDisposed) return;
            _view = new WebView2();
            _view.Dock = DockStyle.Fill;
            _view.TabStop = false;
            _view.DefaultBackgroundColor = _splash.BackColor;
            Controls.Add(_view);
            _splash.BringToFront();
            Task initialize = _view.EnsureCoreWebView2Async(environment);
            if (await Task.WhenAny(initialize, Task.Delay(12000)) != initialize)
                throw new TimeoutException(Language("WebView2 窗口初始化超时。", "Timed out while initializing the WebView2 window."));
            await initialize;
            if (_closing.IsCancellationRequested || IsDisposed) return;
            _view.AllowExternalDrop = true;
            _view.CoreWebView2.Settings.AreDevToolsEnabled = false;
            _view.CoreWebView2.Settings.AreHostObjectsAllowed = false;
            _view.CoreWebView2.Settings.IsStatusBarEnabled = false;
            _view.CoreWebView2.Settings.AreDefaultContextMenusEnabled = true;
            _view.CoreWebView2.NavigationStarting += OnNavigationStarting;
            _view.CoreWebView2.NewWindowRequested += OnNewWindowRequested;
            _view.CoreWebView2.WebMessageReceived += OnWebMessage;
            _view.CoreWebView2.NavigationCompleted += OnNavigationCompleted;
            await _view.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync("window.__ikunNativeSplash = true;");
            if (_closing.IsCancellationRequested || IsDisposed) return;
            _view.CoreWebView2.Navigate(Program.BackendOrigin + "/");
        }

        private void OnNavigationStarting(object sender, CoreWebView2NavigationStartingEventArgs e)
        {
            if (Program.IsLocalPage(e.Uri)) return;
            e.Cancel = true;
            if (e.IsUserInitiated) TryOpenLink(e.Uri);
        }

        private async void OnNavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs e)
        {
            if (!e.IsSuccess)
            {
                if (_startupNavigationReady || _startupFailed || _closing.IsCancellationRequested || IsDisposed) return;
                Program.TraceStartup("WebView2 navigation failed: " + e.WebErrorStatus);
                ShowFailure(Language("工作台页面加载失败。", "The workbench could not be loaded.") + " " + e.WebErrorStatus);
                if (Program.ShotExit) ExitStudio();
                return;
            }
            Program.TraceStartup("WebView2 page loaded");
            if (_startupNavigationReady)
            {
                SendDesktopSettings(null);
                return;
            }
            _startupNavigationReady = true;
            TryRevealStartup();
            if (_startupRevealing) return;

            // If page scripts fail to signal readiness, the workbench remains reachable.
            await Task.Delay(8500);
            if (_startupRevealing || _startupFailed || _closing.IsCancellationRequested || IsDisposed) return;
            _startupPageReady = true;
            TryRevealStartup();
        }

        private void TryRevealStartup()
        {
            if (!_startupNavigationReady || !_startupPageReady || _startupRevealing || _startupFailed ||
                _closing.IsCancellationRequested || IsDisposed) return;
            _startupRevealing = true;
            Program.TraceStartup("basketball opening started");
            _splash.Reveal(CompleteStartup);
        }

        private async void CompleteStartup()
        {
            if (_startupFailed || _closing.IsCancellationRequested || IsDisposed) return;
            _splash.Visible = false;
            _view.BringToFront();
            _view.TabStop = true;
            if (Visible && WindowState != FormWindowState.Minimized) _view.Focus();
            Program.TraceStartup("basketball opening finished");
            SendDesktopSettings(null);
            if (Program.ShotPath == null) return;
            string screenshot = Program.ShotPath;
            Program.ShotPath = null;
            try
            {
                await Task.Delay(700);
                if (IsDisposed || _closing.IsCancellationRequested) return;
                using (FileStream stream = new FileStream(screenshot, FileMode.Create, FileAccess.Write))
                {
                    await _view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, stream);
                }
                Program.TraceStartup("screenshot saved");
            }
            catch (Exception error)
            {
                Program.TraceStartup("screenshot error: " + error.GetType().Name);
            }
            finally { if (Program.ShotExit && !IsDisposed) ExitStudio(); }
        }

        private void OnNewWindowRequested(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            e.Handled = true;
            if (e.IsUserInitiated) TryOpenLink(e.Uri);
        }

        private static void TryOpenLink(string address)
        {
            try { Program.OpenBrowser(address); }
            catch (Exception) { }
        }

        private void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            if (!Program.IsLocalPage(e.Source)) return;
            string message;
            try { message = e.TryGetWebMessageAsString(); }
            catch (ArgumentException) { return; }
            switch (message)
            {
                case "ikun:desktop:boot-ready":
                    _startupPageReady = true;
                    TryRevealStartup();
                    break;
                case "ikun:desktop:get": SendDesktopSettings(null); break;
                case "ikun:desktop:close-to-tray:true": ApplyDesktopUpdate(delegate { SetCloseToTray(true); }, false); break;
                case "ikun:desktop:close-to-tray:false": ApplyDesktopUpdate(delegate { SetCloseToTray(false); }, false); break;
                case "ikun:desktop:launch-at-login:true": ApplyDesktopUpdate(delegate { DesktopPreferences.SetLaunchAtLogin(true); }, false); break;
                case "ikun:desktop:launch-at-login:false": ApplyDesktopUpdate(delegate { DesktopPreferences.SetLaunchAtLogin(false); }, false); break;
                case "ikun:desktop:locale:zh-CN": SetLocale("zh-CN"); break;
                case "ikun:desktop:locale:en-US": SetLocale("en-US"); break;
                case "ikun:desktop:theme:light": SetTheme("light"); break;
                case "ikun:desktop:theme:dark": SetTheme("dark"); break;
                case "ikun:desktop:theme:system": SetTheme("system"); break;
                case "ikun:desktop:menu": OpenDesktopMenu(); break;
                default:
                    if (message.StartsWith("ikun:desktop:open-oauth:", StringComparison.Ordinal))
                    {
                        string address = message.Substring("ikun:desktop:open-oauth:".Length);
                        Uri oauth;
                        if (address.Length <= 8192 && Uri.TryCreate(address, UriKind.Absolute, out oauth) &&
                            oauth.Scheme == Uri.UriSchemeHttps && String.IsNullOrEmpty(oauth.UserInfo)) TryOpenLink(oauth.AbsoluteUri);
                    }
                    else if (message.StartsWith("ikun:monitor:open:", StringComparison.Ordinal)) OpenMonitor(message.Substring("ikun:monitor:open:".Length));
                    else if (message.StartsWith("ikun:notify:", StringComparison.Ordinal)) ShowNotice(message.Substring("ikun:notify:".Length));
                    else if (message.StartsWith("ikun:desktop:zoom:", StringComparison.Ordinal)) SetZoom(message.Substring("ikun:desktop:zoom:".Length));
                    break;
            }
        }

        // 设置页「界面大小」：用 WebView2 原生缩放，页面坐标与鼠标保持一致。
        private void SetZoom(string value)
        {
            double factor;
            if (!double.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out factor)) return;
            if (factor < 0.5 || factor > 2.0 || _view == null) return;
            if (Math.Abs(_view.ZoomFactor - factor) > 0.001) _view.ZoomFactor = factor;
        }

        // 任务完成提醒：标题和正文用换行分隔，以托盘气泡显示，点击后回到工作台。
        private void ShowNotice(string payload)
        {
            if (!_tray.Visible || string.IsNullOrEmpty(payload)) return;
            int split = payload.IndexOf('\n');
            string title = split < 0 ? Program.AppTitle : payload.Substring(0, split);
            string text = split < 0 ? payload : payload.Substring(split + 1);
            if (title.Length > 60) title = title.Substring(0, 60);
            if (text.Length > 250) text = text.Substring(0, 250);
            if (text.Length == 0) text = title;
            _tray.ShowBalloonTip(6000, title, text, ToolTipIcon.Info);
        }

        private void OpenMonitor(string platform)
        {
            MonitorTarget target = MonitorTarget.Find(platform);
            if (target == null || _environment == null) return;
            if (_monitor != null && !_monitor.IsDisposed)
            {
                if (_monitor.Platform == platform)
                {
                    _monitor.Activate();
                    return;
                }
                _monitor.Close();
            }
            _monitor = new MonitorForm(_environment, target, _brandIcon, Language(target.ChineseName, target.EnglishName), _preferences.Locale == "en-US");
            _monitor.Progress += delegate(string name, int works, bool finished)
            {
                if (_view == null || _view.CoreWebView2 == null || !Program.IsLocalPage(_view.CoreWebView2.Source)) return;
                _view.CoreWebView2.PostWebMessageAsString("{\"type\":\"ikun:monitor:progress\",\"platform\":" + JsonString(name) +
                    ",\"works\":" + works.ToString(CultureInfo.InvariantCulture) + ",\"finished\":" + (finished ? "true" : "false") + "}");
            };
            _monitor.Show(this);
        }

        // 只记下主题供下次启动的闪屏使用，不影响当前窗口
        private void SetTheme(string theme)
        {
            if (theme == _preferences.Theme) return;
            _preferences.Theme = theme;
            try { SaveWindow(); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }

        private void SetLocale(string locale)
        {
            if (locale == _preferences.Locale) return;
            ApplyDesktopUpdate(delegate
            {
                string previous = _preferences.Locale;
                _preferences.Locale = locale;
                try { SaveWindow(); }
                catch { _preferences.Locale = previous; throw; }
            }, false);
        }

        private void SetCloseToTray(bool enabled)
        {
            if (enabled && !_tray.Visible)
                throw new InvalidOperationException(Language("找不到应用原始图标，无法启用托盘。", "The original application icon is required for the system tray."));
            bool previous = _preferences.CloseToTray;
            _preferences.CloseToTray = enabled;
            try { SaveWindow(); }
            catch { _preferences.CloseToTray = previous; throw; }
        }

        private void ApplyDesktopUpdate(Action operation, bool showDialog)
        {
            string error = null;
            try
            {
                operation();
                RefreshTray();
            }
            catch (Exception failure) { error = failure.Message; }
            SendDesktopSettings(error);
            if (showDialog && error != null)
                MessageBox.Show(this, error, Program.AppTitle, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }

        private static string JsonString(string value)
        {
            StringBuilder result = new StringBuilder("\"");
            foreach (char character in value)
            {
                if (character == '"' || character == '\\') result.Append('\\').Append(character);
                else if (character < ' ') result.Append("\\u").Append(((int)character).ToString("x4"));
                else result.Append(character);
            }
            return result.Append('"').ToString();
        }

        private static bool LaunchAtLogin()
        {
            try { return DesktopPreferences.LaunchAtLogin(); }
            catch (Exception) { return false; }
        }

        private void SendDesktopSettings(string error)
        {
            if (_view == null || _view.CoreWebView2 == null || !Program.IsLocalPage(_view.CoreWebView2.Source)) return;
            string json = "{\"type\":\"ikun:desktop:settings\",\"closeToTray\":" +
                (_preferences.CloseToTray && _tray.Visible ? "true" : "false") +
                ",\"launchAtLogin\":" + (LaunchAtLogin() ? "true" : "false") +
                ",\"locale\":" + JsonString(_preferences.Locale) + ",\"monitor\":true,\"notify\":true" +
                (error == null ? "" : ",\"error\":" + JsonString(error)) + "}";
            _view.CoreWebView2.PostWebMessageAsString(json);
        }

        private void RefreshTray()
        {
            _restoreItem.Text = Language("打开工作台", "Open workbench");
            _closeToTrayItem.Text = Language("关闭窗口时保留在托盘", "Keep running in tray when closed");
            _closeToTrayItem.Checked = _preferences.CloseToTray;
            _closeToTrayItem.Enabled = _tray.Visible;
            _launchAtLoginItem.Text = Language("登录 Windows 时启动", "Start when I sign in to Windows");
            _launchAtLoginItem.Checked = LaunchAtLogin();
            _exitItem.Text = Language("退出 IKUN Studio", "Exit IKUN Studio");
        }

        private void OpenDesktopMenu()
        {
            RefreshTray();
            _trayMenu.Show(this, new Point(12, 12));
        }

        protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
        {
            if (keyData == (Keys.Alt | Keys.F12))
            {
                OpenDesktopMenu();
                return true;
            }
            return base.ProcessCmdKey(ref msg, keyData);
        }

        private void ShowFailure(string error)
        {
            _startupFailed = true;
            _splash.ShowError(Language("启动工作台失败", "Unable to start the workbench"), error);
            _splash.Visible = true;
            if (_view != null) _view.Visible = false;
            _splash.BringToFront();
        }

        private void SaveWindow()
        {
            if (WindowState != FormWindowState.Minimized)
            {
                _wasMaximized = WindowState == FormWindowState.Maximized;
                _preferences.Maximized = _wasMaximized;
            }
            Rectangle bounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            if (bounds.Width > 0 && bounds.Height > 0) _preferences.Bounds = bounds;
            _preferences.Save();
        }

        private void RestoreWindow()
        {
            Show();
            if (WindowState == FormWindowState.Minimized || _wasMaximized)
                WindowState = _wasMaximized ? FormWindowState.Maximized : FormWindowState.Normal;
            Activate();
        }

        internal void RequestRestore(object state, bool timedOut)
        {
            if (IsDisposed || !IsHandleCreated) return;
            try { BeginInvoke(new Action(RestoreWindow)); }
            catch (InvalidOperationException) { }
        }

        private void ExitStudio()
        {
            _exitRequested = true;
            Close();
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            Program.TraceStartup("close request: " + e.CloseReason);
            try { SaveWindow(); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            if (!_exitRequested && e.CloseReason == CloseReason.UserClosing && _preferences.CloseToTray && _tray.Visible)
            {
                e.Cancel = true;
                Hide();
                Program.TraceStartup("window hidden to tray");
                return;
            }
            _closing.Cancel();
        }

        private void Release()
        {
            if (_monitor != null && !_monitor.IsDisposed) _monitor.Close();
            _tray.Visible = false;
            _tray.Dispose();
            _trayMenu.Dispose();
            if (_view != null) _view.Dispose();
            if (_brandIcon != null) _brandIcon.Dispose();
        }
    }

    internal sealed class MonitorTarget
    {
        internal string Id;
        internal string ChineseName;
        internal string EnglishName;
        internal string Url;
        internal string[] Hosts;

        private static readonly MonitorTarget[] All = new MonitorTarget[]
        {
            new MonitorTarget { Id = "douyin", ChineseName = "抖音创作者中心", EnglishName = "Douyin Creator Center", Url = "https://creator.douyin.com/creator-micro/content/manage", Hosts = new string[] { "douyin.com" } },
            new MonitorTarget { Id = "xiaohongshu", ChineseName = "小红书创作服务平台", EnglishName = "Xiaohongshu Creator", Url = "https://creator.xiaohongshu.com/new/note-manager", Hosts = new string[] { "xiaohongshu.com" } },
            new MonitorTarget { Id = "bilibili", ChineseName = "B站创作中心", EnglishName = "Bilibili Creator Center", Url = "https://member.bilibili.com/platform/upload-manager/article", Hosts = new string[] { "bilibili.com" } },
            new MonitorTarget { Id = "youtube", ChineseName = "YouTube 工作室", EnglishName = "YouTube Studio", Url = "https://studio.youtube.com/", Hosts = new string[] { "youtube.com" } }
        };

        internal static MonitorTarget Find(string id)
        {
            foreach (MonitorTarget target in All) if (target.Id == id) return target;
            return null;
        }

        internal bool Owns(string address)
        {
            Uri uri;
            if (!Uri.TryCreate(address, UriKind.Absolute, out uri) || uri.Scheme != Uri.UriSchemeHttps) return false;
            foreach (string host in Hosts)
                if (uri.Host == host || uri.Host.EndsWith("." + host, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }
    }

    /// <summary>
    /// 在独立窗口中打开平台创作者中心。用户自己登录后，页面加载的作品数据接口（JSON）
    /// 会转交本机后端解析，凭据和 Cookie 只保存在本机 WebView2 资料目录中。
    /// </summary>
    internal sealed class MonitorForm : Form
    {
        private const int BodyLimit = 4 * 1024 * 1024;
        private readonly CoreWebView2Environment _environment;
        private readonly MonitorTarget _target;
        private readonly string _title;
        private readonly bool _english;
        private readonly WebView2 _view;
        private readonly Label _status;
        private int _works;
        private int _responses;

        internal delegate void ProgressHandler(string platform, int works, bool finished);
        internal event ProgressHandler Progress;
        internal string Platform { get { return _target.Id; } }

        internal MonitorForm(CoreWebView2Environment environment, MonitorTarget target, Icon icon, string title, bool english)
        {
            _environment = environment;
            _target = target;
            _title = title;
            _english = english;
            Text = title;
            if (icon != null) Icon = icon;
            AutoScaleDimensions = new SizeF(96, 96);
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(1180, 800);
            MinimumSize = new Size(640, 480);
            StartPosition = FormStartPosition.CenterParent;

            _status = new Label();
            _status.Dock = DockStyle.Top;
            _status.Height = 34;
            _status.Padding = new Padding(12, 0, 12, 0);
            _status.TextAlign = ContentAlignment.MiddleLeft;
            _status.BackColor = Color.FromArgb(229, 238, 251);
            _status.ForeColor = Color.FromArgb(32, 42, 56);
            _status.Font = new Font("Microsoft YaHei UI", 9.5f);
            _status.Text = Say("请在下方登录账号，然后打开作品管理或数据页面，工作台会自动同步作品数据。登录信息只保存在本机。",
                "Sign in below, then open the content or analytics page. Data syncs automatically and your sign-in stays on this PC.");

            _view = new WebView2();
            _view.Dock = DockStyle.Fill;
            Controls.Add(_view);
            Controls.Add(_status);
            Shown += OnShown;
            FormClosed += delegate
            {
                ProgressHandler handler = Progress;
                if (handler != null) handler(_target.Id, _works, true);
                _view.Dispose();
            };
        }

        private string Say(string chinese, string english)
        {
            return _english ? english : chinese;
        }

        private async void OnShown(object sender, EventArgs e)
        {
            try
            {
                await _view.EnsureCoreWebView2Async(_environment);
                if (IsDisposed) return;
                _view.CoreWebView2.Settings.AreDevToolsEnabled = false;
                _view.CoreWebView2.Settings.AreHostObjectsAllowed = false;
                _view.CoreWebView2.Settings.IsWebMessageEnabled = false;
                _view.CoreWebView2.NewWindowRequested += OnNewWindow;
                _view.CoreWebView2.WebResourceResponseReceived += OnResponse;
                _view.CoreWebView2.Navigate(_target.Url);
            }
            catch (Exception error)
            {
                _status.Text = Say("无法打开登录窗口：", "Unable to open the sign-in window: ") + error.Message;
            }
        }

        private void OnNewWindow(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            // 登录弹窗（扫码、第三方授权）在同一窗口内打开，保持登录状态写入同一资料目录。
            e.Handled = true;
            if (!String.IsNullOrEmpty(e.Uri)) _view.CoreWebView2.Navigate(e.Uri);
        }

        private async void OnResponse(object sender, CoreWebView2WebResourceResponseReceivedEventArgs e)
        {
            try
            {
                string address = e.Request.Uri;
                if (!_target.Owns(address) || e.Response.StatusCode != 200) return;
                CoreWebView2HttpResponseHeaders headers = e.Response.Headers;
                if (!headers.Contains("content-type")) return;
                string type = headers.GetHeader("content-type");
                if (type == null || type.IndexOf("json", StringComparison.OrdinalIgnoreCase) < 0) return;
                Stream content = await e.Response.GetContentAsync();
                if (content == null) return;
                string body;
                using (content)
                using (MemoryStream buffer = new MemoryStream())
                {
                    byte[] chunk = new byte[81920];
                    int read;
                    while ((read = content.Read(chunk, 0, chunk.Length)) > 0)
                    {
                        buffer.Write(chunk, 0, read);
                        if (buffer.Length > BodyLimit) return;
                    }
                    body = Encoding.UTF8.GetString(buffer.ToArray());
                }
                if (body.Length < 20) return;
                string payload = "{\"platform\":" + Quote(_target.Id) + ",\"url\":" + Quote(address) + ",\"body\":" + Quote(body) + "}";
                int found = await Task.Run(delegate { return Forward(payload); });
                if (found <= 0 || IsDisposed) return;
                _works = found;
                _responses++;
                _status.Text = Say("已同步 " + _responses + " 批数据，看板里共有 " + _works + " 条作品。可以继续翻页加载更多，完成后关闭窗口。",
                    "Synced " + _responses + " batch(es); " + _works + " item(s) on the dashboard. Keep paging to load more, then close this window.");
                Text = _title + " · " + _works;
                ProgressHandler handler = Progress;
                if (handler != null) handler(_target.Id, _works, false);
            }
            catch (Exception)
            {
                // 单个响应读取失败不影响页面使用。
            }
        }

        private static int Forward(string payload)
        {
            try
            {
                HttpWebRequest request = (HttpWebRequest)WebRequest.Create(Program.BackendOrigin + "/api/monitor/ingest");
                request.Method = "POST";
                request.ContentType = "application/json; charset=utf-8";
                request.Timeout = 15000;
                request.Proxy = null;
                byte[] bytes = Encoding.UTF8.GetBytes(payload);
                request.ContentLength = bytes.Length;
                using (Stream stream = request.GetRequestStream()) stream.Write(bytes, 0, bytes.Length);
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
                {
                    string text = reader.ReadToEnd();
                    Match works = Regex.Match(text, "\"works\"\\s*:\\s*(\\d+)");
                    Match total = Regex.Match(text, "\"total\"\\s*:\\s*(\\d+)");
                    if (!works.Success || works.Groups[1].Value == "0" || !total.Success) return 0;
                    return Int32.Parse(total.Groups[1].Value, CultureInfo.InvariantCulture);
                }
            }
            catch (Exception)
            {
                return 0;
            }
        }

        private static string Quote(string value)
        {
            StringBuilder result = new StringBuilder(value.Length + 16);
            result.Append('"');
            foreach (char character in value)
            {
                switch (character)
                {
                    case '"': result.Append("\\\""); break;
                    case '\\': result.Append("\\\\"); break;
                    case '\n': result.Append("\\n"); break;
                    case '\r': result.Append("\\r"); break;
                    case '\t': result.Append("\\t"); break;
                    default:
                        if (character < ' ' || character == '\u2028' || character == '\u2029') result.Append("\\u").Append(((int)character).ToString("x4"));
                        else result.Append(character);
                        break;
                }
            }
            return result.Append('"').ToString();
        }
    }
}
