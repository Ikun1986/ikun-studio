using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using Microsoft.Win32;

namespace IkunStudio
{
    internal sealed class SplashPanel : Control
    {
        private const double MoveMs = 170;
        private const double RevealMs = 510;
        private readonly Timer _timer = new Timer();
        private readonly Stopwatch _clock = Stopwatch.StartNew();
        private readonly bool _dark;
        private readonly bool _animate;
        private readonly string _status;
        private string _errorTitle;
        private string _errorDetail;
        private double _revealStart = -1;
        private Action _complete;
        private bool _finished;

        internal SplashPanel(string theme, string status)
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            _dark = theme == "dark" || (theme == "system" && SystemPrefersDark());
            _animate = SystemInformation.IsMenuAnimationEnabled &&
                SystemInformation.IsMinimizeRestoreAnimationEnabled;
            _status = status;
            BackColor = Background(_dark);
            _timer.Interval = 16;
            _timer.Tick += Advance;
            if (_animate) _timer.Start();
        }

        internal void ShowError(string title, string detail)
        {
            _timer.Stop();
            _complete = null;
            _revealStart = -1;
            _errorTitle = title;
            _errorDetail = detail;
            Region = null;
            Invalidate();
        }

        internal void Reveal(Action complete)
        {
            if (_finished || _revealStart >= 0) return;
            _complete = complete;
            if (!_animate || !CanShowTransition())
            {
                FinishReveal();
                return;
            }
            _revealStart = _clock.Elapsed.TotalMilliseconds;
            _timer.Start();
            Invalidate();
        }

        private bool CanShowTransition()
        {
            Form form = FindForm();
            return Visible && (form == null || form.WindowState != FormWindowState.Minimized);
        }

        private void Advance(object sender, EventArgs e)
        {
            if (_revealStart >= 0)
            {
                double elapsed = _clock.Elapsed.TotalMilliseconds - _revealStart;
                if (elapsed >= RevealMs || !CanShowTransition())
                {
                    FinishReveal();
                    return;
                }
                if (elapsed >= MoveMs && Width > 0 && Height > 0)
                {
                    using (GraphicsPath cutout = Opening(ClientRectangle, elapsed))
                    {
                        if (cutout != null)
                        {
                            Region panel = new Region(ClientRectangle);
                            panel.Exclude(cutout);
                            Region = panel;
                        }
                    }
                }
            }
            if (Visible) Invalidate();
        }

        private void FinishReveal()
        {
            _timer.Stop();
            _finished = true;
            Visible = false;
            Region = null;
            Action complete = _complete;
            _complete = null;
            if (complete != null) complete();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            double elapsed = _clock.Elapsed.TotalMilliseconds;
            double bounce = _revealStart >= 0 ? _revealStart : elapsed;
            if (!_animate || _errorTitle != null) bounce = 0;
            DrawFrame(e.Graphics, ClientRectangle, _dark, _status, bounce / 1000,
                _revealStart < 0 ? -1 : elapsed - _revealStart, _errorTitle, _errorDetail);
        }

        // revealElapsedMs < 0 draws the bounce; otherwise it draws the opening transition.
        internal static void DrawFrame(Graphics graphics, Rectangle bounds, bool dark, string status,
            double bounceSeconds, double revealElapsedMs, string errorTitle, string errorDetail)
        {
            if (bounds.Width <= 0 || bounds.Height <= 0) return;
            GraphicsState state = graphics.Save();
            try
            {
                graphics.SmoothingMode = SmoothingMode.None;
                using (GraphicsPath cutout = Opening(bounds, revealElapsedMs))
                    if (cutout != null) graphics.SetClip(cutout, CombineMode.Exclude);
                using (SolidBrush fill = new SolidBrush(Background(dark))) graphics.FillRectangle(fill, bounds);
                graphics.SmoothingMode = SmoothingMode.AntiAlias;
                graphics.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
                float scale = Math.Min(graphics.DpiX / 96f, Math.Min(bounds.Width / 260f, bounds.Height / 210f));
                float centerX = bounds.Left + bounds.Width / 2f;
                float centerY = bounds.Top + bounds.Height / 2f;
                float floor = centerY + 16 * scale;
                double halfCycle = (bounceSeconds % 1.22) / 0.61;
                double fall = halfCycle <= 1 ? halfCycle : 2 - halfCycle;
                float lift = (float)((1 - fall * fall) * 40 * scale);
                float impact = (float)Smooth((fall - 0.9) / 0.1);
                float stretch = (float)Smooth((fall - 0.60) / 0.30) * (1 - impact);
                float diameterX = 76 * scale * (1 + 0.14f * impact - 0.06f * stretch);
                float diameterY = 76 * scale * (1 - 0.18f * impact + 0.09f * stretch);
                float y = floor - lift - diameterY / 2;
                float angle = (float)(-13 + Math.Sin(bounceSeconds * 2 * Math.PI / 1.22) * 10);
                float move = revealElapsedMs < 0 ? 0 : (float)Smooth(revealElapsedMs / MoveMs);
                int fade = (int)(255 * (1 - move));

                if (fade > 0)
                {
                    DrawCourt(graphics, centerX, floor, scale, dark, (float)fall, fade);
                    DrawLabels(graphics, bounds, dark, status, errorTitle, errorDetail, floor, scale, fade);
                }
                float coveredDiameter = CoverRadius(bounds) * 2;
                DrawBall(graphics, centerX, Mix(y, centerY, move), Mix(diameterX, coveredDiameter, move),
                    Mix(diameterY, coveredDiameter, move), angle);
            }
            finally
            {
                graphics.Restore(state);
            }
        }

