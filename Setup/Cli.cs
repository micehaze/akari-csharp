using Akari.Core;
using MySqlConnector;

namespace Akari.Setup;

/// Командная строка: dotnet Akari.dll make-admin EMAIL.
public static class Cli
{
    public static async Task<int> Run(string[] args)
    {
        if (args.Length >= 2 && args[0] == "make-admin")
        {
            return await MakeAdmin(args[1]);
        }
        Console.WriteLine("Команды:\n  dotnet Akari.dll make-admin EMAIL");
        return 1;
    }

    private static async Task<int> MakeAdmin(string email)
    {
        await Installer.EnsureInstalledAsync();
        await using var conn = new MySqlConnection(Settings.ConnectionString());
        await conn.OpenAsync();
        var sql = new Sql(conn);
        var changed = await sql.Exec("UPDATE users SET role = 'admin' WHERE email = ?", email.Trim().ToLowerInvariant());
        if (changed > 0)
        {
            Console.WriteLine($"Готово: {email} теперь администратор");
            return 0;
        }
        Console.WriteLine("Пользователь с таким email не найден. Сначала зарегистрируйтесь на сайте.");
        return 1;
    }
}
