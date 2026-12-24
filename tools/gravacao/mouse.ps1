# Mouse e teclado de verdade do Windows, comandados por linhas de texto.
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class M {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, int d, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public struct P { public int X; public int Y; }
}
"@
Add-Type -AssemblyName System.Windows.Forms
[void][M]::SetProcessDPIAware()
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $a = $line.Split(' ', 2); $r = if ($a.Length -gt 1) { $a[1] } else { '' }
  switch ($a[0]) {
    'go' {
      $n = $r.Split(' '); $x = [int]$n[0]; $y = [int]$n[1]; $ms = [int]$n[2]
      $p = New-Object M+P; [void][M]::GetCursorPos([ref]$p); $w = [Diagnostics.Stopwatch]::StartNew()
      while ($w.ElapsedMilliseconds -lt $ms) {
        $k = $w.ElapsedMilliseconds / $ms; $k = $k * $k * (3 - 2 * $k)
        [void][M]::SetCursorPos([int]($p.X + ($x - $p.X) * $k), [int]($p.Y + ($y - $p.Y) * $k)); Start-Sleep -Milliseconds 8
      }
      [void][M]::SetCursorPos($x, $y)
    }
    'down' { [M]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero) }
    'up' { [M]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }
    'wheel' { [M]::mouse_event(0x800, 0, 0, [int]$r, [UIntPtr]::Zero) }
    'keys' { [System.Windows.Forms.SendKeys]::SendWait($r) }
    'max' { Get-Process FlipCut -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { [void][M]::ShowWindow($_.MainWindowHandle, 3); [void][M]::SetForegroundWindow($_.MainWindowHandle) } }
  }
  [Console]::Out.WriteLine('ok'); [Console]::Out.Flush()
}
