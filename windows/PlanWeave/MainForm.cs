using System.ComponentModel;
using System.Diagnostics;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace PlanWeave;

public sealed class MainForm : Form
{
    private static readonly Uri RuntimeDownloadUri = new("https://developer.microsoft.com/microsoft-edge/webview2/");

    private readonly RuntimePaths _paths = RuntimePaths.Create();
    private readonly WebView2 _webView;
    private readonly Panel _statusPanel;
    private readonly Label _statusLabel;
    private readonly Button _retryButton;
    private readonly Button _downloadRuntimeButton;

    private CancellationTokenSource? _startupCancellationTokenSource;
    private LocalServerProcess? _server;
    private Uri? _allowedBaseUri;
    private bool _isShuttingDown;
    private bool _shutdownComplete;
    private bool _isNewWindowHandlerAttached;

    public MainForm()
    {
        Text = "PlanWeave";
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(980, 640);
        ClientSize = new Size(1440, 900);

        _webView = new WebView2
        {
            Dock = DockStyle.Fill,
            Visible = false,
        };
        _webView.NavigationStarting += HandleNavigationStarting;

        _statusLabel = new Label
        {
            AutoSize = true,
            Anchor = AnchorStyles.None,
            TextAlign = ContentAlignment.MiddleCenter,
        };

        _retryButton = new Button
        {
            AutoSize = true,
            Anchor = AnchorStyles.None,
            Text = "重试",
            Visible = false,
            Enabled = false,
        };
        _retryButton.Click += async (_, _) => await StartApplicationAsync();

        _downloadRuntimeButton = new Button
        {
            AutoSize = true,
            Anchor = AnchorStyles.None,
            Text = "下载 WebView2 Runtime",
            Visible = false,
            Enabled = false,
        };
        _downloadRuntimeButton.Click += (_, _) => OpenRuntimeDownloadPage();

        var statusLayout = new TableLayoutPanel
        {
            Anchor = AnchorStyles.None,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 1,
            RowCount = 3,
        };
        statusLayout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        statusLayout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        statusLayout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        statusLayout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        statusLayout.Controls.Add(_statusLabel, 0, 0);
        statusLayout.Controls.Add(_retryButton, 0, 1);
        statusLayout.Controls.Add(_downloadRuntimeButton, 0, 2);

        _statusPanel = new Panel
        {
            Dock = DockStyle.Fill,
            Visible = true,
        };
        _statusPanel.Controls.Add(statusLayout);
        _statusPanel.Resize += (_, _) => CenterStatusLayout(statusLayout);
        statusLayout.SizeChanged += (_, _) => CenterStatusLayout(statusLayout);

        Controls.Add(_webView);
        Controls.Add(_statusPanel);

        Shown += async (_, _) => await StartApplicationAsync();
        FormClosing += HandleFormClosing;

        ShowStatus("正在打开 PlanWeave…", showRetry: false, showRuntimeDownload: false);
    }

