using Akari;
using Akari.Core;
using Akari.Setup;

var builder = WebApplication.CreateBuilder(args);

// Порядок источников: appsettings.json -> appsettings.Local.json (секреты, не в архиве) -> AKARI_* из окружения.
builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: false);
builder.Configuration.AddEnvironmentVariables(prefix: "AKARI_");
Settings.Load(builder.Configuration);
Settings.StorageDir = Path.Combine(builder.Environment.ContentRootPath, "storage");
builder.WebHost.UseUrls(builder.Configuration["Urls"] ?? "http://127.0.0.1:8080");

var app = builder.Build();

// Команда администратора: dotnet Akari.dll make-admin EMAIL. Сервер при этом не запускается.
if (args.Length > 0 && (args[0] == "make-admin" || args[0] == "create-admin"))
{
    return await Cli.Run(args);
}

await Installer.EnsureInstalledAsync();

// API: /api и /api/... обрабатывает наш диспетчер; подключение к базе закрывается после каждого запроса.
app.Use(async (ctx, next) =>
{
    var path = ctx.Request.Path.Value ?? "";
    if (path == "/api" || path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase))
    {
        try
        {
            await Api.Dispatch(ctx);
        }
        finally
        {
            await Db.CloseRequest(ctx);
        }
        return;
    }
    await next();
});

// Фронтенд из wwwroot: "/" отдаёт index.html.
app.UseDefaultFiles();
app.UseStaticFiles();

app.Run(async ctx =>
{
    ctx.Response.StatusCode = 404;
    ctx.Response.ContentType = "text/plain; charset=utf-8";
    await ctx.Response.WriteAsync("Не найдено");
});

app.Run();
return 0;
