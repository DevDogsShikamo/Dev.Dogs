# The visible windows of one program, as JSON, for app.test.mjs. -Cierra <title> closes one first, like its X; -Minimiza <title> minimises it.
param([uint32]$Id, [string]$Cierra, [string]$Minimiza)
Add-Type @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public class Ventanas {
  delegate bool Cada(IntPtr h, IntPtr l);
  public struct Caja { public int I, A, D, B; }
  [DllImport("user32.dll")] static extern bool EnumWindows(Cada c, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Caja c);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr a, IntPtr b);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  public static List<object> De(uint id, string cierra, string minimiza) {
    var o = new List<object>();
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p != id || !IsWindowVisible(h)) return true;
      var t = new StringBuilder(200); GetWindowText(h, t, 200); Caja c; GetWindowRect(h, out c);
      if (cierra != "" && t.ToString() == cierra) PostMessage(h, 16, IntPtr.Zero, IntPtr.Zero);
      if (minimiza != "" && t.ToString() == minimiza) ShowWindow(h, 6);
      o.Add(new { titulo = t.ToString(), encima = (GetWindowLong(h, -20) & 8) != 0, ancho = c.D - c.I, alto = c.B - c.A, x = c.I, y = c.A, minimizada = IsIconic(h) });
      return true;
    }, IntPtr.Zero);
    return o;
  }
}
"@
ConvertTo-Json -Compress -InputObject @([Ventanas]::De($Id, $Cierra, $Minimiza))
