using Ledger;

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var account = new Account("api");

app.MapGet("/balance", () => account.Balance.ToString());

app.Run();

public static class Greeter
{
    public static string Hello(string name) => $"Hello {name}";
}
