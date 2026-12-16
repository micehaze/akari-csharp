using Akari.Core;
using Card = System.Collections.Generic.Dictionary<string, object?>;

namespace Akari.Features;

/// Всё, что нужно интерфейсу, одним ответом. Вызывается при запуске и после каждого действия.
public static class State
{
    public static async Task Get(HttpContext ctx)
    {
        Http.RequireMethod(ctx, "GET");
        var me = await Session.CurrentUser(ctx);
        var viewer = me is null ? 0L : (long)me["id"]!;
        var sql = await Db.Get(ctx);

        var regions = (await sql.Rows("SELECT code, name_ru, name_en FROM regions ORDER BY sort_order"))
            .Select(r => new Card { ["code"] = r.S("code"), ["nameRu"] = r.S("name_ru"), ["nameEn"] = r.S("name_en") })
            .ToList();

        var venueTypes = (await sql.Rows("SELECT code, label_ru, label_en, is_online FROM venue_types ORDER BY sort_order, code"))
            .Select(r => new Card
            {
                ["code"] = r.S("code"),
                ["labelRu"] = r.S("label_ru"),
                ["labelEn"] = r.S("label_en"),
                ["online"] = r.I("is_online") == 1,
            })
            .ToList();

        var partners = (await sql.Rows("SELECT id, venue_type, name, address, perk, site_url FROM partners ORDER BY id"))
            .Select(r => new Card
            {
                ["id"] = r.I("id"),
                ["type"] = r.S("venue_type"),
                ["name"] = r.S("name"),
                ["addr"] = r.S("address"),
                ["perk"] = r.S("perk"),
                ["site"] = r.S("site_url"),
            })
            .ToList();

        var content = (await sql.Rows("SELECT id, kind, tag, title, body, color, cover_key FROM content_items ORDER BY position, id"))
            .Select(r => new Card
            {
                ["id"] = r.I("id"),
                ["kind"] = r.S("kind"),
                ["tag"] = r.S("tag"),
                ["title"] = r.S("title"),
                ["body"] = r.S("body"),
                ["color"] = r.S("color"),
                ["key"] = r.S("cover_key"),
            })
            .ToList();

        var quizResults = new List<Card>();
        if (viewer != 0)
        {
            var rows = await sql.Rows(
                @"SELECT r.quiz_id, q.title AS quiz_title, o.title AS outcome_title, o.badge, r.score,
                         DATE_FORMAT(r.created_at, '%Y-%m-%d') AS date
                    FROM quiz_results r
                    JOIN quizzes q ON q.id = r.quiz_id
                    JOIN quiz_outcomes o ON o.id = r.outcome_id
                   WHERE r.user_id = ? ORDER BY r.created_at, r.quiz_id",
                viewer);
            quizResults = rows.Select(r => new Card
            {
                ["quizId"] = r.I("quiz_id"),
                ["quizTitle"] = r.S("quiz_title"),
                ["outcome"] = r.S("outcome_title"),
                ["badge"] = r.S("badge"),
                ["score"] = r.S("score"),
                ["date"] = r.S("date"),
            }).ToList();
        }

        var events = await Events.LoadEvents(sql, viewer);
        var quizzes = await Quizzes.ForState(sql);
        var stats = viewer != 0 ? await Events.VisitStats(sql, viewer) : (0L, 0L);

        await Http.JsonOut(ctx, new Card
        {
            ["me"] = me,
            ["isAdmin"] = me is not null && (string)me["role"]! == "admin",
            ["organizerMin"] = Settings.OrganizerMinAttended,
            ["regions"] = regions,
            ["venueTypes"] = venueTypes,
            ["partners"] = partners,
            ["events"] = events,
            ["content"] = content,
            ["quizzes"] = quizzes,
            ["quizResults"] = quizResults,
            ["stats"] = new Card { ["visited"] = stats.Item1, ["orgConfirmed"] = stats.Item2 },
        });
    }
}
