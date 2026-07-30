using System.Diagnostics;
using System.Net;

namespace PlanWeave;

public sealed class LocalServerProcess : IAsyncDisposable
{
    private static readonly TimeSpan ReadinessTimeout = TimeSpan.FromSeconds(8);

    private readonly RuntimePaths _paths;
    private readonly HttpClient _httpClient = new();
    private Process? _process;
    private TextWriter? _logWriter;

    public LocalServerProcess(RuntimePaths paths)
    {
        _paths = paths;
    }

    public Uri? BaseUri { get; private set; }

    public async Task<Uri> StartAsync(CancellationToken cancellationToken = default)
    {
        await StopAsync(cancellationToken).ConfigureAwait(false);
        _paths.EnsureReady();

        var port = GetAvailableLoopbackPort();
        var baseUri = new Uri($"http://127.0.0.1:{port}/");
        var logStream = new FileStream(_paths.LogFile, FileMode.Append, FileAccess.Write, FileShare.ReadWrite);
        var logWriter = TextWriter.Synchronized(new StreamWriter(logStream) { AutoFlush = true });

        try
        {
            await logWriter.WriteLineAsync($"[{DateTimeOffset.Now:O}] Starting PlanWeave local server on {baseUri}")
                .ConfigureAwait(false);

            var startInfo = new ProcessStartInfo
            {
                FileName = _paths.NodeExecutable,
                WorkingDirectory = _paths.WebDirectory,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            };
            startInfo.ArgumentList.Add(_paths.ServerScript);
            startInfo.Environment["HOST"] = "127.0.0.1";
            startInfo.Environment["PORT"] = port.ToString();
            startInfo.Environment["PLANWEAVE_DATA_FILE"] = _paths.BoardFile;

            var process = new Process
            {
                StartInfo = startInfo,
                EnableRaisingEvents = true,
            };
            process.OutputDataReceived += (_, args) => WriteLogLine(logWriter, args.Data);
            process.ErrorDataReceived += (_, args) => WriteLogLine(logWriter, args.Data);

            if (!process.Start())
            {
                throw new InvalidOperationException($"无法启动 PlanWeave 本地服务。日志：{_paths.LogFile}");
            }

            process.BeginOutputReadLine();
            process.BeginErrorReadLine();

            _process = process;
            _logWriter = logWriter;
            BaseUri = baseUri;

            await WaitUntilReadyAsync(process, baseUri, cancellationToken).ConfigureAwait(false);
            return baseUri;
        }
        catch
        {
            await CleanupFailedStartAsync(logWriter).ConfigureAwait(false);
            throw;
        }
    }

    public async Task StopAsync(CancellationToken cancellationToken = default)
    {
        var process = _process;
        var logWriter = _logWriter;

        _process = null;
        _logWriter = null;
        BaseUri = null;

        if (process is not null)
        {
            try
            {
                if (!process.HasExited)
                {
                    process.Kill(entireProcessTree: true);
                    await process.WaitForExitAsync(cancellationToken).ConfigureAwait(false);
                }
            }
            catch (InvalidOperationException)
            {
            }
            catch (TaskCanceledException)
            {
                throw;
            }
            finally
            {
                process.Dispose();
            }
        }

        if (logWriter is not null)
        {
            await logWriter.DisposeAsync().ConfigureAwait(false);
        }
    }

    public async ValueTask DisposeAsync()
    {
        await StopAsync().ConfigureAwait(false);
        _httpClient.Dispose();
    }

    private async Task WaitUntilReadyAsync(Process process, Uri baseUri, CancellationToken cancellationToken)
    {
        using var timeout = new CancellationTokenSource(ReadinessTimeout);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(timeout.Token, cancellationToken);

        try
        {
            while (true)
            {
                cancellationToken.ThrowIfCancellationRequested();

                if (timeout.IsCancellationRequested)
                {
                    break;
                }

                if (process.HasExited)
                {
                    throw new InvalidOperationException($"PlanWeave 本地服务已提前退出，请查看日志：{_paths.LogFile}");
                }

                try
                {
                    using var response = await _httpClient.GetAsync(baseUri, linked.Token).ConfigureAwait(false);
                    if (response.IsSuccessStatusCode)
                    {
                        return;
                    }
                }
                catch (HttpRequestException)
                {
                }

                await Task.Delay(200, linked.Token).ConfigureAwait(false);
            }
        }
        catch (OperationCanceledException) when (timeout.IsCancellationRequested && !cancellationToken.IsCancellationRequested)
        {
        }

        throw new TimeoutException($"PlanWeave 本地服务启动超时，请查看日志：{_paths.LogFile}");
    }

    private async Task CleanupFailedStartAsync(TextWriter logWriter)
    {
        var alreadyOwnedLogWriter = ReferenceEquals(_logWriter, logWriter);

        try
        {
            await StopAsync().ConfigureAwait(false);
        }
        finally
        {
            BaseUri = null;
            if (!alreadyOwnedLogWriter)
            {
                await logWriter.DisposeAsync().ConfigureAwait(false);
            }
        }
    }

    private static int GetAvailableLoopbackPort()
    {
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        try
        {
            return ((IPEndPoint)listener.LocalEndpoint).Port;
        }
        finally
        {
            listener.Stop();
        }
    }

    private static void WriteLogLine(TextWriter logWriter, string? line)
    {
        if (line is not null)
        {
            logWriter.WriteLine(line);
        }
    }
}
