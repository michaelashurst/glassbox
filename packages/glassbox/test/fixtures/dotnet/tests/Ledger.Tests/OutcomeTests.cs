using Ledger;
using Xunit;

// Each class here has one test, so its coverage is that test's own.

/// <summary>Passes, and runs one method of the library.</summary>
public class StampTests
{
    [Fact]
    public void StampsNow()
    {
        Assert.NotEmpty(Stamp.Now());
    }
}

/// <summary>Fails.</summary>
public class FailingTests
{
    [Fact]
    public void CountsTwoEntries()
    {
        var account = new Account();
        account.Add(1m);
        Assert.Equal(2, account.Count);
    }
}

/// <summary>Skipped: it runs nothing.</summary>
public class SkippedTests
{
    [Fact(Skip = "not yet")]
    public void PrintsMoney()
    {
        Assert.Equal("1", new Money(1).ToString());
    }
}
