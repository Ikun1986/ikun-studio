// IKUN Studio 根目录启动器：放在项目文件夹最外层，双击后启动 dist\ikun.exe（桌面窗口、后端和单实例都由它负责），然后自己退出。
// 桌面程序依赖的 WebView2 DLL、运行时和数据都留在 dist 里，根目录只多这一个 exe。
// 启动前检查本机是否还有旧版本的后端在占用端口（程序更新后旧进程没退出时，新界面连到旧接口会卡住）：有的话先关掉旧后端和旧窗口。
// 还会清掉项目里程序文件的「来自网络」标记（Zone.Identifier），之后双击不再弹「无法验证发布者」的安全警告。
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Text;
using System.Windows.Forms;

[assembly: AssemblyTitle("IKUN Studio")]
[assembly: AssemblyProduct("IKUN Studio")]
[assembly: AssemblyDescription("IKUN Studio 启动器")]
[assembly: AssemblyVersion("2.9.2.0")]
[assembly: AssemblyFileVersion("2.9.2.0")]

namespace IkunStudio
{
    internal static class Launcher
    {
        [STAThread]
        private static int Main(string[] args)
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string dist = Path.Combine(root, "dist");
            string host = Path.Combine(dist, "ikun.exe");
            if (!File.Exists(host))
            {
                MessageBox.Show(
                    "还没有生成桌面程序 dist\\ikun.exe。\n请先双击同一文件夹里的 setup.cmd 完成配置，然后再打开 IKUN Studio。\n\n" +
                    "The desktop host dist\\ikun.exe is missing. Run setup.cmd in this folder first.",
                    "IKUN Studio", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return 1;
            }
            try { Unblock(root); } catch (Exception) { /* 清理失败不影响启动 */ }
            try { CloseStaleBackend(root, dist); } catch (Exception) { /* 检查失败不影响启动 */ }
            try
            {
                ProcessStartInfo start = new ProcessStartInfo(host, JoinArguments(args));
                start.WorkingDirectory = dist;
                start.UseShellExecute = false;
                Process.Start(start);
                return 0;
            }
            catch (Exception error)
            {
                MessageBox.Show("无法启动 dist\\ikun.exe：" + error.Message + "\n\nCould not start dist\\ikun.exe: " + error.Message,
                    "IKUN Studio", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool DeleteFile(string path);

        /// <summary>删除文件的 Zone.Identifier 数据流（相当于属性里的「解除锁定」）。只处理项目里的程序和脚本，不碰用户数据。</summary>
        private static void Unblock(string root)
        {
            string[] patterns = { "*.exe", "*.dll", "*.cmd", "*.bat", "*.ps1", "*.mjs", "*.cjs", "*.js", "*.json", "*.html", "*.css", "*.md" };
            string[] folders = { root, Path.Combine(root, "dist"), Path.Combine(root, "dist", "runtime"), Path.Combine(root, "build"), Path.Combine(root, "desktop"),
                Path.Combine(root, "public"), Path.Combine(root, "config"), Path.Combine(root, "docs"), Path.Combine(root, "tests") };
            foreach (string folder in folders)
            {
                if (!Directory.Exists(folder)) continue;
                foreach (string pattern in patterns)
                {
                    foreach (string file in Directory.GetFiles(folder, pattern, SearchOption.TopDirectoryOnly))
                        DeleteFile(file + ":Zone.Identifier");
                }
            }
        }

        /// <summary>端口上的后端版本和 package.json 不一致时，关掉旧后端和正在用它的旧窗口。</summary>
        private static void CloseStaleBackend(string root, string dist)
        {
            string packageFile = Path.Combine(root, "package.json");
            if (!File.Exists(packageFile)) return;
            Match expected = Regex.Match(File.ReadAllText(packageFile), "\"version\"\\s*:\\s*\"([^\"]+)\"");
            if (!expected.Success) return;
            int port = 5178;
            int configured;
            if (Int32.TryParse(Environment.GetEnvironmentVariable("IKUN_PORT"), out configured) && configured > 0 && configured <= 65535) port = configured;
            string body;
            try
            {
                HttpWebRequest request = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/health");
                request.Timeout = 1500;
                request.ReadWriteTimeout = 1500;
                request.Proxy = null;
                using (WebResponse response = request.GetResponse())
                using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
                    body = reader.ReadToEnd();
            }
            catch (WebException) { return; } // 没有后端在跑，正常启动
            if (!Regex.IsMatch(body, "\"app\"\\s*:\\s*\"ikun-studio\"")) return;
            Match running = Regex.Match(body, "\"version\"\\s*:\\s*\"([^\"]+)\"");
            if (running.Success && running.Groups[1].Value == expected.Groups[1].Value) return;

            // 旧窗口先关（它连着旧后端），再关监听端口的旧后端
            string distFull = Path.GetFullPath(dist).TrimEnd('\\') + "\\";
            foreach (Process window in Process.GetProcessesByName("ikun"))
            {
                try
                {
                    string file = window.MainModule.FileName;
                    if (file.StartsWith(distFull, StringComparison.OrdinalIgnoreCase)) { window.Kill(); window.WaitForExit(3000); }
                }
                catch (Exception) { }
                finally { window.Dispose(); }
            }
            int pid = ListeningPid(port);
            if (pid <= 0 || pid == Process.GetCurrentProcess().Id) return;
            string name = "";
            string path = "";
            try
            {
                using (Process backend = Process.GetProcessById(pid))
                {
                    name = backend.ProcessName;
                    try { path = backend.MainModule.FileName; } catch (Exception) { }
                    string rootFull = Path.GetFullPath(root).TrimEnd('\\') + "\\";
                    string lower = name.ToLowerInvariant();
                    // 只关工作台自己的后端：node / ikun-core / 项目文件夹里的程序
                    if (lower == "node" || lower == "ikun-core" || lower == "ikun" || path.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase))
                    {
                        backend.Kill();
                        backend.WaitForExit(5000);
                    }
                }
            }
            catch (Exception) { }
            // 等端口真正空出来，再启动新的桌面程序；关不掉就告诉用户怎么手动处理
            for (int i = 0; i < 20; i++)
            {
                if (ListeningPid(port) <= 0) return;
                System.Threading.Thread.Sleep(250);
            }
            MessageBox.Show(
                "端口 " + port + " 上还有一个旧版本（" + (running.Success ? running.Groups[1].Value : "未知") + "）的工作台后台在运行，没能自动关闭。\n" +
                "请打开任务管理器，在「详细信息」里结束进程 " + (name.Length > 0 ? name + ".exe" : "") + "（PID " + pid + "）" + (path.Length > 0 ? "\n" + path : "") + "\n然后重新打开 IKUN Studio。",
                "IKUN Studio", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }

        [DllImport("iphlpapi.dll", SetLastError = true)]
        private static extern uint GetExtendedTcpTable(IntPtr table, ref int size, bool sort, int family, int tableClass, uint reserved);

        /// <summary>找到在 port 上监听的进程号（IPv4，系统 API，不受系统语言影响）。</summary>
        private static int ListeningPid(int port)
        {
            const int AF_INET = 2;
            const int TCP_TABLE_OWNER_PID_LISTENER = 3;
            int size = 0;
            GetExtendedTcpTable(IntPtr.Zero, ref size, false, AF_INET, TCP_TABLE_OWNER_PID_LISTENER, 0);
            IntPtr buffer = Marshal.AllocHGlobal(size);
            try
            {
                if (GetExtendedTcpTable(buffer, ref size, false, AF_INET, TCP_TABLE_OWNER_PID_LISTENER, 0) != 0) return 0;
                int count = Marshal.ReadInt32(buffer);
                for (int i = 0; i < count; i++)
                {
                    IntPtr row = new IntPtr(buffer.ToInt64() + 4 + i * 24);
                    int raw = Marshal.ReadInt32(row, 8);
                    int local = ((raw & 0xFF) << 8) | ((raw >> 8) & 0xFF);
                    if (local == port) return Marshal.ReadInt32(row, 20);
                }
            }
            finally { Marshal.FreeHGlobal(buffer); }
            return 0;
        }

        /// <summary>按 Windows 命令行规则重新拼接参数（处理空格、引号和末尾反斜杠）。</summary>
        private static string JoinArguments(string[] args)
        {
            StringBuilder line = new StringBuilder();
            foreach (string arg in args)
            {
                if (line.Length > 0) line.Append(' ');
                if (arg.Length > 0 && arg.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) { line.Append(arg); continue; }
                line.Append('"');
                int slashes = 0;
                foreach (char c in arg)
                {
                    if (c == '\\') { slashes++; continue; }
                    if (c == '"') { line.Append('\\', slashes * 2 + 1); line.Append('"'); }
                    else { line.Append('\\', slashes); line.Append(c); }
                    slashes = 0;
                }
                line.Append('\\', slashes * 2);
                line.Append('"');
            }
            return line.ToString();
        }
    }
}
