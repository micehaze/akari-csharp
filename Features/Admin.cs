using System.Security.Cryptography;
using System.Text.Json.Nodes;
using Akari.Core;

namespace Akari.Features;

/// Раздел администратора: типы локаций, партнёрские площадки и авторские тесты.
public static class Admin
{
    private static readonly string[] CoverKeys = { "japan", "china", "india", "thailand", "indonesia", "south-korea" };
    private static readonly string[] Colors = { "amber", "aqua", "bubblegum", "lime", "mint", "pink" };
    private const int QuizMaxQuestions = 10;

    public static async Task CreateVenueType(HttpContext ctx)
    {
        Http.RequireMethod(ctx, "POST");
        await Session.RequireAdmin(ctx);
        var label = J.S(await Http.Body(ctx), "label").Trim();
        if (Compat.Len(label) < 2 || Compat.Len(label) > 30)
        {
            throw new ApiError("Название: от 2 до 30 символов");
        }
        var sql = await Db.Get(ctx);
        if (await sql.First("SELECT 1 FROM venue_types WHERE LOWER(label_ru) = LOWER(?)", label) is not null)
        {
            throw new ApiError("Такой тип уже есть", 409);
        }
        var code = "lt" + Compat.Base36(DateTimeOffset.UtcNow.ToUnixTimeSeconds()) + RandomNumberGenerator.GetInt32(10, 100);
        await sql.Exec(
            "INSERT INTO venue_types (code, label_ru, label_en, is_online, sort_order) VALUES (?, ?, ?, 0, 100)",
            code, label, label);
        await Http.JsonOut(ctx, new { code }, 201);
    }

    public static async Task CreatePartner(HttpContext ctx)
    {
        Http.RequireMethod(ctx, "POST");
        await Session.RequireAdmin(ctx);
        var b = await Http.Body(ctx);
        var type = J.S(b, "type");
        var name = J.S(b, "name").Trim();
        var site = J.S(b, "site").Trim();
        var addr = J.S(b, "addr").Trim();
        var perk = J.S(b, "perk").Trim();

        if (Compat.Len(name) < 2 || Compat.Len(name) > 60)
        {
            throw new ApiError("Укажите название площадки");
        }
        if (!Rules.HttpsPattern.IsMatch(site) || Compat.Bytes(site) > 255)
        {
            throw new ApiError("Сайт должен начинаться с https://");
        }
        if (Compat.Len(addr) < 5 || Compat.Len(addr) > 200 || !addr.Contains("Москва"))
        {
            throw new ApiError("Укажите адрес площадки в Москве");
        }
        if (Compat.Len(perk) < 3 || Compat.Len(perk) > 120)
        {
            throw new ApiError("Опишите купон или выгоду");
        }

        var sql = await Db.Get(ctx);
        if (await sql.First("SELECT 1 FROM venue_types WHERE code = ? AND is_online = 0", type) is null)
        {
            throw new ApiError("Выберите тип локации (офлайн)");
        }
        await sql.Exec(
            "INSERT INTO partners (venue_type, name, address, perk, site_url) VALUES (?, ?, ?, ?, ?)",
            type, name, addr, perk, site);
        await Http.JsonOut(ctx, new { id = sql.LastId }, 201);
    }