        private static void DrawCourt(Graphics g, float x, float y, float scale, bool dark, float fall, int fade)
        {
            Color color = dark ? Color.FromArgb(191, 156, 127) : Color.FromArgb(125, 80, 52);
            using (Pen line = new Pen(Color.FromArgb(40 * fade / 255, color), Math.Max(1, scale)))
            {
                g.DrawEllipse(line, x - 79 * scale, y - 9 * scale, 158 * scale, 19 * scale);
                g.DrawLine(line, x - 106 * scale, y, x + 106 * scale, y);
            }
            float shadow = (26 + 28 * fall) * scale;
            using (SolidBrush fill = new SolidBrush(Color.FromArgb((int)((26 + 37 * fall) * fade / 255), color)))
                g.FillEllipse(fill, x - shadow / 2, y - 4 * scale, shadow, 8 * scale);
        }

        private static void DrawLabels(Graphics g, Rectangle bounds, bool dark, string status, string errorTitle,
            string errorDetail, float floor, float scale, int fade)
        {
            Color ink = dark ? Color.FromArgb(233, 233, 230) : Color.FromArgb(29, 29, 28);
            Color issue = dark ? Color.FromArgb(255, 173, 145) : Color.FromArgb(135, 41, 28);
            string message = errorTitle == null ? status : errorTitle + Environment.NewLine + errorDetail;
            float statusY = floor + 54 * scale;
            using (Font name = new Font("Segoe UI Semibold", 24 * scale, FontStyle.Regular, GraphicsUnit.Pixel))
            using (Font text = new Font("Segoe UI", 13 * scale, FontStyle.Regular, GraphicsUnit.Pixel))
            using (SolidBrush strong = new SolidBrush(Color.FromArgb(fade, ink)))
            using (SolidBrush soft = new SolidBrush(Color.FromArgb((errorTitle == null ? 172 : 255) * fade / 255,
                errorTitle == null ? ink : issue)))
            using (StringFormat centered = new StringFormat { Alignment = StringAlignment.Center })
            {
                g.DrawString("IKUN Studio", name, strong, new RectangleF(bounds.X, floor + 17 * scale, bounds.Width, 35 * scale), centered);
                if (!string.IsNullOrEmpty(message) && statusY < bounds.Bottom)
                    g.DrawString(message, text, soft, new RectangleF(bounds.X + 12 * scale, statusY,
                        bounds.Width - 24 * scale, bounds.Bottom - statusY), centered);
            }
        }

        private static void DrawBall(Graphics g, float x, float y, float width, float height, float angle)
        {
            GraphicsState state = g.Save();
            g.TranslateTransform(x, y);
            g.RotateTransform(angle);
            g.ScaleTransform(width / 76, height / 76);
            using (GraphicsPath shape = new GraphicsPath())
            {
                shape.AddEllipse(-38, -38, 76, 76);
                using (PathGradientBrush leather = new PathGradientBrush(shape))
                {
                    leather.CenterPoint = new PointF(-14, -15);
                    leather.CenterColor = Color.FromArgb(255, 195, 112);
                    leather.SurroundColors = new Color[] { Color.FromArgb(187, 75, 17) };
                    g.FillPath(leather, shape);
                }
                g.SetClip(shape, CombineMode.Intersect);
                using (Pen seam = new Pen(Color.FromArgb(217, 59, 32, 20), 2.4f))
                {
                    g.DrawEllipse(seam, -37, -37, 74, 74);
                    g.DrawBezier(seam, -38, 1, -18, -6, 18, -5, 38, 1);
                    g.DrawBezier(seam, 0, -38, 5, -12, 4, 13, 0, 38);
                    g.DrawBezier(seam, -23, -30, -8, -13, -8, 9, -24, 30);
                    g.DrawBezier(seam, 23, -30, 13, -11, 13, 9, 24, 30);
                }
            }
            g.Restore(state);
        }

        private static float CoverRadius(Rectangle bounds)
        {
            double x = bounds.Width / 2.0;
            double y = bounds.Height / 2.0;
            return (float)(Math.Sqrt(x * x + y * y) + 2);
        }

        private static GraphicsPath Opening(Rectangle bounds, double elapsed)
        {
            float radius = (float)(CoverRadius(bounds) * Smooth((elapsed - MoveMs) / (RevealMs - MoveMs)));
            if (radius < 0.5f) return null;
            GraphicsPath cutout = new GraphicsPath();
            cutout.AddEllipse(bounds.Left + bounds.Width / 2f - radius,
                bounds.Top + bounds.Height / 2f - radius, 2 * radius, 2 * radius);
            return cutout;
        }

        private static double Smooth(double value)
        {
            double t = Math.Max(0, Math.Min(1, value));
            return t * t * (3 - 2 * t);
        }

        private static float Mix(float from, float to, float t)
        {
            return from + (to - from) * t;
        }

        private static Color Background(bool dark)
        {
            return dark ? Color.FromArgb(37, 37, 37) : Color.White;
        }

        private static bool SystemPrefersDark()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"))
                {
                    object value = key == null ? null : key.GetValue("AppsUseLightTheme");
                    return value is int && (int)value == 0;
                }
            }
            catch (Exception) { return false; }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _complete = null;
                _timer.Dispose();
                Region = null;
            }
            base.Dispose(disposing);
        }
    }
}
