using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http;

namespace Akari.Core;

/// Сессии: в cookie уходит случайный токен, в базе хранится его SHA-256.
public static class Session
{
    public const string CookieName = "akari_session";
    public const int Days = 30;

    private static readonly Regex TokenPattern = new(@"^[a-f0-9]{64}$");

    /// Флаг Secure ставится только для https-запросов: браузер не сохраняет Secure-cookie по http.
    public static bool IsHttps(HttpRequest request) =>
        request.IsHttps || string.Equals(request.Headers["X-Forwarded-Proto"].ToString(), "https", StringComparison.OrdinalIgnoreCase);

    public static string Sha256Hex(string value) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value))).ToLowerInvariant();

    public static async Task Create(HttpContext ctx, Sql sql, long userId)
    {
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
        await sql.Exec(
            "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))",
            Sha256Hex(token), userId);
        ctx.Response.Cookies.Append(CookieName, token, new CookieOptions
        {
            Expires = DateTimeOffset.UtcNow.AddDays(Days),
            Path = "/",
            HttpOnly = true,
            SameSite = SameSiteMode.Lax,
            Secure = IsHttps(ctx.Request),
        });
    }

    public static async Task Destroy(HttpContext ctx, Sql sql)
    {
        var token = ctx.Request.Cookies[CookieName] ?? "";
        if (TokenPattern.IsMatch(token))
        {
            await sql.Exec("DELETE FROM sessions WHERE token_hash = ?", Sha256Hex(token));
        }
        ctx.Response.Cookies.Append(CookieName, "", new CookieOptions
        {
            Expires = DateTimeOffset.UnixEpoch,
            Path = "/",
            HttpOnly = true,
            SameSite = SameSiteMode.Lax,
            Secure = IsHttps(ctx.Request),
        });
    }

    /// Текущий пользователь или null. Результат кэшируется на время запроса.
    public static async Task<Dictionary<string, object?>?> CurrentUser(HttpContext ctx)
    {
        if (ctx.Items.ContainsKey("me"))
        {
            return ctx.Items["me"] as Dictionary<string, object?>;
        }
        Dictionary<string, object?>? user = null;
        var token = ctx.Request.Cookies[CookieName] ?? "";
        if (TokenPattern.IsMatch(token))
        {
            var sql = await Db.Get(ctx);
            var row = await sql.First(
                @"SELECT u.id, u.email, u.display_name, u.bio, u.avatar_preset, u.avatar_photo, u.role
                    FROM sessions s JOIN users u ON u.id = s.user_id
                   WHERE s.token_hash = ? AND s.expires_at > NOW()",
                Sha256Hex(token));
            if (row is not null)
            {
                user = new Dictionary<string, object?>
                {
                    ["id"] = row.I("id"),
                    ["email"] = row.S("email"),
                    ["displayName"] = row.S("display_name"),
                    ["bio"] = row.S("bio"),
                    ["avatarPreset"] = row.I("avatar_preset"),
                    ["avatarPhoto"] = row.NS("avatar_photo"),
                    ["role"] = row.S("role"),
                };
            }
        }
        ctx.Items["me"] = user;
        return user;
    }

    public static async Task<Dictionary<string, object?>> RequireUser(HttpContext ctx) =>
        await CurrentUser(ctx) ?? throw new ApiError("Войдите в аккаунт, чтобы продолжить", 401);

    public static async Task<Dictionary<string, object?>> RequireAdmin(HttpContext ctx)
    {
        var user = await RequireUser(ctx);
        if ((string)user["role"]! != "admin")
        {
            throw new ApiError("Этот раздел доступен только администратору", 403);
        }
        return user;
    }

    /// Id текущего пользователя или 0 для гостя.
    public static async Task<long> ViewerId(HttpContext ctx)
    {
        var user = await CurrentUser(ctx);
        return user is null ? 0 : (long)user["id"]!;
    }
}
