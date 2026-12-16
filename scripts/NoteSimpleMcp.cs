using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

internal static class NoteSimpleMcp
{
    private const uint CreateNoWindow = 0x08000000;
    private const uint UseStdHandles = 0x00000100;

    private static int Main()
    {
        try
        {
            string directory = AppDomain.CurrentDomain.BaseDirectory;
            string node = Path.Combine(directory, "mcp-runtime", "node.exe");
            string script = Path.Combine(directory, "notesimple-mcp.cjs");
            var command = new StringBuilder("\"" + node + "\" \"" + script + "\"");
            var startup = new StartupInfo {
                Size = (uint)Marshal.SizeOf(typeof(StartupInfo)), Flags = UseStdHandles,
                Input = GetStdHandle(-10), Output = GetStdHandle(-11), Error = GetStdHandle(-12)
            };
            ProcessInfo process;
            // Pass Codex's pipes straight through to Node without creating a console window.
            if (!CreateProcess(node, command, IntPtr.Zero, IntPtr.Zero, true, CreateNoWindow,
                IntPtr.Zero, null, ref startup, out process)) throw new Win32Exception();
            CloseHandle(process.Thread);
            try
            {
                uint exitCode;
                if (WaitForSingleObject(process.Process, uint.MaxValue) != 0 ||
                    !GetExitCodeProcess(process.Process, out exitCode)) throw new Win32Exception();
                return unchecked((int)exitCode);
            }
            finally { CloseHandle(process.Process); }
        }
        catch (Exception error)
        {
            Console.Error.WriteLine("NoteSimple MCP could not start: " + error.Message);
            return 1;
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct StartupInfo
    {
        public uint Size;
        public IntPtr Reserved, Desktop, Title;
        public uint X, Y, Width, Height, Columns, Rows, Fill, Flags;
        public ushort ShowWindow, ReservedSize;
        public IntPtr ReservedData, Input, Output, Error;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ProcessInfo
    {
        public IntPtr Process, Thread;
        public uint ProcessId, ThreadId;
    }

    [DllImport("kernel32.dll")]
    private static extern IntPtr GetStdHandle(int identifier);

    [DllImport("kernel32.dll", EntryPoint = "CreateProcessW", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CreateProcess(string application, StringBuilder command,
        IntPtr processAttributes, IntPtr threadAttributes, bool inheritHandles, uint flags,
        IntPtr environment, string directory, ref StartupInfo startup, out ProcessInfo process);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetExitCodeProcess(IntPtr handle, out uint exitCode);

    [DllImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CloseHandle(IntPtr handle);
}
