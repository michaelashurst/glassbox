namespace Ledger;

public class Account
{
    private readonly List<Money> _entries = new();

    public Account(string owner)
    {
        Owner = owner;
    }

    public Account() : this("nobody")
    {
    }

    public string Owner { get; }

    public Money Balance
    {
        get
        {
            var total = new Money(0);
            foreach (var e in _entries) total += e;
            return total;
        }
    }

    public int Count => _entries.Count;

    public string Label { get; set; } = "";

    public void Add(Money amount)
    {
        _entries.Add(amount);
    }

    public void Add(decimal amount) => Add(new Money(amount));

    public void Add(Money amount, string note)
    {
        Add(amount);
        Label = note;
    }
}
