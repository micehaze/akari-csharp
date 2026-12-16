using Akari.Core;
using MySqlConnector;

namespace Akari.Setup;

/// Создаёт 15 таблиц из schema.sql и при первом запуске загружает демо-данные.
/// Отметка об установке — файл storage/installed.lock.
public static class Installer
{
    public static async Task EnsureInstalledAsync()
    {
        var lockPath = Path.Combine(Settings.StorageDir, "installed.lock");
        if (File.Exists(lockPath))
        {
            return;
        }
        await using var conn = new MySqlConnection(Settings.ConnectionString());
        await conn.OpenAsync();
        var sql = new Sql(conn);

        var schemaPath = Path.Combine(AppContext.BaseDirectory, "Setup", "schema.sql");
        var script = await File.ReadAllTextAsync(schemaPath);
        foreach (var statement in script.Split(';').Select(s => s.Trim()).Where(s => s.Length > 0))
        {
            await sql.Exec(statement);
        }

        var regions = await sql.Scalar("SELECT COUNT(*) FROM regions");
        if (Convert.ToInt64(regions) == 0)
        {
            await using var tx = await conn.BeginTransactionAsync();
            await Seed.SeedDemoAsync(new Sql(conn, (MySqlTransaction)tx));
            await tx.CommitAsync();
        }

        Directory.CreateDirectory(Settings.StorageDir);
        await File.WriteAllTextAsync(lockPath, DateTime.Now.ToString("o"));
    }
}
