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
        if (args.Length >= 3 && args[0] == "create-admin")
        {
            return await CreateAdmin(args[1], args[2]);
        }
        Console.WriteLine("Команды:\n  dotnet Akari.dll make-admin EMAIL\n  dotnet Akari.dll create-admin EMAIL PASSWORD");
        return 1;
    }

    /// Создаёт администратора с почтой и паролем или обновляет пароль существующего.
    private static async Task<int> CreateAdmin(string email, string password)
    {
        email = email.Trim().ToLowerInvariant();
        if (!Rules.EmailPattern.IsMatch(email))
        {
            Console.WriteLine("Некорректный email");
            return 1;
        }
        if (password.Length < 8)
        {
            Console.WriteLine("Пароль: не менее 8 символов");
            return 1;
        }
        await Installer.EnsureInstalledAsync();
        await using var conn = new MySqlConnection(Settings.ConnectionString());
        await conn.OpenAsync();
        var sql = new Sql(conn);
        var hash = BCrypt.Net.BCrypt.HashPassword(password, 10);
        var existing = await sql.First("SELECT id FROM users WHERE email = ?", email);
        if (existing is null)
        {
            await sql.Exec(
                "INSERT INTO users (email, password_hash, display_name, role) VALUES (?, ?, ?, 'admin')",
                email, hash, "akari_admin");
            Console.WriteLine($"Готово: создан администратор {email}");
        }
        else
        {
            await sql.Exec("UPDATE users SET password_hash = ?, role = 'admin' WHERE id = ?", hash, existing.I("id"));
            Console.WriteLine($"Готово: для {email} задан новый пароль и роль администратора");
        }
        return 0;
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
