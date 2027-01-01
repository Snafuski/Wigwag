// What the installer does, apart from its window: fetch, check, unpack, put in place, and take away again. Per user: no administrator rights, nothing outside the
// chosen folder but two shortcuts and the entry in Windows' list of installed apps.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using Microsoft.Win32;

class Stopped : Exception { }
class Item { public string What, File, Url, Sha; public long Bytes; }
class Choice { public bool IniBuilds, Fsltl; public string Folder = ""; }

[ComImport, Guid("00021401-0000-0000-C000-000000000046")] class ShellLink { }
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")] interface IShellLink {      // in the order Windows has them
  void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder f, int n, IntPtr data, uint flags);
  void GetIDList(out IntPtr id); void SetIDList(IntPtr id);
  void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string s);
  void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string s);
  void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string s);
  void GetHotkey(out short k); void SetHotkey(short k); void GetShowCmd(out int c); void SetShowCmd(int c);
  void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n, out int i); void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string s, int i);
  void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string s, uint r); void Resolve(IntPtr h, uint f); void SetPath([MarshalAs(UnmanagedType.LPWStr)] string s);
}

static class Work {
  public const string Name = "Wigwag", KeyPath = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Wigwag";
  public static volatile bool Stop;
  public static string Version { get { return Text("version.txt").Trim(); } }

  // ---- what is packed in this program
  static Stream Res(string n) { var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(n); if (s == null) throw new Exception("The installer is not complete. Download it again."); return s; }
  static string Text(string n) { using (var r = new StreamReader(Res(n))) return r.ReadToEnd(); }
  public static List<Item> Items() {      // one download a line: what it is, file, size, checksum, address
    return Text("downloads.txt").Split('\n').Select(l => l.Trim().Split('|')).Where(p => p.Length == 5).Select(p => new Item { What = p[0], File = p[1], Bytes = long.Parse(p[2]), Sha = p[3], Url = p[4] }).ToList();
  }

