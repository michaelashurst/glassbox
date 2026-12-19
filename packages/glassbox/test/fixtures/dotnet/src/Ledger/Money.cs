namespace Ledger;

public readonly struct Money
{
    public Money(decimal amount) => Amount = amount;

    public decimal Amount { get; }

    public static Money operator +(Money a, Money b) => new(a.Amount + b.Amount);

    public override string ToString()
    {
        return Amount.ToString("0.00");
    }
}
