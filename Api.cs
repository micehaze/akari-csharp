using Akari.Core;
using Akari.Features;

namespace Akari;

/// Маршрутизация /api/... Все ответы — JSON. Ошибки: {"error": "текст"}.
public static class Api
{
    public static async Task Dispatch(HttpContext ctx)
    {
        var path = ctx.Request.Path.Value ?? "";
        var parts = (path.Length > 4 ? path[4..] : "").Split('/', StringSplitOptions.RemoveEmptyEntries);
        var key = string.Join('/', parts);
        long? id = parts.Length > 1 && IsDigits(parts[1]) ? long.Parse(parts[1]) : null;
        var action = parts.Length > 2 ? parts[2] : null;

        try
        {
            if (key == "state") await State.Get(ctx);
            else if (key == "auth/register") await Auth.Register(ctx);
            else if (key == "auth/login") await Auth.Login(ctx);
            else if (key == "auth/logout") await Auth.Logout(ctx);
            else if (key == "events") await Events.Create(ctx);
            else if (key == "profile") await Profile.Update(ctx);
            else if (key == "admin/venue-types") await Admin.CreateVenueType(ctx);
            else if (key == "admin/partners") await Admin.CreatePartner(ctx);
            else if (key == "admin/quizzes") await Admin.CreateQuiz(ctx);
            else if (key == "admin/content") await Admin.CreateContent(ctx);
            else if (parts.Length == 4 && parts[0] == "admin" && parts[1] == "content" && IsDigits(parts[2]) && parts[3] == "delete")
                await Admin.DeleteContent(ctx, long.Parse(parts[2]));
            else if (parts.Length == 4 && parts[0] == "admin" && parts[1] == "quizzes" && IsDigits(parts[2]) && parts[3] == "delete")
                await Admin.DeleteQuiz(ctx, long.Parse(parts[2]));
            else if (parts[0] == "events" && id is not null && parts.Length == 2)
                await Events.Get(ctx, id.Value);
            else if (parts[0] == "events" && id is not null && parts.Length == 3)
                await EventAction(ctx, id.Value, action!);
            else if (parts[0] == "quizzes" && id is not null && action == "result")
                await Quizzes.Result(ctx, id.Value);
            else
                throw new ApiError("Не найдено", 404);
        }
        catch (ApiError e)
        {
            await Http.JsonOut(ctx, new { error = e.Message }, e.Status);
        }
        catch (Exception e)
        {
            Console.Error.WriteLine(e);
            await Http.JsonOut(ctx, new { error = "Внутренняя ошибка сервера" }, 500);
        }
    }

    private static Task EventAction(HttpContext ctx, long id, string action) => action switch
    {
        "update" => Events.Update(ctx, id),
        "delete" => Events.Delete(ctx, id),
        "booking" => Events.Booking(ctx, id),
        "save" => Events.Save(ctx, id),
        "ticket" => Events.Ticket(ctx, id),
        "roster" => Events.Roster(ctx, id),
        "attendance" => Events.Attendance(ctx, id),
        "checkin" => Events.Checkin(ctx, id),
        "confirm" => Events.Confirm(ctx, id),
        _ => throw new ApiError("Не найдено", 404),
    };

    private static bool IsDigits(string s) => s.Length > 0 && s.All(c => c >= '0' && c <= '9');
}
