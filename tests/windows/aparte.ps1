# Runs a command in another desktop of Windows, which nobody sees, so that the windows of the tests are not in the way of who is using the computer:
#   powershell -File tests/windows/aparte.ps1 "cmd /c node --test tests/windows/ > salida.txt 2>&1"
# It has no pointer of its own: the test of the mouse is skipped there. Exit: 0 when the command ended, 1 when it took longer than -Segundos.
param([string]$Orden, [int]$Segundos = 300)
Add-Type @"
using System; using System.Runtime.InteropServices;
public class Escritorio {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct SI { public int cb; public string r, d, t; public int x, y, xs, ys, xc, yc, fa, fl; public short sw, cb2; public IntPtr r2, i, o, e; }
  struct PI { public IntPtr p, t; public int pid, tid; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktop(string n, IntPtr d, IntPtr m, int f, uint a, IntPtr s);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcess(string a, string c, IntPtr p, IntPtr t, bool h, uint f, IntPtr e, string d, ref SI s, out PI i);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
  public static int Corre(string orden, int s) {
    IntPtr d = CreateDesktop("devdogs-pruebas", IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero);
    if (d == IntPtr.Zero) return -Marshal.GetLastWin32Error();
    var si = new SI(); si.cb = Marshal.SizeOf(typeof(SI)); si.d = "winsta0\\devdogs-pruebas"; PI pi;
    if (!CreateProcess(null, orden, IntPtr.Zero, IntPtr.Zero, false, 0x08000000, IntPtr.Zero, null, ref si, out pi)) return -Marshal.GetLastWin32Error();
    uint r = WaitForSingleObject(pi.p, (uint)s * 1000); CloseDesktop(d); return r == 0 ? 0 : 1;
  }
}
"@
exit [Escritorio]::Corre($Orden, $Segundos)
