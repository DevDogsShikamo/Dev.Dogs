# The visible windows of one program, as JSON and in real pixels, for app.test.mjs: the part of each that is seen, and whether the corner of
# the whole window catches the clicks, and
# how different (0-255) its left edge is from what is beside it, all the way down: an old title bar drawn behind Byte is a rectangle there, and an icon of the program behind is not. -Cierra <title> closes one first, like its X; -Minimiza <title> minimises it;
# -Activa <title> tells it that it got the keyboard and lost it, as a real click on it and then on another program do.
param([uint32]$Id, [string]$Cierra, [string]$Minimiza, [string]$Activa)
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
ConvertTo-Json -Compress -InputObject @([Ventanas]::De($Id, $Cierra, $Minimiza, $Activa))
