using Akari.Core;
using MySqlConnector;

namespace Akari.Features;

/// Регистрация, вход и выход. Тексты ошибок совпадают с PHP-версией.
public static class Auth
{
    public static async Task Register(HttpContext ctx)
    {
        Http.RequireMethod(ctx, "POST");
        var b = await Http.Body(ctx);
        var email = J.S(b, "email").Trim().ToLowerInvariant();
        var password = J.S(b, "password");
        var name = J.S(b, "displayName").Trim();

        if (Php.Bytes(email) > 255 || !Rules.EmailPattern.IsMatch(email))
        {
            throw new ApiError("Введите email в формате name@site.ru");
        }
        if (Php.Len(password) < 8)
        {
            throw new ApiError("Пароль: не менее 8 символов");
        }
        if (!Rules.NickPattern.IsMatch(name))
        {
            throw new ApiError("От 3 до 20 символов: буквы, цифры и _");
        }

        var sql = await Db.Get(ctx);
        var taken = await sql.First("SELECT email, display_name FROM users WHERE email = ? OR display_name = ? LIMIT 1", email, name);
        if (taken is not null)
        {
            if (taken.S("email") == email)
            {
                throw new ApiError("Такой email уже зарегистрирован. Войдите", 409);
            }
            throw new ApiError("Этот никнейм уже занят", 409);
        }

        try
        {
            await sql.Exec(
                "INSERT INTO users (email, password_hash, display_name) VALUES (?, ?, ?)",
                email, BCrypt.Net.BCrypt.HashPassword(password, 10), name);
        }
        catch (MySqlException e) when (Db.IsDuplicate(e))
        {
            throw new ApiError("Email или никнейм уже заняты", 409);
        }

        await Session.Create(ctx, sql, sql.LastId);
        await Http.JsonOut(ctx, new { ok = true }, 201);
    }

    public static async Task Login(HttpContext ctx)
    {
        Http.RequireMethod(ctx, "POST");
        var b = await Http.Body(ctx);
        var email = J.S(b, "email").Trim().ToLowerInvariant();
        var password = J.S(b, "password");

        var sql = await Db.Get(ctx);
        var row = await sql.First("SELECT id, password_hash FROM users WHERE email = ?", email);
        // Одно сообщение для неизвестного email и неверного пароля: не раскрываем, зарегистрирован ли адрес.
        if (row is null || !Verify(password, row.S("password_hash")))
        {
            throw new ApiError("Неверный email или пароль", 401);
        }
        await Session.Create(ctx, sql, row.I("id"));
        await Http.JsonOut(ctx, new { ok = true });
    }

    public static async Task Logout(HttpContext ctx)
    {
        Http.RequireMethod(ctx, "POST");
        var sql = await Db.Get(ctx);
        await Session.Destroy(ctx, sql);
        await Http.JsonOut(ctx, new { ok = true });
    }

    private static bool Verify(string password, string hash)
    {
        try
        {
            return BCrypt.Net.BCrypt.Verify(password, hash);
        }
        catch (Exception)
        {
            // Некорректный хеш в базе считаем неверным паролем, как password_verify в PHP.
            return false;
        }
    }
}
