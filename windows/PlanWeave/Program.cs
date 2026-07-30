namespace PlanWeave;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        try
        {
            ApplicationConfiguration.Initialize();
            Application.Run(new MainForm());
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                $"PlanWeave 启动失败：{ex.Message}",
                "PlanWeave",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error);
        }
    }
}
