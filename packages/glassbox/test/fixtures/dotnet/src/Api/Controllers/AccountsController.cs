using Ledger;
using Microsoft.AspNetCore.Mvc;

namespace Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AccountsController : ControllerBase
{
    private readonly Account _account = new("controller");

    [HttpGet]
    public string Balance() => _account.Balance.ToString();

    [HttpGet("{id}")]
    public string Find(int id) => _account.Owner + id;

    [HttpPost]
    public void Add(decimal amount) => _account.Add(amount);

    [HttpDelete("{id}")]
    public void Remove(int id)
    {
    }

    [HttpGet("~/health")]
    public string Health() => "ok";

    [HttpPut("[action]")]
    public void Rename(string label) => _account.Label = label;

    public void NotAnAction()
    {
    }
}