    private async Task StartApplicationAsync()
    {
        if (_isShuttingDown || IsDisposed || !IsHandleCreated)
        {
            return;
        }

        _startupCancellationTokenSource?.Cancel();
        _startupCancellationTokenSource?.Dispose();
        _startupCancellationTokenSource = new CancellationTokenSource();
        var cancellationToken = _startupCancellationTokenSource.Token;

        ShowStatus("正在打开 PlanWeave…", showRetry: false, showRuntimeDownload: false);

        try
        {
            _server ??= new LocalServerProcess(_paths);
            var baseUri = await _server.StartAsync(cancellationToken).ConfigureAwait(true);
            cancellationToken.ThrowIfCancellationRequested();

            CoreWebView2Environment.GetAvailableBrowserVersionString();
            var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: _paths.WebViewDataDirectory)
                .ConfigureAwait(true);
            cancellationToken.ThrowIfCancellationRequested();

            await _webView.EnsureCoreWebView2Async(environment).ConfigureAwait(true);
            cancellationToken.ThrowIfCancellationRequested();

            AttachCoreWebView2Handlers();
            _allowedBaseUri = baseUri;
            _webView.CoreWebView2.Settings.AreDevToolsEnabled = false;
            _webView.CoreWebView2.Navigate(baseUri.ToString());
            ShowWebView();
        }
        catch (OperationCanceledException)
        {
        }
        catch (WebView2RuntimeNotFoundException)
        {
            await ResetServerAsync().ConfigureAwait(true);
            ShowStatus(
                "WebView2 Runtime 未安装，请下载安装后重试。",
                showRetry: true,
                showRuntimeDownload: true);
        }
        catch (Exception ex)
        {
            await ResetServerAsync().ConfigureAwait(true);
            ShowStatus($"PlanWeave 启动失败：{ex.Message}", showRetry: true, showRuntimeDownload: false);
        }
    }

    private void ShowStatus(string message, bool showRetry, bool showRuntimeDownload)
    {
        if (IsDisposed || !IsHandleCreated)
        {
            return;
        }

        _webView.Visible = false;
        _statusPanel.Visible = true;
        _statusPanel.BringToFront();
        _statusLabel.Text = message;
        _retryButton.Visible = showRetry;
        _retryButton.Enabled = showRetry;
        _downloadRuntimeButton.Visible = showRuntimeDownload;
        _downloadRuntimeButton.Enabled = showRuntimeDownload;
    }

    private void ShowWebView()
    {
        if (IsDisposed || !IsHandleCreated)
        {
            return;
        }

        _statusPanel.Visible = false;
        _webView.Visible = true;
        _webView.BringToFront();
    }

    private void HandleNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs args)
    {
        if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out var targetUri) || IsAllowedLocalNavigation(targetUri))
        {
            return;
        }

        args.Cancel = true;
        OpenExternalUri(targetUri);
    }

    private void HandleNewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs args)
    {
        args.Handled = true;

        if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out var targetUri))
        {
            return;
        }

        if (IsAllowedLocalNavigation(targetUri))
        {
            _webView.CoreWebView2.Navigate(targetUri.ToString());
            return;
        }

        OpenExternalUri(targetUri);
    }

    private bool IsAllowedLocalNavigation(Uri targetUri)
    {
        return _allowedBaseUri is not null
            && Uri.Compare(
                targetUri,
                _allowedBaseUri,
                UriComponents.SchemeAndServer,
                UriFormat.Unescaped,
                StringComparison.OrdinalIgnoreCase) == 0;
    }

    private static void OpenRuntimeDownloadPage()
    {
        OpenExternalUri(RuntimeDownloadUri);
    }

    private static bool IsAllowedExternalUri(Uri uri)
    {
        return uri.Scheme == Uri.UriSchemeHttp
            || uri.Scheme == Uri.UriSchemeHttps;
    }

    private static void OpenExternalUri(Uri uri)
    {
        if (!IsAllowedExternalUri(uri))
        {
            return;
        }

        try
        {
            Process.Start(new ProcessStartInfo(uri.ToString())
            {
                UseShellExecute = true,
            });
        }
        catch (Win32Exception ex)
        {
            ShowExternalUriError(ex);
        }
        catch (InvalidOperationException ex)
        {
            ShowExternalUriError(ex);
        }
    }

    private static void ShowExternalUriError(Exception ex)
    {
        MessageBox.Show(
            $"无法打开外部链接：{ex.Message}",
            "PlanWeave",
            MessageBoxButtons.OK,
            MessageBoxIcon.Warning);
    }

    private async void HandleFormClosing(object? sender, FormClosingEventArgs args)
    {
        if (_shutdownComplete)
        {
            return;
        }

        if (_isShuttingDown)
        {
            args.Cancel = true;
            return;
        }

        args.Cancel = true;
        _isShuttingDown = true;
        _startupCancellationTokenSource?.Cancel();

        try
        {
            await ShutdownAsync().ConfigureAwait(true);
        }
        catch (Exception ex)
        {
            // Process termination was already attempted by LocalServerProcess.DisposeAsync; log and let close continue.
            AppendShutdownError(ex);
            MessageBox.Show(
                $"PlanWeave 关闭时遇到问题，已尽力停止本地服务。详情请查看日志：{_paths.LogFile}",
                "PlanWeave",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning);
        }
        finally
        {
            _shutdownComplete = true;
            if (!IsDisposed && IsHandleCreated)
            {
                BeginInvoke((MethodInvoker)Close);
            }
        }
    }

    private async Task ShutdownAsync()
    {
        _startupCancellationTokenSource?.Cancel();
        _startupCancellationTokenSource?.Dispose();
        _startupCancellationTokenSource = null;

        await ResetServerAsync().ConfigureAwait(true);
        _webView.Dispose();
    }

    private async Task ResetServerAsync()
    {
        var server = _server;
        _server = null;
        if (server is not null)
        {
            await server.DisposeAsync().ConfigureAwait(false);
        }
    }

    private void AttachCoreWebView2Handlers()
    {
        if (_isNewWindowHandlerAttached)
        {
            return;
        }

        _webView.CoreWebView2.NewWindowRequested += HandleNewWindowRequested;
        _isNewWindowHandlerAttached = true;
    }

    private void AppendShutdownError(Exception exception)
    {
        var message = $"[{DateTimeOffset.Now:O}] PlanWeave shutdown cleanup failed: {exception}\n";
        File.AppendAllText(_paths.LogFile, message);
    }

    private void CenterStatusLayout(Control statusLayout)
    {
        statusLayout.Left = Math.Max(0, (_statusPanel.ClientSize.Width - statusLayout.Width) / 2);
        statusLayout.Top = Math.Max(0, (_statusPanel.ClientSize.Height - statusLayout.Height) / 2);
    }
}
