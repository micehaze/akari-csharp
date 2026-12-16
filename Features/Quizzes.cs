using System.Text.Json.Nodes;
using Akari.Core;
using Card = System.Collections.Generic.Dictionary<string, object?>;

namespace Akari.Features;

/// Тесты: список для клиента, результат (исход определяет сервер) и просмотр для администратора.
public static class Quizzes
{
    /// Тесты с вариантами ответов. Какой исход даёт вариант, клиенту не сообщаем.
    public static async Task<List<Card>> ForState(Sql sql)
    {
        var quizzes = await sql.Rows("SELECT id, title, description, cover_key, color, is_custom FROM quizzes ORDER BY id");
        var outcomes = await sql.Rows("SELECT id, quiz_id, title, text, badge, cover_key, color FROM quiz_outcomes ORDER BY quiz_id, position, id");
        var questions = await sql.Rows("SELECT id, quiz_id, text FROM quiz_questions ORDER BY quiz_id, position, id");
        var options = await sql.Rows("SELECT id, question_id, text FROM quiz_options ORDER BY question_id, position, id");

        var optionsByQuestion = new Dictionary<long, List<Card>>();
        foreach (var o in options)
        {
            var key = o.I("question_id");
            if (!optionsByQuestion.TryGetValue(key, out var list))
            {
                list = new List<Card>();
                optionsByQuestion[key] = list;
            }
            list.Add(new Card { ["id"] = o.I("id"), ["text"] = o.S("text") });
        }

        var questionsByQuiz = new Dictionary<long, List<Card>>();
        foreach (var q in questions)
        {
            var key = q.I("quiz_id");
            if (!questionsByQuiz.TryGetValue(key, out var list))
            {
                list = new List<Card>();
                questionsByQuiz[key] = list;
            }
            list.Add(new Card
            {
                ["id"] = q.I("id"),
                ["text"] = q.S("text"),
                ["options"] = optionsByQuestion.GetValueOrDefault(q.I("id")) ?? new List<Card>(),
            });
        }

        var outcomesByQuiz = new Dictionary<long, List<Card>>();
        foreach (var o in outcomes)
        {
            var key = o.I("quiz_id");
            if (!outcomesByQuiz.TryGetValue(key, out var list))
            {
                list = new List<Card>();
                outcomesByQuiz[key] = list;
            }
            list.Add(new Card
            {
                ["id"] = o.I("id"),
                ["title"] = o.S("title"),
                ["text"] = o.S("text"),
                ["badge"] = o.S("badge"),
                ["key"] = o.S("cover_key"),
                ["color"] = o.S("color"),
            });
        }

        return quizzes.Select(q => new Card
        {
            ["id"] = q.I("id"),
            ["title"] = q.S("title"),
            ["desc"] = q.S("description"),
            ["key"] = q.S("cover_key"),
            ["color"] = q.S("color"),
            ["custom"] = q.I("is_custom") == 1,
            ["outcomes"] = outcomesByQuiz.GetValueOrDefault(q.I("id")) ?? new List<Card>(),
            ["questions"] = questionsByQuiz.GetValueOrDefault(q.I("id")) ?? new List<Card>(),
        }).ToList();
    }

    /// Результат теста. Клиент присылает выбранные варианты, сервер сам определяет исход:
    /// побеждает исход, которого больше всего, при равенстве — тот, что идёт раньше.
    public static async Task Result(HttpContext ctx, long id)
    {
        Http.RequireMethod(ctx, "POST");
        var user = await Session.RequireUser(ctx);
        var userId = (long)user["id"]!;
        var sql = await Db.Get(ctx);

        var questionRows = await sql.Rows("SELECT id FROM quiz_questions WHERE quiz_id = ? ORDER BY position, id", id);
        var questionIds = questionRows.Select(r => r.I("id")).ToList();
        if (questionIds.Count == 0)
        {
            throw new ApiError("Тест не найден", 404);
        }

        var b = await Http.Body(ctx);
        if (b["picks"] is not JsonArray picks || picks.Count != questionIds.Count)
        {
            throw new ApiError("Ответьте на все вопросы", 422);
        }

        var optionRows = await sql.Rows(
            @"SELECT o.id, o.question_id, o.outcome_id FROM quiz_options o
               JOIN quiz_questions q ON q.id = o.question_id WHERE q.quiz_id = ?",
            id);
        var options = new Dictionary<long, (long Question, long Outcome)>();
        foreach (var o in optionRows)
        {
            options[o.I("id")] = (o.I("question_id"), o.I("outcome_id"));
        }

        var tally = new Dictionary<long, int>();
        for (var i = 0; i < picks.Count; i++)
        {
            var optionId = Compat.ToLong(picks[i]);
            if (!options.TryGetValue(optionId, out var option) || option.Question != questionIds[i])
            {
                throw new ApiError("Некорректный ответ", 422);
            }
            tally[option.Outcome] = tally.GetValueOrDefault(option.Outcome) + 1;
        }

        var outcomes = await sql.Rows(
            "SELECT id, title, text, badge, cover_key, color FROM quiz_outcomes WHERE quiz_id = ? ORDER BY position, id", id);
        Row? winner = null;
        var best = -1;
        foreach (var o in outcomes)
        {
            var count = tally.GetValueOrDefault(o.I("id"));
            if (count > best)
            {
                best = count;
                winner = o;
            }
        }
        if (winner is null)
        {
            throw new ApiError("Тест не найден", 404);
        }

        var score = $"{best} из {questionIds.Count}";
        var outcomeId = winner.I("id");
        await sql.Exec(
            @"INSERT INTO quiz_results (user_id, quiz_id, outcome_id, score) VALUES (?, ?, ?, ?)
              ON DUPLICATE KEY UPDATE outcome_id = ?, score = ?, created_at = CURRENT_TIMESTAMP",
            userId, id, outcomeId, score, outcomeId, score);

        await Http.JsonOut(ctx, new Card
        {
            ["outcome"] = new Card
            {
                ["id"] = outcomeId,
                ["title"] = winner.S("title"),
                ["text"] = winner.S("text"),
                ["badge"] = winner.S("badge"),
                ["key"] = winner.S("cover_key"),
                ["color"] = winner.S("color"),
            },
            ["score"] = score,
        });
    }
}
