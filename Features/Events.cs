using System.Security.Cryptography;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Akari.Core;
using Card = System.Collections.Generic.Dictionary<string, object?>;

namespace Akari.Features;

/// Проверенные поля мероприятия, готовые к записи в базу.
public sealed record EventInput(
    string Title, string Region, string Date, string From, string To, string VenueType,
    string Place, string? MapUrl, string? Platform, string? Link, long? PartnerId,
    long Price, long Seats, string Tag, string Description);

/// Мероприятия: список, создание, правка, запись, билеты, участники, чек-ин, отзывы.
public static class Events
{
    public static readonly string[] Platforms = { "Беседа в Telegram", "Беседа в соцсетях", "Яндекс Телемост", "Discord", "Zoom" };
    public static readonly string[] MockNames = { "Аня", "Миша", "Лена", "Игорь", "Соня", "Даша" };

    private static readonly Regex DateRx = new(@"^[0-9]{4}-[0-9]{2}-[0-9]{2}$");
    private static readonly Regex TimeRx = new(@"^[0-9]{2}:[0-9]{2}$");

    private const string RowsSql = @"SELECT e.id, e.title, e.region, e.color,
           DATE_FORMAT(e.event_date, '%Y-%m-%d') AS date,
           TIME_FORMAT(e.start_time, '%H:%i') AS from_time,
           TIME_FORMAT(e.end_time, '%H:%i') AS to_time,
           e.venue_type, vt.is_online, e.place, e.map_url, e.online_platform, e.partner_id,
           e.price, e.seats, e.tags, e.description, e.organizer_id, e.organizer_label,
           e.demo_taken, e.access_code, e.confirmed,
           (SELECT COUNT(*) FROM bookings b WHERE b.event_id = e.id) AS booked,
           EXISTS(SELECT 1 FROM bookings b WHERE b.event_id = e.id AND b.user_id = ?) AS is_registered,
           EXISTS(SELECT 1 FROM saved_events s WHERE s.event_id = e.id AND s.user_id = ?) AS is_saved,
           (SELECT b.attended FROM bookings b WHERE b.event_id = e.id AND b.user_id = ?) AS my_attended,
           (SELECT u.display_name FROM users u WHERE u.id = e.organizer_id) AS organizer_name
      FROM events e
      JOIN venue_types vt ON vt.code = e.venue_type";

    /// Выборка мероприятий. where добавляется к запросу; viewer нужен для отметок «записан» и «сохранено».
    private static Task<List<Row>> Rows(Sql sql, string where, long viewer, params object?[] args)
    {
        var text = RowsSql + (where.Length > 0 ? " WHERE " + where : "") + " ORDER BY e.event_date, e.start_time, e.id";
        var all = new object?[] { viewer, viewer, viewer }.Concat(args).ToArray();
        return sql.Rows(text, all);
    }

    public static async Task<List<Card>> LoadEvents(Sql sql, long viewer)
    {
        var now = Rules.NowMs();
        var rows = await Rows(sql, "", viewer);
        return rows.Select(r => Rules.BuildCard(r, viewer, now)).ToList();
    }

    public static async Task<Card?> LoadEvent(Sql sql, long id, long viewer)
    {
        var rows = await Rows(sql, "e.id = ?", viewer, id);
        return rows.Count > 0 ? Rules.BuildCard(rows[0], viewer, Rules.NowMs()) : null;
    }

    public static async Task<Card> RequireEvent(Sql sql, long id, long viewer) =>
        await LoadEvent(sql, id, viewer) ?? throw new ApiError("Мероприятие не найдено", 404);

    /// Сколько мероприятий человек посетил (не считая собственных) и сколько своих подтвердил.
    public static async Task<(long Visited, long OrgConfirmed)> VisitStats(Sql sql, long userId)
    {
        var visited = await sql.Scalar(
            @"SELECT COUNT(*) FROM bookings b JOIN events e ON e.id = b.event_id
               WHERE b.user_id = ? AND b.attended = 1 AND (e.organizer_id IS NULL OR e.organizer_id <> b.user_id)",
            userId);
        var confirmed = await sql.Scalar("SELECT COUNT(*) FROM events WHERE organizer_id = ? AND confirmed = 1", userId);
        return (Convert.ToInt64(visited), Convert.ToInt64(confirmed));
    }

