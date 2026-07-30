namespace PlanWeave;

public sealed record RuntimePaths(
    string AppDirectory,
    string NodeExecutable,
    string ServerScript,
    string WebDirectory,
    string DataDirectory,
    string BoardFile,
    string WebViewDataDirectory,
    string LogFile)
{
    public static RuntimePaths Create()
    {
        var appDirectory = AppContext.BaseDirectory;
        var dataDirectory = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "PlanWeave");
        var webDirectory = Path.Combine(appDirectory, "Web");

        return new RuntimePaths(
            appDirectory,
            Path.Combine(appDirectory, "Runtime", "node.exe"),
            Path.Combine(webDirectory, "server.mjs"),
            webDirectory,
            dataDirectory,
            Path.Combine(dataDirectory, "board.json"),
            Path.Combine(dataDirectory, "WebView2"),
            Path.Combine(dataDirectory, "server.log"));
    }

    public void EnsureReady()
    {
        Directory.CreateDirectory(DataDirectory);

        RequireFile(NodeExecutable, "缺少 Node.js 运行时，请确认 Runtime/node.exe 已包含在 PlanWeave 便携包中。");
        RequireFile(ServerScript, "缺少本地服务入口，请确认 Web/server.mjs 已包含在 PlanWeave 便携包中。");
        RequireDirectory(
            Path.Combine(WebDirectory, "dist", "client"),
            "缺少前端静态资源，请重新构建便携包并确认 Web/dist/client 存在。");
        RequireDirectory(
            Path.Combine(WebDirectory, "dist", "server"),
            "缺少服务端渲染资源，请重新构建便携包并确认 Web/dist/server 存在。");
    }

    private static void RequireFile(string path, string message)
    {
        if (!File.Exists(path))
        {
            throw new FileNotFoundException($"{message} 路径：{path}", path);
        }
    }

    private static void RequireDirectory(string path, string message)
    {
        if (!Directory.Exists(path))
        {
            throw new DirectoryNotFoundException($"{message} 路径：{path}");
        }
    }
}
