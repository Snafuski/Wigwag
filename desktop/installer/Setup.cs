// Wigwag's installer for Windows: one small window, drawn here. It needs nothing but the .NET Framework that comes with Windows 10 and 11.
//   Wigwag-Setup.exe                       the window
//   Wigwag-Setup.exe /silent [/dir=...]    installs without it
//   "Uninstall Wigwag.exe" /uninstall      a copy of the same program, in the folder it installed
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

static class Look {
  public static readonly Color Back = Color.FromArgb(15, 16, 18), Ink = Color.FromArgb(238, 241, 246), Soft = Color.FromArgb(185, 192, 202), Mute = Color.FromArgb(152, 161, 173), Gold = Color.FromArgb(255, 199, 44), Dark = Color.FromArgb(23, 19, 10), Track = Color.FromArgb(43, 48, 55), Line = Color.FromArgb(90, 98, 109);
  public static float S = 1; public static int P(double v) { return (int)Math.Round(v * S); }
  public static Font F(double px, bool bold) { return new Font("Segoe UI", (float)(px * 0.75), bold ? FontStyle.Bold : FontStyle.Regular); }
  public static GraphicsPath Round(RectangleF r, float d) { var p = new GraphicsPath(); p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90); p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure(); return p; }
}
class GoldButton : Button {
  public bool Quiet; bool over;
  public GoldButton() { SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true); Cursor = Cursors.Hand; Font = Look.F(12, true); Height = Look.P(32); }
  protected override void OnMouseEnter(EventArgs e) { over = true; Invalidate(); base.OnMouseEnter(e); }
  protected override void OnMouseLeave(EventArgs e) { over = false; Invalidate(); base.OnMouseLeave(e); }
  protected override void OnPaint(PaintEventArgs e) {
    var g = e.Graphics; g.Clear(Look.Back); g.SmoothingMode = SmoothingMode.AntiAlias; var c = Quiet ? Color.FromArgb(42, 48, 56) : Look.Gold; if (over) c = ControlPaint.Light(c, 0.25f); float m = Look.P(3);
    using (var p = Look.Round(new RectangleF(m, m, Width - 2 * m - 1, Height - 2 * m - 1), Look.P(11))) using (var b = new SolidBrush(c)) g.FillPath(b, p);
    if (Focused && ShowFocusCues) using (var p = Look.Round(new RectangleF(0.5f, 0.5f, Width - 2, Height - 2), Look.P(14))) using (var n = new Pen(Look.Ink, Math.Max(1, Look.S * 1.3f))) g.DrawPath(n, p);
    TextRenderer.DrawText(g, Text, Font, ClientRectangle, Quiet ? Look.Ink : Look.Dark, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
  }
}
class Tick : CheckBox {      // a box with a line of its own
  public Tick() { SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true); AutoSize = false; Cursor = Cursors.Hand; Font = Look.F(12, false); ForeColor = Look.Ink; }
  protected override void OnPaint(PaintEventArgs e) {
    var g = e.Graphics; g.Clear(Look.Back); g.SmoothingMode = SmoothingMode.AntiAlias; float d = Look.P(16), y = (Height - d) / 2f, x = Look.P(3); using (var p = Look.Round(new RectangleF(x, y, d, d), Look.P(7))) {
      if (Checked) { using (var b = new SolidBrush(Look.Gold)) g.FillPath(b, p); using (var n = new Pen(Look.Dark, 2 * Look.S) { StartCap = LineCap.Round, EndCap = LineCap.Round }) g.DrawLines(n, new[] { new PointF(x + d * .27f, y + d * .52f), new PointF(x + d * .43f, y + d * .68f), new PointF(x + d * .74f, y + d * .33f) }); }
      else using (var n = new Pen(Look.Line, 2 * Look.S)) g.DrawPath(n, p); }
    TextRenderer.DrawText(g, Text, Font, new Rectangle(Look.P(27), 0, Width - Look.P(28), Height), Enabled ? Look.Ink : Look.Mute, TextFormatFlags.VerticalCenter | TextFormatFlags.Left | TextFormatFlags.SingleLine | TextFormatFlags.NoPadding);
    if (Focused && ShowFocusCues) using (var n = new Pen(Look.Ink) { DashStyle = DashStyle.Dot }) g.DrawRectangle(n, 0, 0, Width - 1, Height - 1);
  }
}
class Bar : Control {      // the airplane, and the line it fills
  public double Value; public Bar() { SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true); TabStop = false; AccessibleRole = AccessibleRole.ProgressBar; }
  protected override void OnPaint(PaintEventArgs e) {
    var g = e.Graphics; g.Clear(Look.Back); g.SmoothingMode = SmoothingMode.AntiAlias; float s = Look.S, y = Height / 2f, x0 = 3 * s, x1 = Width - 3 * s, x = (23 + (float)Value * (Width / s - 46)) * s;
    using (var a = new Pen(Look.Track, 4 * s) { StartCap = LineCap.Round, EndCap = LineCap.Round }) g.DrawLine(a, x0, y, x1, y); if (Value > 0.02) using (var a = new Pen(Look.Gold, 4 * s) { StartCap = LineCap.Round }) g.DrawLine(a, x0, y, x - 18 * s, y);
    using (var p = new GraphicsPath()) { Func<double, double, PointF> q = (a, b) => new PointF(x + (float)a * .34f * s, y + (float)b * .34f * s);
      p.AddBezier(q(62, 0), q(62, -5), q(52, -9), q(42, -9)); p.AddLines(new[] { q(42, -9), q(14, -9), q(-18, -52), q(-32, -52), q(-14, -9), q(-40, -9), q(-54, -24), q(-64, -24), q(-57, 0), q(-64, 24), q(-54, 24), q(-40, 9), q(-14, 9), q(-32, 52), q(-18, 52), q(14, 9), q(42, 9) }); p.AddBezier(q(42, 9), q(52, 9), q(62, 5), q(62, 0)); p.CloseFigure();
      using (var h = new Pen(Look.Back, 5 * s) { LineJoin = LineJoin.Round }) g.DrawPath(h, p); using (var b = new SolidBrush(Look.Ink)) g.FillPath(b, p); }
  }
}
class Window : Form {
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int n);
  readonly bool gone; string dir; Choice choice; Thread job; bool busy; Bar bar; Label pct, doing;
  public Window(bool uninstall) {
    gone = uninstall; using (var g = CreateGraphics()) Look.S = g.DpiX / 96f; AutoScaleMode = AutoScaleMode.None; FormBorderStyle = FormBorderStyle.None; ClientSize = new Size(Look.P(600), Look.P(340)); StartPosition = FormStartPosition.CenterScreen; BackColor = Look.Back; ForeColor = Look.Ink; Font = Look.F(12, false); DoubleBuffered = true;
    Text = gone ? "Uninstall Wigwag" : "Wigwag Setup"; using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("wigwag.ico")) Icon = new Icon(s);
    if (gone) AskRemove(); else { dir = Work.Default(); choice = Work.Chosen(dir); Welcome(); }
  }
  protected override CreateParams CreateParams { get { var c = base.CreateParams; c.Style |= 0x20000; c.ClassStyle |= 0x20000; return c; } }      // can be minimized from the taskbar; a shadow
  protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); try { int round = 2; DwmSetWindowAttribute(Handle, 33, ref round, 4); } catch { } }
  protected override void WndProc(ref Message m) { base.WndProc(ref m); if (m.Msg == 0x84 && (int)m.Result == 1) m.Result = (IntPtr)2; }      // taken hold of anywhere, it moves
  protected override void OnPaint(PaintEventArgs e) { base.OnPaint(e); using (var p = new Pen(Color.FromArgb(42, 46, 53))) e.Graphics.DrawRectangle(p, 0, 0, Width - 1, Height - 1); }

  // ---- building a page
  void Clear() {
    SuspendLayout(); foreach (var c in Controls.Cast<Control>().ToArray()) { Controls.Remove(c); c.Dispose(); } AcceptButton = CancelButton = null;
    Small("\u2013", 548, "Minimize", () => WindowState = FormWindowState.Minimized); var x = Small("\u00d7", 572, "Close", Close); CancelButton = x; ResumeLayout();
  }
  Button Small(string t, int x, string name, Action go) { var b = new Button { Text = t, AccessibleName = name, FlatStyle = FlatStyle.Flat, ForeColor = Look.Mute, BackColor = Look.Back, Font = Look.F(11, false), Bounds = new Rectangle(Look.P(x - 8), Look.P(6), Look.P(28), Look.P(24)), TabIndex = 90, UseVisualStyleBackColor = false }; b.FlatAppearance.BorderSize = 0; b.FlatAppearance.MouseOverBackColor = Look.Track; b.Click += (s, e) => go(); Controls.Add(b); return b; }
  Label Say(string t, int y, double px, bool bold, Color c, int h = 0) { var l = new Label { Text = t, ForeColor = c, BackColor = Look.Back, Font = Look.F(px, bold), TextAlign = ContentAlignment.MiddleCenter, AutoSize = false, UseMnemonic = false, AutoEllipsis = true, Bounds = new Rectangle(Look.P(40), Look.P(y), Look.P(520), Look.P(h > 0 ? h : px * 1.7)) }; l.MouseDown += Hold; Controls.Add(l); return l; }
  [DllImport("user32.dll")] static extern bool ReleaseCapture(); [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  void Hold(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) try { ReleaseCapture(); SendMessage(Handle, 0xA1, (IntPtr)2, IntPtr.Zero); } catch { } }
  GoldButton Gold(string t, int y, Action go, bool quiet = false, int dx = 0) { var b = new GoldButton { Text = t, Quiet = quiet }; b.Width = TextRenderer.MeasureText(t, b.Font).Width + Look.P(44); b.Height = Look.P(38); b.Location = new Point((ClientSize.Width - b.Width) / 2 + Look.P(dx), Look.P(y)); b.Click += (s, e) => go(); Controls.Add(b); if (!quiet) { AcceptButton = b; ActiveControl = b; } return b; }
  LinkLabel Link(string text, string part, Action go) { var l = new LinkLabel { Text = text, AutoSize = true, BackColor = Look.Back, ForeColor = Look.Mute, LinkColor = Color.FromArgb(255, 214, 92), ActiveLinkColor = Look.Ink, Font = Look.F(11, false), UseMnemonic = false }; int i = text.LastIndexOf(part); l.LinkArea = new LinkArea(i, part.Length); l.LinkClicked += (s, e) => go(); Controls.Add(l); return l; }
  static string Short(string p) { return p.Length < 62 ? p : p.Substring(0, 22) + "..." + p.Substring(p.Length - 36); }

  // ---- the pages
  void Welcome() {
    Clear(); using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("wigwag.png")) Controls.Add(new PictureBox { Image = new Bitmap(s), SizeMode = PictureBoxSizeMode.Zoom, Bounds = new Rectangle(Look.P(258), Look.P(60), Look.P(84), Look.P(84)), BackColor = Look.Back });
    Say("Wigwag", 146, 17, true, Look.Ink); Say("520 MB download, 1.5 GB on disk", 174, 12, false, Look.Soft); Gold("Next", 208, Options);
    var l = Link((Work.IsOurs(dir) ? "Updates " : "Installs in ") + Short(dir) + ".  Change", "Change", () => { var d = PickFolder("Where Wigwag should go. It makes a folder of its own there."); if (d != null) { dir = Work.Under(d); choice = Work.Chosen(dir); Welcome(); } }); l.Location = new Point((ClientSize.Width - l.Width) / 2, Look.P(260));
  }
  string PickFolder(string say) { using (var d = new FolderBrowserDialog { Description = say, ShowNewFolderButton = true }) return d.ShowDialog(this) == DialogResult.OK ? d.SelectedPath : null; }
  void Options() {
    Clear(); Say("Flight simulator", 62, 17, true, Look.Ink); Say("Only if you use MSFS 2024. You can change these later.", 90, 12, false, Look.Soft); int x = 130;
    var a = new Tick { Text = "I have the iniBuilds Kennedy", Checked = choice.IniBuilds, Bounds = new Rectangle(Look.P(x), Look.P(122), Look.P(340), Look.P(22)), TabIndex = 1 }; a.CheckedChanged += (s, e) => choice.IniBuilds = a.Checked; Controls.Add(a); Under(x, 144, "Matches Wigwag's gates and terminals to the scenery");
    var found = Work.FindFsltl(choice.Folder); var b = new Tick { Text = "Show Wigwag's aircraft in MSFS with FSLTL", Checked = choice.Fsltl && found != "", Enabled = found != "", Bounds = new Rectangle(Look.P(x), Look.P(175), Look.P(340), Look.P(22)), TabIndex = 2 }; choice.Fsltl = b.Checked; b.CheckedChanged += (s, e) => choice.Fsltl = b.Checked; Controls.Add(b);
    if (found != "") Under(x, 197, "Found in " + Short(found));
    else { var l = Link("Not found on this PC. Choose the folder or skip it for now.", "Choose the folder", () => { var d = PickFolder("The FSLTL folder, or the Community folder it is in."); if (d == null) return; if (Work.FindFsltl(d) != d) { MessageBox.Show(this, "FSLTL is not in that folder.", Text); return; } choice.Folder = d; choice.Fsltl = true; Options(); }); l.Location = new Point(Look.P(x + 24), Look.P(197)); l.TabIndex = 3; }
    Gold("Install", 232, Go).TabIndex = 4; ActiveControl = AcceptButton as Control;
  }
  void Under(int x, int y, string t) { Controls.Add(new Label { Text = t, Font = Look.F(11, false), ForeColor = Look.Mute, BackColor = Look.Back, AutoSize = false, UseMnemonic = false, AutoEllipsis = true, Bounds = new Rectangle(Look.P(x + 24), Look.P(y), Look.P(380), Look.P(18)) }); }
  void Progress(double v, string t) { Clear(); bar = new Bar { Value = v, AccessibleName = "Progress", Bounds = new Rectangle(Look.P(45), Look.P(100), Look.P(510), Look.P(56)) }; Controls.Add(bar); pct = Say("", 180, 17, true, Look.Ink); doing = Say(t, 208, 12, false, Look.Soft); }
  void Go() {
    Progress(0, "Starting"); busy = true; double shown = -1; var was = "";
    Action<double, string> say = (v, t) => { if (v - shown < 0.001 && t == was && v < 1) return; shown = v; was = t; Post(() => { bar.Value = v; bar.Invalidate(); var p = (int)Math.Floor(v * 100) + "%"; pct.Text = p; bar.AccessibleDescription = p; doing.Text = t; }); };
    job = new Thread(() => { try { Work.Install(dir, choice, say); Post(Done); } catch (Stopped) { Post(() => { busy = false; Close(); }); } catch (Exception e) { Post(() => Failed(e.Message, Go, Welcome)); } }) { IsBackground = true }; job.Start();
  }
  void Post(Action a) { try { BeginInvoke(a); } catch (InvalidOperationException) { } }
  void Done() { busy = false; Progress(1, ""); pct.Text = "Wigwag is ready"; Controls.Remove(doing); Gold("Open Wigwag", 216, () => { try { Process.Start(new ProcessStartInfo(Path.Combine(dir, Work.Name + ".exe")) { WorkingDirectory = dir, UseShellExecute = true }); } catch (Exception e) { MessageBox.Show(this, "Wigwag did not open: " + e.Message, Text); return; } Close(); }); }
  void Failed(string why, Action again, Action back) { busy = false; Clear(); Say(gone ? "Wigwag was not removed" : "Wigwag was not installed", 92, 17, true, Look.Ink); Say(why, 122, 12, false, Look.Soft, 66); Gold("Try again", 208, again, false, back == null ? 0 : -58); if (back != null) Gold("Go back", 208, back, true, 58); }
  protected override void OnFormClosing(FormClosingEventArgs e) {
    if (busy && !gone && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; if (MessageBox.Show(this, "Stop installing Wigwag? What is downloaded is kept, and it carries on from there the next time.", Text, MessageBoxButtons.YesNo) == DialogResult.Yes) { if (busy) { Work.Stop = true; doing.Text = "Stopping"; } else Close(); } }
    base.OnFormClosing(e);
  }
  void AskRemove() {
    dir = Program.Arg("/dir="); Clear(); Say("Uninstall Wigwag?", 86, 17, true, Look.Ink); Say(Short(dir), 114, 12, false, Look.Soft); bool data = false;
    var t = new Tick { Text = "Remove my settings, voices and airports too", Bounds = new Rectangle(Look.P(160), Look.P(150), Look.P(300), Look.P(22)), TabIndex = 1 }; t.CheckedChanged += (s, e) => data = t.Checked; Controls.Add(t); Gold("Uninstall", 192, () => Take(() => data), false, -58); Gold("Cancel", 192, Close, true, 58);
  }
  void Take(Func<bool> data) {
    bool d = data(); Clear(); Say("Removing Wigwag", 140, 17, true, Look.Ink); busy = true;
    new Thread(() => { try { Work.Remove(dir, d); Post(() => { busy = false; Clear(); Say("Wigwag is gone", 110, 17, true, Look.Ink); if (!d) Say("Your settings are still there for the next time.", 138, 12, false, Look.Soft); Gold("Close", 176, Close); }); } catch (Exception e) { Post(() => Failed(e.Message, () => Take(() => d), null)); } }) { IsBackground = true }.Start();
  }
}
static class Program {
  static string[] args; public static string Arg(string k) { var a = args.FirstOrDefault(x => x.StartsWith(k, StringComparison.OrdinalIgnoreCase)); return a == null ? "" : a.Substring(k.Length).Trim('"'); }
  static bool Has(string k) { return args.Any(x => string.Equals(x, k, StringComparison.OrdinalIgnoreCase)); }
  [STAThread] static int Main(string[] a) {
    args = a; bool un = Has("/uninstall"), quiet = Has("/silent"); var me = Assembly.GetExecutingAssembly().Location;
    if (un && Arg("/dir=") == "") {      // a program cannot delete itself while it runs: a copy of it, outside the folder, does the work
      var t = Path.Combine(Path.GetTempPath(), "Uninstall Wigwag " + Guid.NewGuid().ToString("N").Substring(0, 8) + ".exe"); File.Copy(me, t); var p = Process.Start(new ProcessStartInfo(t, "/uninstall /dir=\"" + Path.GetDirectoryName(me) + "\"" + (quiet ? " /silent" : "")) { UseShellExecute = false, WorkingDirectory = Path.GetTempPath() }); return p == null ? 1 : 0;
    }
    if (quiet) { try { if (un) { Thread.Sleep(1000); Work.Remove(Arg("/dir="), false); } else { var d = Arg("/dir=") == "" ? Work.Default() : Work.Under(Path.GetFullPath(Arg("/dir="))); var c = Work.Chosen(d); if (Has("/inibuilds")) c.IniBuilds = true; if (Has("/fsltl")) c.Fsltl = true; Work.Install(d, c, (v, s) => { }); } return 0; } catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; } }
    bool first; using (new Mutex(true, "Local\\WigwagSetup", out first)) { if (!first) return 0; Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false); Application.Run(new Window(un)); } return 0;
  }
}
