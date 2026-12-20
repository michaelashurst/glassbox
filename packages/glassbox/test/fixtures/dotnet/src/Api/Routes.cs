namespace Api;

public static class Routes
{
    public static void Map(WebApplication app)
    {
        app.MapPost("/transfers", Handlers.Create);
        app.MapGet("/ping", () => "pong");

        var v1 = app.MapGroup("/v1");
        v1.MapPatch("/accounts/{id}", (int id) => id);
        v1.MapDelete("/accounts/{id}", Handlers.Remove);

        var path = "/dynamic";
        app.MapPut(path, () => "not listed: the route is not a constant");
        MapV2(app.MapGroup("/v2"));

        // A group whose prefix is not a constant: its routes are left out, not listed without the prefix.
        app.MapGroup(path).MapGet("/groupless", () => "not listed: unknown prefix");
        // A helper whose only call site hands it a group with an unknown prefix: also left out.
        MapV3(app.MapGroup(path));
    }

    static void MapV3(RouteGroupBuilder v3)
    {
        v3.MapGet("/helperless", () => "not listed: unknown prefix at the call site");
    }

    // A group handed to a helper: its prefix still counts.
    static void MapV2(RouteGroupBuilder v2)
    {
        v2.MapGet("/status", () => "ok");
    }
}

public static class Handlers
{
    public static string Create() => "created";

    public static void Remove(int id)
    {
    }
}
