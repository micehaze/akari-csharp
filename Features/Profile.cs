using Akari.Core;

namespace Akari.Features;

/// Профиль: никнейм, «О себе», аватар (пресет или загруженное фото).
public static class Profile
{
    public static async Task Update(HttpContext ctx)
    {
        Http.RequireMethod(ctx, "POST");
        var user = await Session.RequireUser(ctx);
        var userId = (long)user["id"]!;
        var b = await Http.Body(ctx);

        var name = J.S(b, "displayName").Trim();
        if (!Rules.NickPattern.IsMatch(name))
        {
            throw new ApiError("От 3 до 20 символов: буквы, цифры и _");
        }
        var bio = Compat.Sub(J.S(b, "bio"), 150);

        var preset = J.I(b, "avatarPreset");
        if (preset < 0 || preset > 5)
        {
            preset = 0;
        }
        string? photo = null;
        if (b["avatarPhoto"] is not null)
        {
            photo = J.S(b, "avatarPhoto");
            if (!photo.StartsWith("data:image/", StringComparison.Ordinal) || Compat.Bytes(photo) > 500_000)
            {
                throw new ApiError("Фото: изображение до 350 КБ");
            }
        }

        var sql = await Db.Get(ctx);
        var taken = await sql.First("SELECT 1 FROM users WHERE display_name = ? AND id <> ?", name, userId);
        if (taken is not null)
        {
            throw new ApiError("Этот никнейм уже занят", 409);
        }

        await sql.Exec(
            "UPDATE users SET display_name = ?, bio = ?, avatar_preset = ?, avatar_photo = ? WHERE id = ?",
            name, bio, preset, photo, userId);
        await Http.JsonOut(ctx, new { ok = true });
    }
}
