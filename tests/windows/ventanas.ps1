# The visible windows of one program, as JSON and in real pixels, for app.test.mjs: the part of each that is seen, and whether the corner of
# the whole window catches the clicks, and
# how different (0-255) its left edge is from what is beside it, all the way down: an old title bar drawn behind Byte is a rectangle there, and an icon of the program behind is not. -Cierra <title> closes one first, like its X; -Minimiza <title> minimises it;
# -Activa <title> tells it that it got the keyboard and lost it, as a real click on it and then on another program do.
# -Menu instead: the menu it has open, [{ texto, marcado }], left by pressing <n> times the arrow and Enter, or Escape with 0. -Raton instead: where
# the pointer is during a second, [{ x, y }]; if nobody moves it, it is moved one point and back. -Nombres <title> instead: what the screen reader of
# Windows finds in that window, [{ tipo, texto }].
param([uint32]$Id, [string]$Cierra, [string]$Minimiza, [string]$Activa, [int]$Menu = -1, [switch]$Raton, [string]$Nombres)
function Leer-Nombres {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $e = [Windows.Automation.AutomationElement]; $todos = [Windows.Automation.Condition]::TrueCondition
  $suya = New-Object Windows.Automation.AndCondition (New-Object Windows.Automation.PropertyCondition $e::ProcessIdProperty, ([int]$Id)), (New-Object Windows.Automation.PropertyCondition $e::NameProperty, $Nombres)
  # The page gives its names once somebody asks for them, a moment later.
  for ($n = 0; $n -lt 20; $n++) {
    $ventana = $e::RootElement.FindFirst('Children', $suya)
    $hay = @(if ($ventana) { $ventana.FindAll('Descendants', $todos) | ForEach-Object { @{ tipo = $_.Current.ControlType.ProgrammaticName -replace 'ControlType\.'; texto = $_.Current.Name } } })
    if ($hay | Where-Object { $_.tipo -eq 'Edit' }) { break }
    Start-Sleep -Milliseconds 500
  }
  $hay
}
Add-Type @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public class Ventanas {
  delegate bool Cada(IntPtr h, IntPtr l);
  public struct Caja { public int I, A, D, B; }
  public struct Punto { public int X, Y; }
  [DllImport("user32.dll")] static extern bool EnumWindows(Cada c, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Caja c);
  [DllImport("user32.dll")] static extern int GetWindowRgnBox(IntPtr h, out Caja c);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Punto p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr a, IntPtr b);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr a, IntPtr b);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
  [DllImport("gdi32.dll")] static extern uint GetPixel(IntPtr dc, int x, int y);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern int GetMenuItemCount(IntPtr m);
  [DllImport("user32.dll")] static extern uint GetMenuState(IntPtr m, uint n, uint f);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetMenuString(IntPtr m, uint n, StringBuilder s, int max, uint f);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out Punto p);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  public static List<object> Menu(uint id, int baja) {
    var o = new List<object>(); IntPtr v = IntPtr.Zero;
    for (int n = 0; n < 30 && v == IntPtr.Zero; n++) {
      EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); var c = new StringBuilder(20); GetClassName(h, c, 20); if (p == id && IsWindowVisible(h) && c.ToString() == "#32768") v = h; return true; }, IntPtr.Zero);
      if (v == IntPtr.Zero) System.Threading.Thread.Sleep(100);
    }
    if (v == IntPtr.Zero) return o;
    IntPtr m = SendMessage(v, 0x1E1, IntPtr.Zero, IntPtr.Zero); // MN_GETHMENU
    for (uint i = 0; i < GetMenuItemCount(m); i++) { var t = new StringBuilder(100); GetMenuString(m, i, t, 100, 0x400); o.Add(new { texto = t.ToString(), marcado = (GetMenuState(m, i, 0x400) & 8) != 0 }); }
    for (int n = 0; n < baja; n++) PostMessage(v, 0x100, (IntPtr)0x28, IntPtr.Zero);
    PostMessage(v, 0x100, (IntPtr)(baja > 0 ? 0x0D : 0x1B), IntPtr.Zero);
    return o;
  }
  public static List<object> Raton() {
    SetProcessDPIAware(); var o = new List<object>(); Punto a, p; bool quieto = true;
    if (!GetCursorPos(out a)) return o; // a desktop that nobody is looking at has no pointer
    for (int n = 0; n < 50; n++) {
      GetCursorPos(out p); o.Add(new { x = p.X, y = p.Y }); quieto = quieto && p.X == a.X && p.Y == a.Y;
      if (n == 25 && quieto) { SetCursorPos(a.X + 1, a.Y); System.Threading.Thread.Sleep(250); SetCursorPos(a.X, a.Y); quieto = false; }
      System.Threading.Thread.Sleep(20);
    }
    return o;
  }
  static int Borde(Caja c) {
    IntPtr dc = GetDC(IntPtr.Zero); int menos = 255;
    for (int y = c.A + 5; y < c.A + 25; y++) { int suma = 0; uint a = GetPixel(dc, c.I + 2, y), b = GetPixel(dc, c.I - 3, y); for (int k = 0; k < 24; k += 8) suma += Math.Abs((int)((a >> k) & 255) - (int)((b >> k) & 255)); menos = Math.Min(menos, suma / 3); }
    ReleaseDC(IntPtr.Zero, dc); return menos;
  }
  public static List<object> De(uint id, string cierra, string minimiza, string activa) {
    SetProcessDPIAware();
    var o = new List<object>();
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p != id || !IsWindowVisible(h)) return true;
      var t = new StringBuilder(200); GetWindowText(h, t, 200); Caja c, r; GetWindowRect(h, out c);
      bool esquina = GetAncestor(WindowFromPoint(new Punto { X = c.I + 3, Y = c.A + 3 }), 2) == h;
      if (GetWindowRgnBox(h, out r) > 0) c = new Caja { I = c.I + r.I, A = c.A + r.A, D = c.I + r.D, B = c.A + r.B };
      if (cierra != "" && t.ToString() == cierra) PostMessage(h, 16, IntPtr.Zero, IntPtr.Zero);
      if (minimiza != "" && t.ToString() == minimiza) ShowWindow(h, 6);
      if (activa != "" && t.ToString() == activa) { SendMessage(h, 0x86, (IntPtr)1, IntPtr.Zero); SendMessage(h, 0x86, IntPtr.Zero, IntPtr.Zero); } // WM_NCACTIVATE
      o.Add(new { titulo = t.ToString(), encima = (GetWindowLong(h, -20) & 8) != 0, ancho = c.D - c.I, alto = c.B - c.A, x = c.I, y = c.A, minimizada = IsIconic(h), esquina, borde = Borde(c) });
      return true;
    }, IntPtr.Zero);
    return o;
  }
}
"@
$sale = if ($Nombres) { @(Leer-Nombres) } elseif ($Menu -ge 0) { @([Ventanas]::Menu($Id, $Menu)) } elseif ($Raton) { @([Ventanas]::Raton()) } else { @([Ventanas]::De($Id, $Cierra, $Minimiza, $Activa)) }
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($sale) { ConvertTo-Json -Compress -InputObject @($sale) } else { "[]" }
