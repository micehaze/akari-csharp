using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http;

namespace Akari.Core;

/// Ошибка, которую можно показать пользователю (аналог ApiError в PHP).
public sealed class ApiError : Exception
{
    public ApiError(string message, int status = 400) : base(message)
    {
        Status = status;
    }

    public int Status { get; }
}

public static class Http
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    /// Ответ JSON с нужным статусом (аналог json_out).
    public static Task JsonOut(HttpContext ctx, object data, int status = 200)
    {
        ctx.Response.StatusCode = status;
        ctx.Response.Headers["Cache-Control"] = "no-store";
        return ctx.Response.WriteAsJsonAsync(data, JsonOptions, "application/json; charset=utf-8");
    }

    public static void RequireMethod(HttpContext ctx, string method)
    {
        if (!string.Equals(ctx.Request.Method, method, StringComparison.OrdinalIgnoreCase))
        {
            throw new ApiError("Метод не поддерживается", 405);
        }
    }

    /// Тело запроса как JSON-объект. Лимит 700 КБ (нужен для фото профиля).
    public static async Task<JsonObject> Body(HttpContext ctx)
    {
        if (ctx.Items["body"] is JsonObject cached)
        {
            return cached;
        }
        using var ms = new MemoryStream();
        var buffer = new byte[8192];
        int read;
        while ((read = await ctx.Request.Body.ReadAsync(buffer)) > 0)
        {
            if (ms.Length + read > 700_000)
            {
                throw new ApiError("Слишком большой запрос", 413);
            }
            ms.Write(buffer, 0, read);
        }
        JsonObject obj;
        try
        {
            obj = JsonNode.Parse(System.Text.Encoding.UTF8.GetString(ms.ToArray())) as JsonObject ?? new JsonObject();
        }
        catch (JsonException)
        {
            obj = new JsonObject();
        }
        ctx.Items["body"] = obj;
        return obj;
    }
}

/// Разбор полей тела запроса с поведением, близким к приведению типов в PHP.
public static class J
{
    public static bool Has(JsonObject b, string key) => b[key] is not null;

    /// Строка: отсутствующее или null поле даёт пустую строку.
    public static string S(JsonObject b, string key)
    {
        var node = b[key];
        if (node is not JsonValue value)
        {
            return node is null ? "" : node.ToJsonString();
        }
        if (value.TryGetValue<string>(out var s))
        {
            return s;
        }
        if (value.TryGetValue<bool>(out var flag))
        {
            return flag ? "1" : "";
        }
        return value.ToJsonString();
    }

    /// Целое число; при ошибке возвращается значение по умолчанию.
    public static long I(JsonObject b, string key, long fallback = 0)
    {
        if (b[key] is not JsonValue value)
        {
            return fallback;
        }
        if (value.TryGetValue<long>(out var l))
        {
            return l;
        }
        if (value.TryGetValue<double>(out var d))
        {
            return (long)Math.Truncate(d);
        }
        if (value.TryGetValue<string>(out var s) && long.TryParse(s, out var parsed))
        {
            return parsed;
        }
        return fallback;
    }

    public static bool Flag(JsonObject b, string key) =>
        b[key] is JsonValue value && value.TryGetValue<bool>(out var flag) && flag;

    public static JsonObject? Obj(JsonObject b, string key) => b[key] as JsonObject;

    public static JsonArray? Arr(JsonObject b, string key) => b[key] as JsonArray;
}
