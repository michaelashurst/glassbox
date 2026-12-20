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