    /// Проверка и очистка полей мероприятия.
    private static async Task<EventInput> ParseInput(Sql sql, JsonObject b)
    {
        var title = J.S(b, "title").Trim();
        if (Compat.Len(title) < 10 || Compat.Len(title) > 200)
        {
            throw new ApiError("Опишите мероприятие: не менее 10 символов");
        }

        var region = J.S(b, "region");
        if (await sql.First("SELECT 1 FROM regions WHERE code = ?", region) is null)
        {
            throw new ApiError("Выберите страну культуры");
        }

        var date = J.S(b, "date");
        var from = J.S(b, "from");
        var to = J.S(b, "to");
        if (!DateRx.IsMatch(date))
        {
            throw new ApiError("Выберите дату");
        }
        if (!TimeRx.IsMatch(from) || !TimeRx.IsMatch(to) || string.CompareOrdinal(to, from) <= 0)
        {
            throw new ApiError("Время «до» должно быть позже «от»");
        }
        long start;
        try
        {
            start = Rules.StartsAt(date, from);
        }
        catch (FormatException)
        {
            throw new ApiError("Выберите дату");
        }
        if (start <= Rules.NowMs())
        {
            throw new ApiError("Дата и время должны быть в будущем");
        }

        var type = J.S(b, "venueType");
        var venue = await sql.First("SELECT is_online FROM venue_types WHERE code = ?", type);
        if (venue is null)
        {
            throw new ApiError("Выберите тип локации");
        }
        var online = venue.I("is_online") == 1;

        var place = "Онлайн";
        string? platform = null;
        string? link = null;
        string? mapUrl = null;
        if (online)
        {
            platform = J.S(b, "onlinePlatform");
            if (!Platforms.Contains(platform))
            {
                throw new ApiError("Выберите платформу для беседы");
            }
            link = J.S(b, "onlineLink").Trim();
            if (!Rules.HttpsPattern.IsMatch(link) || Compat.Bytes(link) > 500)
            {
                throw new ApiError("Ссылка на беседу: укажите адрес, начинающийся с https://");
            }
        }
        else
        {
            place = J.S(b, "place").Trim();
            if (Compat.Len(place) < 3 || Compat.Len(place) > 300)
            {
                throw new ApiError("Укажите адрес площадки в Москве");
            }
            mapUrl = J.S(b, "mapUrl").Trim();
            if (mapUrl == "")
            {
                mapUrl = null;
            }
            else if (!Rules.HttpsPattern.IsMatch(mapUrl) || Compat.Bytes(mapUrl) > 500)
            {
                throw new ApiError("Ссылка на карту: укажите адрес, начинающийся с https://");
            }
        }

        long? partnerId = null;
        if (!online && Compat.Truthy(b["partnerId"]))
        {
            var pid = Compat.ToLong(b["partnerId"]);
            var partner = await sql.First("SELECT id FROM partners WHERE id = ? AND venue_type = ?", pid, type);
            if (partner is null)
            {
                throw new ApiError("Площадка не относится к выбранному типу локации");
            }
            partnerId = pid;
        }

        var price = J.I(b, "price");
        if (price < 0 || price > 5000)
        {
            throw new ApiError("Бюджет: от 0 до 5000 ₽");
        }
        var seats = J.I(b, "seats");
        if (seats < 3 || seats > 6)
        {
            throw new ApiError("Участников: от 3 до 6");
        }
        var tag = J.S(b, "tag").Trim();
        if (Compat.Len(tag) > 30 || tag.Contains(','))
        {
            throw new ApiError("Тег: до 30 символов, без запятых");
        }
        var description = J.S(b, "description").Trim();
        if (Compat.Len(description) > 1000)
        {
            throw new ApiError("Описание: не больше 1000 символов");
        }

        return new EventInput(title, region, date, from, to, type, place, mapUrl, platform, link,
            partnerId, price, seats, tag, description);
    }

