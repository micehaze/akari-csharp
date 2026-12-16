using System.Globalization;
using System.Text.RegularExpressions;
using Akari.Core;

namespace Akari.Core;

/// Правила сервиса. Все проверки времени и мест выполняются только на сервере.
public static class Rules
{
    /// 24 часа: запись, отмена и показ ссылки.
    public const long BookingCutoffMs = 86_400_000;

    public static readonly Regex NickPattern = new(@"^[\p{L}\p{N}_]{3,20}$");
    public static readonly Regex EmailPattern = new(@"^[^\s@]+@[^\s@]+\.[^\s@]+$");
    public static readonly Regex HttpsPattern = new(@"^https://\S+$");

    private static readonly TimeZoneInfo Moscow = FindMoscow();

    private static TimeZoneInfo FindMoscow()
    {
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById("Europe/Moscow");
        }
        catch (TimeZoneNotFoundException)
        {
            return TimeZoneInfo.FindSystemTimeZoneById("Russian Standard Time");
        }
    }

    public static long NowMs() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    /// Время старта в миллисекундах по Москве.
    public static long StartsAt(string date, string time)
    {
        var hhmm = time.Length >= 5 ? time[..5] : time;
        var local = DateTime.ParseExact($"{date} {hhmm}:00", "yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);
        var utc = TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(local, DateTimeKind.Unspecified), Moscow);
        return new DateTimeOffset(DateTime.SpecifyKind(utc, DateTimeKind.Utc)).ToUnixTimeMilliseconds();
    }

    /// Карточка мероприятия для клиента. Ссылка на беседу и код чек-ина сюда не попадают:
    /// ссылка выдаётся отдельно (билет), код виден только организатору.
    public static Dictionary<string, object?> BuildCard(Row r, long viewer, long now)
    {
        var start = StartsAt(r.S("date"), r.S("from_time"));
        var organizerId = r.NI("organizer_id");
        var isOwner = organizerId is not null && organizerId == viewer;
        var isRegistered = r.I("is_registered") == 1;
        var online = r.I("is_online") == 1;
        var count = r.I("demo_taken") + r.I("booked");
        var seats = r.I("seats");
        var isFull = count >= seats;
        var regClosed = start - now <= BookingCutoffMs;
        var sinceStart = now - start;
        var untilStart = start - now;
        var myAttended = r.I("my_attended") == 1;
        var tags = r.S("tags").Split(',').Select(t => t.Trim()).Where(t => t.Length > 0).ToList();
        var organizerName = r.S("organizer_name");

        return new Dictionary<string, object?>
        {
            ["id"] = r.I("id"),
            ["title"] = r.S("title"),
            ["region"] = r.S("region"),
            ["color"] = r.S("color"),
            ["date"] = r.S("date"),
            ["from"] = r.S("from_time"),
            ["to"] = r.S("to_time"),
            ["venueType"] = r.S("venue_type"),
            ["online"] = online,
            ["place"] = r.S("place"),
            ["mapUrl"] = r.NS("map_url"),
            ["onlinePlatform"] = r.NS("online_platform"),
            ["partnerId"] = r.NI("partner_id"),
            ["price"] = r.I("price"),
            ["seats"] = seats,
            ["tags"] = tags,
            ["description"] = r.S("description"),
            ["organizerId"] = organizerId,
            ["organizer"] = isOwner ? "Вы" : (organizerName != "" ? organizerName : r.S("organizer_label")),
            ["isOwner"] = isOwner,
            ["isRegistered"] = isRegistered,
            ["isSaved"] = r.I("is_saved") == 1,
            ["attended"] = myAttended,
            ["count"] = count,
            ["free"] = Math.Max(0, seats - count),
            ["demoTaken"] = r.I("demo_taken"),
            ["isFull"] = isFull,
            ["regClosed"] = regClosed,
            ["bookingOpen"] = !isFull && !regClosed,
            ["canCancel"] = isRegistered && !isOwner && untilStart > BookingCutoffMs,
            ["canViewTicket"] = isRegistered && (isOwner || (untilStart <= BookingCutoffMs && untilStart > 0)),
            ["canReview"] = myAttended && sinceStart >= 0,
            ["confirmed"] = r.I("confirmed") == 1,
            ["accessCode"] = isOwner ? r.S("access_code") : null,
            ["startsAt"] = start,
        };
    }
}
