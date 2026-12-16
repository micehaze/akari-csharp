using System.Globalization;
using System.Text;
using Microsoft.AspNetCore.Http;
using MySqlConnector;

namespace Akari.Core;

/// Строка результата: имя столбца -> значение, регистр имён не важен.
public sealed class Row : Dictionary<string, object?>
{
    public Row() : base(StringComparer.OrdinalIgnoreCase) { }

    public object? Get(string key) => TryGetValue(key, out var v) ? v : null;

    /// Целое значение; NULL, bool и строки приводятся безопасно.
    public long I(string key) => Get(key) switch
    {
        null or DBNull => 0,
        bool b => b ? 1 : 0,
        string s => long.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out var n) ? n : 0,
        IConvertible c => Convert.ToInt64(c, CultureInfo.InvariantCulture),
        _ => 0,
    };

    public long? NI(string key) => Get(key) is null or DBNull ? null : I(key);

    public string S(string key) => Get(key) switch
    {
        null or DBNull => "",
        DateTime d => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        bool b => b ? "1" : "0",
        IFormattable f => f.ToString(null, CultureInfo.InvariantCulture),
        var o => o.ToString() ?? "",
    };

    public string? NS(string key) => Get(key) is null or DBNull ? null : S(key);
}

/// Выполнение SQL. Знаки «?» заменяются на именованные параметры по порядку.
public sealed class Sql
{
    private readonly MySqlConnection _conn;
    private readonly MySqlTransaction? _tx;

    public Sql(MySqlConnection conn, MySqlTransaction? tx = null)
    {
        _conn = conn;
        _tx = tx;
    }

    /// Идентификатор последней вставки (AUTO_INCREMENT).
    public long LastId { get; private set; }

    private MySqlCommand Command(string sql, object?[] args)
    {
        var sb = new StringBuilder(sql.Length + 16);
        var index = 0;
        foreach (var ch in sql)
        {
            if (ch == '?')
            {
                sb.Append("@a").Append(index);
                index++;
            }
            else
            {
                sb.Append(ch);
            }
        }
        if (index != args.Length)
        {
            throw new InvalidOperationException($"В запросе {index} параметров, передано {args.Length}");
        }
        var cmd = new MySqlCommand(sb.ToString(), _conn, _tx);
        for (var i = 0; i < args.Length; i++)
        {
            cmd.Parameters.AddWithValue("@a" + i, args[i] ?? DBNull.Value);
        }
        return cmd;
    }

    public async Task<List<Row>> Rows(string sql, params object?[] args)
    {
        using var cmd = Command(sql, args);
        await using var reader = await cmd.ExecuteReaderAsync();
        var list = new List<Row>();
        while (await reader.ReadAsync())
        {
            var row = new Row();
            for (var i = 0; i < reader.FieldCount; i++)
            {
                row[reader.GetName(i)] = reader.IsDBNull(i) ? null : reader.GetValue(i);
            }
            list.Add(row);
        }
        return list;
    }

    public async Task<Row?> First(string sql, params object?[] args)
    {
        var rows = await Rows(sql, args);
        return rows.Count > 0 ? rows[0] : null;
    }

    public async Task<object?> Scalar(string sql, params object?[] args)
    {
        using var cmd = Command(sql, args);
        var value = await cmd.ExecuteScalarAsync();
        return value is DBNull ? null : value;
    }

    /// Выполняет запись и возвращает число затронутых строк.
    public async Task<long> Exec(string sql, params object?[] args)
    {
        using var cmd = Command(sql, args);
        var affected = await cmd.ExecuteNonQueryAsync();
        LastId = cmd.LastInsertedId;
        return affected;
    }
}

/// Подключение на запрос (как db() в PHP-версии) и транзакции.
public static class Db
{
    public static async Task<MySqlConnection> Connection(HttpContext ctx)
    {
        if (ctx.Items["db"] is MySqlConnection existing)
        {
            return existing;
        }
        var conn = new MySqlConnection(Settings.ConnectionString());
        await conn.OpenAsync();
        ctx.Items["db"] = conn;
        return conn;
    }

    public static async Task<Sql> Get(HttpContext ctx) => new(await Connection(ctx));

    /// Закрывает подключение запроса, даже если обработчик упал.
    public static async Task CloseRequest(HttpContext ctx)
    {
        if (ctx.Items["db"] is MySqlConnection conn)
        {
            ctx.Items.Remove("db");
            await conn.DisposeAsync();
        }
    }

    /// Выполняет функцию в транзакции: при исключении откатывает.
    public static async Task<T> Tx<T>(HttpContext ctx, Func<Sql, Task<T>> fn)
    {
        var conn = await Connection(ctx);
        using var tx = conn.BeginTransaction();
        try
        {
            var result = await fn(new Sql(conn, tx));
            await tx.CommitAsync();
            return result;
        }
        catch
        {
            await tx.RollbackAsync();
            throw;
        }
    }

    public static Task Tx(HttpContext ctx, Func<Sql, Task> fn) =>
        Tx<bool>(ctx, async sql =>
        {
            await fn(sql);
            return true;
        });

    /// Ошибка уникального ключа MySQL (код 1062).
    public static bool IsDuplicate(MySqlException e) => e.ErrorCode == MySqlErrorCode.DuplicateKeyEntry;
}