    public static async Task Get(HttpContext ctx, long id)
    {
        Http.RequireMethod(ctx, "GET");
        var sql = await Db.Get(ctx);
        var viewer = await Session.ViewerId(ctx);
        var card = await RequireEvent(sql, id, viewer);
        await Http.JsonOut(ctx, new Dictionary<string, object?> { ["event"] = card });
    }

    public static async Task Create(HttpContext ctx)
    {
        Http.RequireMethod(ctx, "POST");
        var user = await Session.RequireUser(ctx);
        var userId = (long)user["id"]!;
        var sql = await Db.Get(ctx);

        var min = Settings.OrganizerMinAttended;
        if (min > 0)
        {
            var stats = await VisitStats(sql, userId);
            if (stats.Visited < min)
            {
                throw new ApiError($"Создавать мероприятия можно после посещения {min} мероприятий", 403);
            }
        }

        var input = await ParseInput(sql, await Http.Body(ctx));
        var accessCode = RandomNumberGenerator.GetInt32(1000, 10000).ToString();

        var id = await Db.Tx<long>(ctx, async tx =>
        {
            await tx.Exec(
                @"INSERT INTO events (title, region, color, event_date, start_time, end_time, venue_type, place,
                    map_url, online_platform, online_link, partner_id, price, seats, tags, description,
                    organizer_id, organizer_label, access_code)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                input.Title, input.Region, "amber", input.Date, input.From, input.To, input.VenueType, input.Place,
                input.MapUrl, input.Platform, input.Link, input.PartnerId, input.Price, input.Seats, input.Tag,
                input.Description, userId, "", accessCode);
            var newId = tx.LastId;
            // Организатор занимает первое место, как в артефакте.
            await tx.Exec("INSERT INTO bookings (event_id, user_id) VALUES (?, ?)", newId, userId);
            return newId;
        });
        await Http.JsonOut(ctx, new { id }, 201);
    }

    /// Мероприятие, которое может менять только организатор.
    private static async Task<Card> Owned(Sql sql, long id, long userId)
    {
        var card = await RequireEvent(sql, id, userId);
        if (!(bool)card["isOwner"]!)
        {
            throw new ApiError("Это может сделать только организатор", 403);
        }
        return card;
    }

    public static async Task Update(HttpContext ctx, long id)
    {
        Http.RequireMethod(ctx, "POST");
        var user = await Session.RequireUser(ctx);
        var userId = (long)user["id"]!;
        var sql = await Db.Get(ctx);
        var card = await Owned(sql, id, userId);
        if ((bool)card["confirmed"]!)
        {
            throw new ApiError("Подтверждённое мероприятие нельзя редактировать", 409);
        }
        var input = await ParseInput(sql, await Http.Body(ctx));
        if (input.Seats < (long)card["count"]!)
        {
            throw new ApiError("Мест не может быть меньше, чем уже записанных участников", 422);
        }
        await sql.Exec(
            @"UPDATE events SET title = ?, region = ?, event_date = ?, start_time = ?, end_time = ?, venue_type = ?,
                place = ?, map_url = ?, online_platform = ?, online_link = ?, partner_id = ?, price = ?, seats = ?,
                tags = ?, description = ?
              WHERE id = ?",
            input.Title, input.Region, input.Date, input.From, input.To, input.VenueType, input.Place,
            input.MapUrl, input.Platform, input.Link, input.PartnerId, input.Price, input.Seats, input.Tag,
            input.Description, id);
        await Http.JsonOut(ctx, new { ok = true });
    }

    public static async Task Delete(HttpContext ctx, long id)
    {
        Http.RequireMethod(ctx, "POST");
        var user = await Session.RequireUser(ctx);
        var sql = await Db.Get(ctx);
        var card = await Owned(sql, id, (long)user["id"]!);
        if ((bool)card["confirmed"]!)
        {
            throw new ApiError("Подтверждённое мероприятие нельзя удалить", 409);
        }
        await sql.Exec("DELETE FROM events WHERE id = ?", id);
        await Http.JsonOut(ctx, new { ok = true });
    }

    /// Запись и отмена. Правила проверяются под блокировкой строки мероприятия.
    public static async Task Booking(HttpContext ctx, long id)
    {
        Http.RequireMethod(ctx, "POST");
        var user = await Session.RequireUser(ctx);
        var userId = (long)user["id"]!;
        var b = await Http.Body(ctx);
        var action = J.S(b, "action");
        if (action != "join" && action != "cancel")
        {
            throw new ApiError("Некорректное действие");
        }

        await Db.Tx(ctx, async tx =>
        {
            // Блокировка строки мероприятия: параллельные записи выстраиваются в очередь.
            var locked = await tx.First("SELECT id FROM events WHERE id = ? FOR UPDATE", id);
            if (locked is null)
            {
                throw new ApiError("Мероприятие не найдено", 404);
            }
            var card = await RequireEvent(tx, id, userId);

            if (action == "cancel")
            {
                if (!(bool)card["isRegistered"]!)
                {
                    throw new ApiError("Вы не записаны на это мероприятие");
                }
                if ((bool)card["isOwner"]!)
                {
                    throw new ApiError("Организатор не может отписаться от своего мероприятия");
                }
                if (!(bool)card["canCancel"]!)
                {
                    throw new ApiError("Отписаться от мероприятия нельзя менее чем за 24 часа до начала");
                }
                await tx.Exec("DELETE FROM bookings WHERE event_id = ? AND user_id = ?", id, userId);
                return;
            }

            if ((bool)card["isOwner"]!)
            {
                throw new ApiError("Вы организатор этого мероприятия");
            }
            if ((bool)card["isRegistered"]!)
            {
                throw new ApiError("Вы уже записаны");
            }
            if ((bool)card["regClosed"]!)
            {
                throw new ApiError("Запись закрыта: до начала меньше 24 часов");
            }
            if ((long)card["count"]! >= (long)card["seats"]!)
            {
                throw new ApiError("Мест нет");
            }
            await tx.Exec("INSERT INTO bookings (event_id, user_id) VALUES (?, ?)", id, userId);
        });
        await Http.JsonOut(ctx, new { ok = true });
    }

    public static async Task Save(HttpContext ctx, long id)
    {
        Http.RequireMethod(ctx, "POST");
        var user = await Session.RequireUser(ctx);
        var userId = (long)user["id"]!;
        var sql = await Db.Get(ctx);
        await RequireEvent(sql, id, userId);
        var saved = J.Flag(await Http.Body(ctx), "saved");
        if (saved)
        {
            await sql.Exec("INSERT IGNORE INTO saved_events (event_id, user_id) VALUES (?, ?)", id, userId);
        }
        else
        {
            await sql.Exec("DELETE FROM saved_events WHERE event_id = ? AND user_id = ?", id, userId);
        }
        await Http.JsonOut(ctx, new { ok = true });
    }

    /// Билет: ссылка на беседу и адрес. Выдаётся только при выполнении правила 24 часов.
    public static async Task Ticket(HttpContext ctx, long id)
    {
        Http.RequireMethod(ctx, "GET");
        var user = await Session.RequireUser(ctx);
        var sql = await Db.Get(ctx);
        var card = await RequireEvent(sql, id, (long)user["id"]!);
        if (!(bool)card["canViewTicket"]!)
        {
            throw new ApiError(
                (bool)card["isRegistered"]! ? "Ссылка откроется за 24 часа до начала встречи" : "Сначала запишитесь на встречу",
                403);
        }

        var row = await sql.First("SELECT online_link, partner_id FROM events WHERE id = ?", id)
            ?? throw new ApiError("Мероприятие не найдено", 404);
        Card? partner = null;
        var partnerId = row.NI("partner_id");
        if (partnerId is not null)
        {
            var p = await sql.First("SELECT name, perk FROM partners WHERE id = ?", partnerId);
            if (p is not null)
            {
                partner = new Card { ["name"] = p.S("name"), ["perk"] = p.S("perk") };
            }
        }

        var ticket = new Card
        {
            ["title"] = card["title"],
            ["date"] = card["date"],
            ["from"] = card["from"],
            ["to"] = card["to"],
            ["online"] = card["online"],
            ["place"] = card["place"],
            ["platform"] = card["onlinePlatform"],
            ["link"] = (bool)card["online"]! ? row.NS("online_link") : null,
            ["mapUrl"] = card["mapUrl"],
            ["partner"] = partner,
        };
        await Http.JsonOut(ctx, new Card { ["ticket"] = ticket });
    }

    /// Список участников для организатора: реальные записи и демо-участники без аккаунтов.
    public static async Task Roster(HttpContext ctx, long id)
    {
        Http.RequireMethod(ctx, "GET");
        var user = await Session.RequireUser(ctx);
        var sql = await Db.Get(ctx);
        var card = await Owned(sql, id, (long)user["id"]!);

        var rows = await sql.Rows(
            @"SELECT b.user_id, u.display_name, b.attended FROM bookings b
               JOIN users u ON u.id = b.user_id WHERE b.event_id = ? ORDER BY b.created_at, b.id",
            id);
        var organizerId = (long?)card["organizerId"];
        var participants = new List<Card>();
        foreach (var r in rows)
        {
            var uid = r.I("user_id");
            participants.Add(new Card
            {
                ["userId"] = uid,
                ["name"] = r.S("display_name"),
                ["attended"] = r.I("attended") == 1,
                ["isOrganizer"] = uid == organizerId,
                ["demo"] = false,
            });
        }
        var demoTaken = (long)card["demoTaken"]!;
        for (var i = 0L; i < demoTaken; i++)
        {
            participants.Add(new Card
            {
                ["userId"] = null,
                ["name"] = MockNames[(int)((id + i) % MockNames.Length)],
                ["attended"] = false,
                ["isOrganizer"] = false,
                ["demo"] = true,
            });
        }

        await Http.JsonOut(ctx, new Card
        {
            ["roster"] = new Card
            {
                ["accessCode"] = card["accessCode"],
                ["confirmed"] = card["confirmed"],
                ["participants"] = participants,
            },
        });
    }

    /// Организатор отмечает присутствие участника с аккаунтом.
    public static async Task Attendance(HttpContext ctx, long id)
    {
        Http.RequireMethod(ctx, "POST");
        var user = await Session.RequireUser(ctx);
        var sql = await Db.Get(ctx);
        await Owned(sql, id, (long)user["id"]!);
        var b = await Http.Body(ctx);
        var userId = J.I(b, "userId");
        var check = await sql.First("SELECT 1 FROM bookings WHERE event_id = ? AND user_id = ?", id, userId);
        if (check is null)
        {
            throw new ApiError("Участник не найден", 404);
        }
        await sql.Exec(
            "UPDATE bookings SET attended = ? WHERE event_id = ? AND user_id = ?",
            Compat.Truthy(b["attended"]) ? 1 : 0, id, userId);
        await Http.JsonOut(ctx, new { ok = true });
    }

    /// Чек-ин участника по коду организатора (или демо-коду из настроек).
    public static async Task Checkin(HttpContext ctx, long id)
    {
        Http.RequireMethod(ctx, "POST");
        var user = await Session.RequireUser(ctx);
        var userId = (long)user["id"]!;
        var sql = await Db.Get(ctx);
        var card = await RequireEvent(sql, id, userId);
        if (!(bool)card["isRegistered"]!)
        {
            throw new ApiError("Код могут ввести только зарегистрированные участники", 403);
        }

        var row = await sql.First("SELECT access_code FROM events WHERE id = ?", id);
        var code = J.S(await Http.Body(ctx), "code").Trim();
        var valid = new[] { row?.S("access_code") ?? "", Settings.DemoCheckinCode };
        if (!valid.Contains(code))
        {
            throw new ApiError("Неверный код. Уточните его у организатора", 422);
        }

        var already = await sql.First("SELECT attended FROM bookings WHERE event_id = ? AND user_id = ?", id, userId);
        if (already is not null && already.I("attended") == 1)
        {
            await Http.JsonOut(ctx, new { ok = true, already = true });
            return;
        }
        await sql.Exec("UPDATE bookings SET attended = 1 WHERE event_id = ? AND user_id = ?", id, userId);
        await Http.JsonOut(ctx, new { ok = true, already = false });
    }

    public static async Task Confirm(HttpContext ctx, long id)
    {
        Http.RequireMethod(ctx, "POST");
        var user = await Session.RequireUser(ctx);
        var sql = await Db.Get(ctx);
        var card = await Owned(sql, id, (long)user["id"]!);
        if ((bool)card["confirmed"]!)
        {
            throw new ApiError("Мероприятие уже подтверждено", 409);
        }
        await sql.Exec("UPDATE events SET confirmed = 1 WHERE id = ?", id);
        await Http.JsonOut(ctx, new { ok = true });
    }

    /// Отзывы: читать может любой, оставить — участник, который посетил встречу.
    public static async Task Reviews(HttpContext ctx, long id)
    {
        var viewer = await Session.ViewerId(ctx);
        var sql = await Db.Get(ctx);
        await RequireEvent(sql, id, viewer);

        if (string.Equals(ctx.Request.Method, "GET", StringComparison.OrdinalIgnoreCase))
        {
            var rows = await sql.Rows(
                @"SELECT r.user_id, u.display_name, r.rating, r.body, DATE_FORMAT(r.created_at, '%Y-%m-%d') AS date
                    FROM event_reviews r JOIN users u ON u.id = r.user_id
                   WHERE r.event_id = ? ORDER BY r.created_at DESC, r.id DESC",
                id);
            var reviews = rows.Select(r => new Card
            {
                ["name"] = r.S("display_name"),
                ["rating"] = r.I("rating"),
                ["body"] = r.S("body"),
                ["date"] = r.S("date"),
                ["mine"] = r.I("user_id") == viewer,
            }).ToList();
            double? average = rows.Count > 0
                ? Math.Round(rows.Average(r => (double)r.I("rating")), 1, MidpointRounding.AwayFromZero)
                : null;
            await Http.JsonOut(ctx, new Card { ["reviews"] = reviews, ["average"] = average });
            return;
        }

        Http.RequireMethod(ctx, "POST");
        var user = await Session.RequireUser(ctx);
        var userId = (long)user["id"]!;
        var card = await RequireEvent(sql, id, userId);
        var attendance = await sql.First("SELECT attended FROM bookings WHERE event_id = ? AND user_id = ?", id, userId);
        if (attendance is null || attendance.I("attended") != 1)
        {
            throw new ApiError("Оставить отзыв могут участники, которые посетили встречу", 403);
        }
        if ((long)card["startsAt"]! > Rules.NowMs())
        {
            throw new ApiError("Отзыв можно оставить после начала встречи", 403);
        }

        var b = await Http.Body(ctx);
        var rating = J.I(b, "rating");
        var text = J.S(b, "body").Trim();
        if (rating < 1 || rating > 5)
        {
            throw new ApiError("Оценка: от 1 до 5");
        }
        if (Compat.Len(text) > 500)
        {
            throw new ApiError("Отзыв: не больше 500 символов");
        }
        await sql.Exec(
            @"INSERT INTO event_reviews (event_id, user_id, rating, body) VALUES (?, ?, ?, ?)
              ON DUPLICATE KEY UPDATE rating = ?, body = ?",
            id, userId, rating, text, rating, text);
        await Http.JsonOut(ctx, new { ok = true }, 201);
    }
}
