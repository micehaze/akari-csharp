using Microsoft.Extensions.Configuration;
using MySqlConnector;

namespace Akari.Core;

/// Настройки из appsettings.json, appsettings.Local.json и переменных окружения (префикс AKARI_).
public static class Settings
{
    public static string DbHost { get; private set; } = "127.0.0.1";
    public static uint DbPort { get; private set; } = 3306;
    public static string DbName { get; private set; } = "akari";
    public static string DbUser { get; private set; } = "akari_user";
    public static string DbPassword { get; private set; } = "";
    public static string DemoCheckinCode { get; private set; } = "1234";
    public static int OrganizerMinAttended { get; private set; } = 0;
    public static string StorageDir { get; set; } = "storage";

    public static void Load(IConfiguration c)
    {
        DbHost = c["Db:Host"] ?? DbHost;
        DbPort = uint.TryParse(c["Db:Port"], out var port) ? port : DbPort;
        DbName = c["Db:Name"] ?? DbName;
        DbUser = c["Db:User"] ?? DbUser;
        DbPassword = c["Db:Password"] ?? DbPassword;
        DemoCheckinCode = c["Demo:CheckinCode"] ?? DemoCheckinCode;
        OrganizerMinAttended = int.TryParse(c["Rules:OrganizerMinAttended"], out var min) ? min : OrganizerMinAttended;
    }

    /// Строка подключения собирается через builder, чтобы пароль с особыми символами не ломал её.
    public static string ConnectionString()
    {
        var b = new MySqlConnectionStringBuilder
        {
            Server = DbHost,
            Port = DbPort,
            Database = DbName,
            UserID = DbUser,
            Password = DbPassword,
            CharacterSet = "utf8mb4",
        };
        return b.ConnectionString;
    }
}
