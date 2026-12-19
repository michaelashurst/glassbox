namespace Ledger;

/// <summary>
/// Moves money from one <see cref="Account"/> to another.
/// </summary>
/// <remarks>Not in the summary.</remarks>
public class Transfer
{
    /// <summary>
    /// The largest amount one transfer may move.
    /// </summary>
    public const decimal Limit = 1000m;

    private readonly Account _from;
    private readonly Account _to;

    /// <summary>Starts a transfer between two accounts.</summary>
    public Transfer(Account from, Account to)
    {
        _from = from ?? throw new ArgumentNullException(nameof(from));
        _to = to;
    }

    /// <summary>The account money leaves.</summary>
    public Account From => _from;

    /// <summary>How many times it has run.</summary>
    public int Runs { get; private set; }

    /// <summary>
    /// Moves <paramref name="amount"/> and returns the new balance.
    ///
    /// Throws when the amount is too large. This second paragraph is not in the summary.
    /// </summary>
    public Money Run(Money amount, bool dryRun = false)
    {
        if (amount.Amount > Limit) throw new InvalidOperationException("over the limit");
        if (!dryRun)
        {
            _from.Add(amount);
            _to.Add(amount);
            Runs++;
        }
        return _to.Balance;
    }

    internal void Reset() => Runs = 0;

    protected void Hidden()
    {
    }
}

/// <summary>What a transfer does when it is done.</summary>
public interface ITransferListener
{
    /// <summary>Called after each run.</summary>
    void Done(Transfer transfer);
}

/// <summary>How a transfer ended.</summary>
public enum Outcome
{
    /// <summary>It moved the money.</summary>
    Moved,
    Refused = 5,
}

internal class Unlisted
{
    public void Nope()
    {
    }
}
