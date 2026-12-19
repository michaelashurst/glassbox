using Ledger;
using Xunit;

public class AccountTests
{
    [Fact]
    public void AddsUp()
    {
        var account = new Account("t");
        account.Add(new Money(2));
        Assert.Equal(2m, account.Balance.Amount);
    }
}