    /// Авторский тест. Исход вопроса задаётся индексом исхода в массиве outcomes.
    public static async Task CreateQuiz(HttpContext ctx)
    {
        Http.RequireMethod(ctx, "POST");
        var admin = await Session.RequireAdmin(ctx);
        var adminId = (long)admin["id"]!;
        var b = await Http.Body(ctx);
        var title = J.S(b, "title").Trim();
        var desc = J.S(b, "desc").Trim();
        if (Compat.Len(title) < 3 || Compat.Len(title) > 120)
        {
            throw new ApiError("Укажите название теста (от 3 символов)");
        }

        var outcomes = new List<(string Title, string Text, string Badge)>();
        if (b["outcomes"] is JsonArray outcomeNodes)
        {
            foreach (var node in outcomeNodes)
            {
                var o = node as JsonObject ?? new JsonObject();
                var oTitle = J.S(o, "title").Trim();
                if (oTitle == "")
                {
                    continue;
                }
                var text = J.S(o, "text").Trim();
                if (text == "")
                {
                    text = "—";
                }
                var badge = J.S(o, "badge").Trim();
                if (badge == "")
                {
                    badge = oTitle;
                }
                outcomes.Add((Compat.Sub(oTitle, 80), Compat.Sub(text, 1000), Compat.Sub(badge, 40)));
            }
        }
        if (outcomes.Count < 2)
        {
            throw new ApiError("Добавьте минимум два исхода с названием");
        }

        if (b["questions"] is not JsonArray questionNodes || questionNodes.Count == 0)
        {
            throw new ApiError("Добавьте хотя бы один вопрос");
        }
        if (questionNodes.Count > QuizMaxQuestions)
        {
            throw new ApiError($"Максимум {QuizMaxQuestions} вопросов в тесте");
        }

        var clean = new List<(string Text, List<(string Text, int Outcome)> Options)>();
        foreach (var qNode in questionNodes)
        {
            var q = qNode as JsonObject ?? new JsonObject();
            var qText = J.S(q, "text").Trim();
            if (Compat.Len(qText) < 3)
            {
                throw new ApiError("У каждого вопроса должен быть текст");
            }
            var options = new List<(string Text, int Outcome)>();
            if (q["options"] is JsonArray optionNodes)
            {
                foreach (var opNode in optionNodes)
                {
                    var op = opNode as JsonObject ?? new JsonObject();
                    var opText = J.S(op, "text").Trim();
                    if (opText == "")
                    {
                        continue;
                    }
                    var index = J.I(op, "outcome");
                    options.Add((Compat.Sub(opText, 120), index >= 0 && index < outcomes.Count ? (int)index : 0));
                }
            }
            if (options.Count < 2)
            {
                throw new ApiError("У каждого вопроса нужно минимум два варианта ответа");
            }
            clean.Add((Compat.Sub(qText, 200), options));
        }

        var sql = await Db.Get(ctx);
        var id = await Db.Tx<long>(ctx, async tx =>
        {
            await tx.Exec(
                "INSERT INTO quizzes (title, description, cover_key, color, is_custom, created_by) VALUES (?, ?, ?, ?, 1, ?)",
                Compat.Sub(title, 120), Compat.Sub(desc != "" ? desc : "Авторский тест", 200), CoverKeys[0], "amber", adminId);
            var quizId = tx.LastId;

            var outcomeIds = new List<long>();
            for (var i = 0; i < outcomes.Count; i++)
            {
                var o = outcomes[i];
                await tx.Exec(
                    "INSERT INTO quiz_outcomes (quiz_id, position, title, text, badge, cover_key, color) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    quizId, i, o.Title, o.Text, o.Badge, CoverKeys[i % CoverKeys.Length], Colors[i % Colors.Length]);
                outcomeIds.Add(tx.LastId);
            }

            for (var pos = 0; pos < clean.Count; pos++)
            {
                var q = clean[pos];
                await tx.Exec("INSERT INTO quiz_questions (quiz_id, position, text) VALUES (?, ?, ?)", quizId, pos, q.Text);
                var questionId = tx.LastId;
                for (var optPos = 0; optPos < q.Options.Count; optPos++)
                {
                    var op = q.Options[optPos];
                    await tx.Exec(
                        "INSERT INTO quiz_options (question_id, position, text, outcome_id) VALUES (?, ?, ?, ?)",
                        questionId, optPos, op.Text, outcomeIds[op.Outcome]);
                }
            }
            return quizId;
        });
        await Http.JsonOut(ctx, new { id }, 201);
    }

    public static async Task DeleteQuiz(HttpContext ctx, long id)
    {
        Http.RequireMethod(ctx, "POST");
        await Session.RequireAdmin(ctx);
        var sql = await Db.Get(ctx);
        var row = await sql.First("SELECT is_custom FROM quizzes WHERE id = ?", id);
        if (row is null)
        {
            throw new ApiError("Тест не найден", 404);
        }
        if (row.I("is_custom") != 1)
        {
            throw new ApiError("Встроенные тесты нельзя удалить", 403);
        }
        await sql.Exec("DELETE FROM quizzes WHERE id = ?", id);
        await Http.JsonOut(ctx, new { ok = true });
    }

    private static readonly string[] NewsColors = { "amber", "aqua", "bubblegum", "lime", "mint", "pink" };

    /// Новость для раздела «Партнёры» или «Культура» на главной.
    public static async Task CreateContent(HttpContext ctx)
    {
        Http.RequireMethod(ctx, "POST");
        await Session.RequireAdmin(ctx);
        var b = await Http.Body(ctx);
        var kind = J.S(b, "kind");
        var tag = J.S(b, "tag").Trim();
        var title = J.S(b, "title").Trim();
        var body = J.S(b, "body").Trim();
        var color = J.S(b, "color");
        var key = J.S(b, "key");

        if (kind != "partner" && kind != "culture")
        {
            throw new ApiError("Выберите раздел: партнёры или культура", 422);
        }
        if (Compat.Len(tag) < 1 || Compat.Len(tag) > 30)
        {
            throw new ApiError("Тег: от 1 до 30 символов", 422);
        }
        if (Compat.Len(title) < 3 || Compat.Len(title) > 120)
        {
            throw new ApiError("Заголовок: от 3 до 120 символов", 422);
        }
        if (Compat.Len(body) < 10 || Compat.Len(body) > 400)
        {
            throw new ApiError("Текст новости: от 10 до 400 символов", 422);
        }
        if (!NewsColors.Contains(color))
        {
            throw new ApiError("Выберите цвет", 422);
        }

        var sql = await Db.Get(ctx);
        if (await sql.First("SELECT 1 FROM regions WHERE code = ?", key) is null)
        {
            throw new ApiError("Выберите страну для обложки", 422);
        }
        var max = Convert.ToInt64(await sql.Scalar("SELECT COALESCE(MAX(position), 0) FROM content_items"));
        await sql.Exec(
            "INSERT INTO content_items (kind, tag, title, body, color, cover_key, position) VALUES (?, ?, ?, ?, ?, ?, ?)",
            kind, tag, title, body, color, key, max + 1);
        await Http.JsonOut(ctx, new { id = sql.LastId }, 201);
    }

    public static async Task DeleteContent(HttpContext ctx, long id)
    {
        Http.RequireMethod(ctx, "POST");
        await Session.RequireAdmin(ctx);
        var sql = await Db.Get(ctx);
        var row = await sql.First("SELECT kind FROM content_items WHERE id = ?", id);
        if (row is null)
        {
            throw new ApiError("Новость не найдена", 404);
        }
        if (row.S("kind") == "fact")
        {
            throw new ApiError("Факты удаляются отдельно", 403);
        }
        await sql.Exec("DELETE FROM content_items WHERE id = ?", id);
        await Http.JsonOut(ctx, new { ok = true });
    }
}