  // ---- where it goes
  public static bool IsOurs(string d) { return File.Exists(Path.Combine(d, ".setup", "files.txt")) || Directory.Exists(Path.Combine(d, ".setup", "downloads")) || (File.Exists(Path.Combine(d, Name + ".exe")) && File.Exists(Path.Combine(d, "resources", "app", "package.json"))); }
  static bool Free(string d) { return !File.Exists(d) && (!Directory.Exists(d) || !Directory.EnumerateFileSystemEntries(d).Any() || IsOurs(d)); }
  // a folder with something else in it is never used: a new one beside it or in it is
  public static string Default() {
    try { using (var k = Registry.CurrentUser.OpenSubKey(KeyPath)) { var at = k == null ? null : k.GetValue("InstallLocation") as string; if (!string.IsNullOrEmpty(at) && IsOurs(at)) return at; } } catch { }
    var d = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), Name); return Free(d) ? d : Numbered(d + " app");
  }
  static string Numbered(string d) { if (Free(d)) return d; for (int i = 2; ; i++) if (Free(d + " " + i)) return d + " " + i; }
  public static string Under(string chosen) { if (IsOurs(chosen)) return chosen; if (string.Equals(Path.GetFileName(chosen.TrimEnd('\\', '/')), Name, StringComparison.OrdinalIgnoreCase) && Free(chosen)) return chosen; return Numbered(Path.Combine(chosen, Name)); }

  // ---- FSLTL, found the way the app finds it: MSFS 2024 writes down where its add-ons are
  public static string FindFsltl(string extra) {
    string roam = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), loc = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData); var L = new List<string>();
    foreach (var cfg in new[] { Path.Combine(roam, "Microsoft Flight Simulator 2024", "UserCfg.opt"), Path.Combine(loc, "Packages", "Microsoft.Limitless_8wekyb3d8bbwe", "LocalCache", "UserCfg.opt") }) try {
      if (!File.Exists(cfg)) continue; foreach (var line in File.ReadAllLines(cfg)) { var t = line.Trim(); if (!t.StartsWith("InstalledPackagesPath")) continue; int a = t.IndexOf('"'), b = t.LastIndexOf('"'); if (b > a) L.Add(Path.Combine(t.Substring(a + 1, b - a - 1), "Community")); }
      L.Add(Path.Combine(Path.GetDirectoryName(cfg), "Packages", "Community")); } catch { }
    if (!string.IsNullOrEmpty(extra)) L.Insert(0, extra);
    foreach (var d in L) try { if (HasFsltl(d)) return d; } catch { }
    return "";
  }
  static bool HasFsltl(string d) {
    if (!Directory.Exists(d)) return false; if (Directory.GetDirectories(d).Any(x => Path.GetFileName(x).ToLowerInvariant().Contains("fsltl"))) return true;
    return Path.GetFileName(d.TrimEnd('\\')).ToLowerInvariant().Contains("fsltl");
  }
  public static Choice Chosen(string dir) {      // what was chosen before, when it is installed again
    var c = new Choice(); try { var t = File.ReadAllText(Path.Combine(dir, "choices.json")); c.IniBuilds = t.Contains("\"iniBuilds\":true"); c.Fsltl = t.Contains("\"fsltl\":true"); int i = t.IndexOf("\"folder\":\""); if (i >= 0) { i += 10; var sb = new StringBuilder(); while (i < t.Length && t[i] != '"') { if (t[i] == '\\') i++; sb.Append(t[i++]); } c.Folder = sb.ToString(); } } catch { } return c;
  }
  static string Js(string s) { return "\"" + s.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\""; }

  // ---- installing
  public static void Install(string dir, Choice c, Action<double, string> say) {
    Stop = false; try { ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12; } catch { }
    Running(dir); var items = Items(); string set = Path.Combine(dir, ".setup"), dl = Path.Combine(set, "downloads"), voices = Path.Combine(dir, "resources", "models", items[2].File);
    try { Directory.CreateDirectory(dl); } catch (Exception e) { if (e is UnauthorizedAccessException || e is IOException) throw new Exception("Windows does not allow writing in " + dir + ". Go back and choose another folder."); throw; }
    File.SetAttributes(set, File.GetAttributes(set) | FileAttributes.Hidden); long room = 1500L << 20, have = Directory.GetFiles(dl).Sum(f => new FileInfo(f).Length); try { var free = new DriveInfo(Path.GetPathRoot(Path.GetFullPath(dir))).AvailableFreeSpace; if (free + have < room) throw new Exception("There is not enough room on this drive: it needs about 1.5 GB and has " + Math.Round(free / 1e9, 1) + " GB."); } catch (ArgumentException) { }
    double all = items.Sum(i => (double)i.Bytes), got = 0;
    foreach (var i in items) {
      var f = Path.Combine(dl, i.File); double before = got; say(0.92 * before / all, "Downloading the " + i.What);
      if (i == items[2] && Same(voices, i)) { } else Fetch(i, f, n => say(0.92 * (before + n) / all, "Downloading the " + i.What));
      got += i.Bytes;
    }
    say(0.92, "Putting it together"); Running(dir); var files = new List<string>();
    string app = Path.Combine(dir, "resources", "app"), list = Path.Combine(set, "files.txt"); if (File.Exists(list)) files.AddRange(File.ReadAllLines(list));
    Unzip(File.OpenRead(Path.Combine(dl, items[0].File)), dir, n => n == "electron.exe" ? Name + ".exe" : n == "resources/default_app.asar" ? null : n, files, p => say(0.92 + 0.05 * p, "Putting it together"));
    Untar(Path.Combine(dl, items[1].File), Path.Combine(app, "node_modules", "sherpa-onnx-win-x64"));
    Unzip(Res("kit.zip"), dir, n => { int s = n.IndexOf('/'); var r = s < 0 ? "" : n.Substring(s + 1); return r.StartsWith("app/") ? "resources/" + r : r == "README.txt" || r == "LICENSE.txt" || r.StartsWith("MSFS Community folder/") ? r : null; }, files, p => say(0.97 + 0.02 * p, "Putting it together"));
    using (var s = Res("wigwag.ico")) using (var o = File.Create(Path.Combine(dir, "wigwag.ico"))) s.CopyTo(o); files.Add("wigwag.ico");
    Directory.CreateDirectory(Path.GetDirectoryName(voices)); var v = Path.Combine(dl, items[2].File); if (File.Exists(v)) { if (File.Exists(voices)) File.Delete(voices); File.Move(v, voices); }
    File.WriteAllText(Path.Combine(dir, "choices.json"), "{\"at\":" + Js(DateTime.UtcNow.ToString("o")) + ",\"iniBuilds\":" + (c.IniBuilds ? "true" : "false") + ",\"fsltl\":" + (c.Fsltl ? "true" : "false") + ",\"folder\":" + Js(c.Folder ?? "") + "}"); files.Add("choices.json");
    string me = Assembly.GetExecutingAssembly().Location, un = Path.Combine(dir, "Uninstall Wigwag.exe"); if (!string.Equals(Path.GetFullPath(me), Path.GetFullPath(un), StringComparison.OrdinalIgnoreCase)) File.Copy(me, un, true); files.Add("Uninstall Wigwag.exe");
    File.WriteAllLines(list, files.Distinct().ToArray());
    say(0.99, "Adding the shortcuts"); var exe = Path.Combine(dir, Name + ".exe"); foreach (var l in Links()) Shortcut(l, exe, dir);
    Register(dir, un); Directory.Delete(dl, true); say(1, "");
  }
  static void Running(string dir) {      // Windows does not let a program's file be opened for writing while it runs. It may just be closing, so this waits a little.
    var exe = Path.Combine(dir, Name + ".exe"); if (!File.Exists(exe)) return; File.SetAttributes(exe, FileAttributes.Normal);
    for (int i = 0; ; i++) try { using (File.Open(exe, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) return; } catch (Exception e) { if (!(e is IOException || e is UnauthorizedAccessException)) throw; if (i == 8) throw new Exception("Wigwag is open. Close it, then try again."); Thread.Sleep(500); }
  }
  static bool Same(string f, Item i) { return File.Exists(f) && new FileInfo(f).Length == i.Bytes && Sum(f) == i.Sha; }
  static string Sum(string f) {
    using (var h = SHA256.Create()) using (var s = File.OpenRead(f)) { var b = new byte[1 << 20]; int n; while ((n = s.Read(b, 0, b.Length)) > 0) { if (Stop) throw new Stopped(); h.TransformBlock(b, 0, n, null, 0); } h.TransformFinalBlock(b, 0, 0); return BitConverter.ToString(h.Hash).Replace("-", "").ToLowerInvariant(); }
  }
  // a download carries on from where it was cut off, in this run or an earlier one, and counts only if it matches its checksum
  static void Fetch(Item i, string f, Action<long> at) {
    if (Same(f, i)) return; string part = f + ".part", last = "", swap = Environment.GetEnvironmentVariable("WIGWAG_SETUP_FROM"); bool bad = false; var url = string.IsNullOrEmpty(swap) ? i.Url : swap + i.File;      // another address is for the tests; the checksum holds all the same
    for (int go = 0; go < 6; go++) {
      if (go > 0) for (int w = 0; w < go * 20; w++) { if (Stop) throw new Stopped(); Thread.Sleep(100); }
      try {
        long have = File.Exists(part) ? new FileInfo(part).Length : 0; if (have > i.Bytes) { File.Delete(part); have = 0; }
        if (have < i.Bytes) {
          var q = (HttpWebRequest)WebRequest.Create(url); q.UserAgent = "wigwag-simulator"; q.Timeout = 30000; q.ReadWriteTimeout = 30000; if (have > 0) q.AddRange(have);
          using (var r = (HttpWebResponse)q.GetResponse()) using (var s = r.GetResponseStream()) {
            bool on = r.StatusCode == HttpStatusCode.PartialContent; if (!on) have = 0;
            using (var o = new FileStream(part, on ? FileMode.Append : FileMode.Create)) { var b = new byte[1 << 16]; int n; while ((n = s.Read(b, 0, b.Length)) > 0) { if (Stop) throw new Stopped(); o.Write(b, 0, n); have += n; if (have > i.Bytes) break; at(have); } }
          }
        }
        if (have < i.Bytes) { last = "the connection was cut off"; continue; }
        if (!Same(part, i)) { File.Delete(part); last = "it did not match its checksum"; if (bad) break; bad = true; continue; }
        if (File.Exists(f)) File.Delete(f); File.Move(part, f); return;
      } catch (WebException e) { last = e.Message; } catch (IOException e) { last = e.Message; }
    }
    throw new Exception("The " + i.What + " could not be downloaded: " + last.TrimEnd('.') + ". Check the internet connection, then try again.");
  }
  static string Safe(string root, string rel) { var full = Path.GetFullPath(Path.Combine(root, rel)); if (!full.StartsWith(Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar)) throw new Exception("A download holds a file it should not."); return full; }
  static void Unzip(Stream src, string root, Func<string, string> place, List<string> files, Action<double> at) {
    using (src) using (var z = new ZipArchive(src, ZipArchiveMode.Read)) { int k = 0, n = z.Entries.Count; foreach (var e in z.Entries) {
      if (Stop) throw new Stopped(); at((double)k++ / n); var name = e.FullName.Replace('\\', '/'); if (name.EndsWith("/")) continue; var rel = place(name); if (rel == null) continue; var to = Safe(root, rel); Directory.CreateDirectory(Path.GetDirectoryName(to));
      using (var s = e.Open()) using (var o = File.Create(to)) s.CopyTo(o); files.Add(rel); } }
  }
  static void Untar(string tgz, string root) {      // plain files only, without their first folder
    using (var f = File.OpenRead(tgz)) using (var g = new GZipStream(f, CompressionMode.Decompress)) {
      var h = new byte[512]; Func<byte[], int, int> fill = (b, n) => { int t = 0, r; while (t < n && (r = g.Read(b, t, n - t)) > 0) t += r; return t; };
      while (fill(h, 512) == 512 && h[0] != 0) {
        Func<int, int, string> str = (o, n) => Encoding.UTF8.GetString(h, o, n).Split('\0')[0].Trim(); var name = str(0, 100); var pre = str(345, 155); if (pre != "" && str(257, 5) == "ustar") name = pre + "/" + name;
        long size = Convert.ToInt64("0" + str(124, 12), 8), left = size; char type = (char)h[156]; int cut = name.IndexOf('/'); var rel = cut < 0 ? "" : name.Substring(cut + 1); FileStream o2 = null;
        if ((type == '0' || type == '\0') && rel != "") { var to = Safe(root, rel); Directory.CreateDirectory(Path.GetDirectoryName(to)); o2 = File.Create(to); }
        using (o2) { var b = new byte[1 << 16]; while (left > 0) { if (Stop) throw new Stopped(); int n = fill(b, (int)Math.Min(b.Length, left)); if (n == 0) throw new Exception("The speech engine could not be unpacked."); if (o2 != null) o2.Write(b, 0, n); left -= n; } }
        int pad = (int)((512 - size % 512) % 512); if (pad > 0) fill(new byte[512], pad);
      }
    }
    if (!File.Exists(Path.Combine(root, "sherpa-onnx.node"))) throw new Exception("The speech engine could not be unpacked.");
  }
  static IEnumerable<string> Links() { yield return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Name + ".lnk"); yield return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Name + ".lnk"); }
  static void Shortcut(string lnk, string exe, string dir) {      // one that cannot be made does not spoil the rest: the program is there all the same
    try { Directory.CreateDirectory(Path.GetDirectoryName(lnk)); var l = (IShellLink)new ShellLink(); l.SetPath(exe); l.SetWorkingDirectory(dir); l.SetIconLocation(Path.Combine(dir, "wigwag.ico"), 0); l.SetDescription("Ground and tower simulator"); ((IPersistFile)l).Save(lnk, true); } catch { }
  }
  static string LinkTo(string lnk) { try { var l = (IShellLink)new ShellLink(); ((IPersistFile)l).Load(lnk, 0); var b = new StringBuilder(1024); l.GetPath(b, b.Capacity, IntPtr.Zero, 4); return b.ToString(); } catch { return ""; } }
  static void Register(string dir, string un) {
    using (var k = Registry.CurrentUser.CreateSubKey(KeyPath)) { k.SetValue("DisplayName", Name); k.SetValue("DisplayVersion", Version); k.SetValue("DisplayIcon", Path.Combine(dir, "wigwag.ico")); k.SetValue("InstallLocation", dir); k.SetValue("UninstallString", "\"" + un + "\" /uninstall"); k.SetValue("QuietUninstallString", "\"" + un + "\" /uninstall /silent"); k.SetValue("URLInfoAbout", "https://github.com/Snafuski/Wigwag"); k.SetValue("EstimatedSize", 800 << 10, RegistryValueKind.DWord); k.SetValue("NoModify", 1, RegistryValueKind.DWord); k.SetValue("NoRepair", 1, RegistryValueKind.DWord); }
  }

  // ---- taking it away: only what the installer and the app's updates put there. Anything else in the folder stays.
  public static void Remove(string dir, bool data) {
    var list = Path.Combine(dir, ".setup", "files.txt"); if (!File.Exists(list)) throw new Exception("There is no Wigwag in " + dir + " that this installer put there."); Running(dir);
    foreach (var rel in File.ReadAllLines(list)) { string f; try { f = Safe(dir, rel); } catch { continue; } if (File.Exists(f)) File.Delete(f); }
    foreach (var d in new[] { "resources/app", "resources/app.before", "resources/models", ".setup" }) { var p = Path.Combine(dir, d); if (Directory.Exists(p)) Directory.Delete(p, true); }
    Empty(dir); var exe = Path.Combine(dir, Name + ".exe"); foreach (var l in Links()) if (File.Exists(l) && string.Equals(LinkTo(l), exe, StringComparison.OrdinalIgnoreCase)) File.Delete(l);
    try { string at = null; using (var k = Registry.CurrentUser.OpenSubKey(KeyPath)) at = k == null ? null : k.GetValue("InstallLocation") as string; if (at != null && string.Equals(at, dir, StringComparison.OrdinalIgnoreCase)) Registry.CurrentUser.DeleteSubKeyTree(KeyPath); } catch { }
    if (data) { var p = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), Name); if (Directory.Exists(p)) Directory.Delete(p, true); }
  }
  static void Empty(string d) { foreach (var x in Directory.GetDirectories(d)) if ((File.GetAttributes(x) & FileAttributes.ReparsePoint) == 0) Empty(x); if (!Directory.EnumerateFileSystemEntries(d).Any()) try { Directory.Delete(d); } catch { } }
}
