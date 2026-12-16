using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.Json.Nodes;

namespace Akari.Core;

/// Функции, повторяющие поведение PHP-версии: длина в символах, байтах, empty(), intval().
public static class Php
{
    /// mb_strlen: число символов Юникода.
    public static int Len(string s) => s.EnumerateRunes().Count();

    /// mb_substr($s, 0, $n).
    public static string Sub(string s, int n) =>
        string.Concat(s.EnumerateRunes().Take(n).Select(r => r.ToString()));

    /// strlen: число байтов в UTF-8.
    public static int Bytes(string s) => Encoding.UTF8.GetByteCount(s);

    /// base_convert($n, 10, 36).
    public static string Base36(long value)
    {
        const string digits = "0123456789abcdefghijklmnopqrstuvwxyz";
        if (value == 0)
        {
            return "0";
        }
        var sb = new StringBuilder();
        while (value > 0)
        {
            sb.Insert(0, digits[(int)(value % 36)]);
            value /= 36;
        }
        return sb.ToString();
    }

    /// empty() из PHP: null, false, 0, "", "0", пустой массив — это пусто.
    public static bool Truthy(JsonNode? node)
    {
        switch (node)
        {
            case null:
                return false;
            case JsonArray a:
                return a.Count > 0;
            case JsonObject o:
                return o.Count > 0;
            case JsonValue v when v.TryGetValue<bool>(out var b):
                return b;
            case JsonValue v when v.TryGetValue<long>(out var l):
                return l != 0;
            case JsonValue v when v.TryGetValue<double>(out var d):
                return d != 0;
            case JsonValue v when v.TryGetValue<string>(out var s):
                return s != "" && s != "0";
            default:
                return true;
        }
    }

    /// (int) из PHP: нечисловое значение даёт 0.
    public static long ToLong(JsonNode? node)
    {
        if (node is not JsonValue v)
        {
            return 0;
        }
        if (v.TryGetValue<long>(out var l))
        {
            return l;
        }
        if (v.TryGetValue<double>(out var d))
        {
            return (long)Math.Truncate(d);
        }
        if (v.TryGetValue<bool>(out var b))
        {
            return b ? 1 : 0;
        }
        if (v.TryGetValue<string>(out var s))
        {
            // Как (int) в PHP: берётся ведущее число, «12abc» даёт 12, «abc» даёт 0.
            var match = System.Text.RegularExpressions.Regex.Match(s, @"^\s*[+-]?[0-9]+");
            if (match.Success && long.TryParse(match.Value.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsed))
            {
                return parsed;
            }
        }
        return 0;
    }
}
