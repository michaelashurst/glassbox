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

    // A theory: one case per row. The int 2 and the long 2 are different rows that the runner names
    // alike, `AddsNumbers(amount: 2)`, so the second gets a case number.
    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(2L)]
    public void AddsNumbers(object amount)
    {
        var account = new Account();
        account.Add(Convert.ToDecimal(amount));
        Assert.Equal(Convert.ToDecimal(amount), account.Balance.Amount);
    }
}
