using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

[StructLayout(LayoutKind.Sequential)]
internal struct ProcessLoopbackParams
{
    public uint TargetProcessId;
    public int ProcessLoopbackMode;
}

[StructLayout(LayoutKind.Sequential)]
internal struct AudioClientActivationParams
{
    public int ActivationType;
    public ProcessLoopbackParams ProcessLoopbackParams;
}

[StructLayout(LayoutKind.Sequential)]
internal struct Blob
{
    public uint Size;
    public IntPtr Data;
}

[StructLayout(LayoutKind.Sequential)]
internal struct PropVariant
{
    public ushort Type;
    public ushort Reserved1;
    public ushort Reserved2;
    public ushort Reserved3;
    public Blob Blob;
}

[StructLayout(LayoutKind.Sequential, Pack = 2)]
public struct WaveFormatEx
{
    public ushort FormatTag;
    public ushort Channels;
    public uint SamplesPerSecond;
    public uint AverageBytesPerSecond;
    public ushort BlockAlign;
    public ushort BitsPerSample;
    public ushort ExtraSize;
}

[ComVisible(true)]
[Guid("41D949AB-9862-444A-80F6-C261334DA5EB")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IActivateAudioInterfaceCompletionHandler
{
    [PreserveSig]
    int ActivateCompleted(IActivateAudioInterfaceAsyncOperation operation);
}

[ComVisible(true)]
[Guid("94EA2B94-E9CC-49E0-C0FF-EE64CA8F5B90")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAgileObject
{
}

[ComImport]
[Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IActivateAudioInterfaceAsyncOperation
{
    [PreserveSig]
    int GetActivateResult(out int activationResult, [MarshalAs(UnmanagedType.IUnknown)] out object activatedInterface);
}

[ComVisible(true)]
[ClassInterface(ClassInterfaceType.None)]
public sealed class ActivationHandler : IActivateAudioInterfaceCompletionHandler, IAgileObject
{
    public readonly ManualResetEvent Completed = new ManualResetEvent(false);
    public int Result;
    public IntPtr ClientPointer;

    public int ActivateCompleted(IActivateAudioInterfaceAsyncOperation operation)
    {
        object activated;
        int activationResult;
        Result = operation.GetActivateResult(out activationResult, out activated);
        if (Result >= 0) Result = activationResult;
        if (Result >= 0)
        {
            Guid audioClientId = new Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2");
            IntPtr unknown = Marshal.GetIUnknownForObject(activated);
            IntPtr audioClientPointer;
            int queryResult = Marshal.QueryInterface(unknown, ref audioClientId, out audioClientPointer);
            if (queryResult >= 0) ClientPointer = audioClientPointer;
            Marshal.Release(unknown);
            if (ClientPointer == IntPtr.Zero) Result = unchecked((int)0x80004002);
        }
        Completed.Set();
        return 0;
    }
}

internal static class ProcessLoopback
{
    private const uint Loopback = 0x00020000;
    private const uint EventCallback = 0x00040000;
    private const uint AutoConvertPcm = 0x80000000;
    private const uint SourceDefaultQuality = 0x08000000;
    private const uint BufferSilent = 0x00000002;
    private const uint Infinite = 0xFFFFFFFF;

    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int InitializeDelegate(IntPtr self, uint shareMode, uint streamFlags, long bufferDuration, long periodicity, IntPtr format, IntPtr audioSessionGuid);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int SetEventHandleDelegate(IntPtr self, IntPtr eventHandle);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int GetServiceDelegate(IntPtr self, ref Guid serviceId, out IntPtr service);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int AudioClientControlDelegate(IntPtr self);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int GetNextPacketSizeDelegate(IntPtr self, out uint frames);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int GetBufferDelegate(IntPtr self, out IntPtr data, out uint frames, out uint flags, out ulong devicePosition, out ulong qpcPosition);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int ReleaseBufferDelegate(IntPtr self, uint frames);

    [DllImport("ole32.dll")]
    private static extern int CoInitializeEx(IntPtr reserved, uint concurrencyMode);

    [DllImport("Mmdevapi.dll", CharSet = CharSet.Unicode)]
    private static extern int ActivateAudioInterfaceAsync(
        string deviceInterfacePath,
        ref Guid interfaceId,
        ref PropVariant activationParams,
        IActivateAudioInterfaceCompletionHandler completionHandler,
        out IActivateAudioInterfaceAsyncOperation activationOperation);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);

    private static void Check(int hr)
    {
        if (hr < 0) Marshal.ThrowExceptionForHR(hr);
    }

    private static T VTableMethod<T>(IntPtr instance, int index) where T : class
    {
        IntPtr vtable = Marshal.ReadIntPtr(instance);
        IntPtr method = Marshal.ReadIntPtr(vtable, index * IntPtr.Size);
        return (T)(object)Marshal.GetDelegateForFunctionPointer(method, typeof(T));
    }

    private static IntPtr Activate(uint excludedProcessId)
    {
        AudioClientActivationParams parameters = new AudioClientActivationParams();
        parameters.ActivationType = 1;
        parameters.ProcessLoopbackParams.TargetProcessId = excludedProcessId;
        parameters.ProcessLoopbackParams.ProcessLoopbackMode = 1;

        int size = Marshal.SizeOf(typeof(AudioClientActivationParams));
        IntPtr data = Marshal.AllocHGlobal(size);
        try
        {
            Marshal.StructureToPtr(parameters, data, false);
            PropVariant activation = new PropVariant();
            activation.Type = 0x41;
            activation.Blob.Size = (uint)size;
            activation.Blob.Data = data;

            Guid audioClientId = new Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2");
            ActivationHandler handler = new ActivationHandler();
            IActivateAudioInterfaceAsyncOperation operation;
            Check(ActivateAudioInterfaceAsync("VAD\\Process_Loopback", ref audioClientId, ref activation, handler, out operation));
            if (!handler.Completed.WaitOne(10000)) throw new TimeoutException("WASAPI process loopback activation timed out.");
            Check(handler.Result);
            GC.KeepAlive(handler);
            return handler.ClientPointer;
        }
        finally
        {
            Marshal.FreeHGlobal(data);
        }
    }

    private static void Capture(uint excludedProcessId)
    {
        Check(CoInitializeEx(IntPtr.Zero, 2));
        IntPtr client = Activate(excludedProcessId);
        AutoResetEvent ready = new AutoResetEvent(false);
        IntPtr capture = IntPtr.Zero;
        bool started = false;
        BinaryWriter output = new BinaryWriter(Console.OpenStandardOutput());
        WaveFormatEx format = new WaveFormatEx();
        format.FormatTag = 1;
        format.Channels = 2;
        format.SamplesPerSecond = 48000;
        format.BitsPerSample = 16;
        format.BlockAlign = 4;
        format.AverageBytesPerSecond = format.SamplesPerSecond * format.BlockAlign;
        uint flags = Loopback | EventCallback | AutoConvertPcm | SourceDefaultQuality;

        try
        {
            IntPtr formatPointer = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(WaveFormatEx)));
            try
            {
                Marshal.StructureToPtr(format, formatPointer, false);
                Check(VTableMethod<InitializeDelegate>(client, 3)(client, 0, flags, 0, 0, formatPointer, IntPtr.Zero));
            }
            finally
            {
                Marshal.FreeHGlobal(formatPointer);
            }
            Check(VTableMethod<SetEventHandleDelegate>(client, 13)(client, ready.SafeWaitHandle.DangerousGetHandle()));
            Guid captureClientId = new Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317");
            Check(VTableMethod<GetServiceDelegate>(client, 14)(client, ref captureClientId, out capture));
            Check(VTableMethod<AudioClientControlDelegate>(client, 10)(client));
            started = true;

            while (WaitForSingleObject(ready.SafeWaitHandle.DangerousGetHandle(), Infinite) == 0)
            {
                uint frames;
                Check(VTableMethod<GetNextPacketSizeDelegate>(capture, 5)(capture, out frames));
                while (frames > 0)
                {
                    IntPtr data;
                    uint packetFrames;
                    uint packetFlags;
                    ulong devicePosition;
                    ulong qpcPosition;
                    Check(VTableMethod<GetBufferDelegate>(capture, 3)(capture, out data, out packetFrames, out packetFlags, out devicePosition, out qpcPosition));
                    byte[] pcm = new byte[checked((int)packetFrames * format.BlockAlign)];
                    if ((packetFlags & BufferSilent) == 0) Marshal.Copy(data, pcm, 0, pcm.Length);
                    output.Write(packetFrames);
                    output.Write(pcm);
                    output.Flush();
                    Check(VTableMethod<ReleaseBufferDelegate>(capture, 4)(capture, packetFrames));
                    Check(VTableMethod<GetNextPacketSizeDelegate>(capture, 5)(capture, out frames));
                }
            }
        }
        finally
        {
            if (started) Check(VTableMethod<AudioClientControlDelegate>(client, 11)(client));
            output.Dispose();
            ready.Dispose();
            if (capture != IntPtr.Zero) Marshal.Release(capture);
            if (client != IntPtr.Zero) Marshal.Release(client);
        }
    }

    [STAThread]
    public static int Main(string[] args)
    {
        try
        {
            uint pid;
            if (args.Length != 1 || !UInt32.TryParse(args[0], out pid) || pid == 0)
                throw new ArgumentException("Expected the process ID whose audio tree should be excluded.");
            Capture(pid);
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error.ToString());
            return 1;
        }
    }
}