namespace Ledger;

public interface IRule
{
    string Check(Money amount);
}

public interface IAudit
{
    void Record(string note);
}

public class LimitRule : IRule
{
    public string Check(Money amount) => amount.ToString();
}

public class ZeroRule : IRule
{
    public string Check(Money amount) => "zero";
}

public class AuditLog : IAudit
{
    public void Record(string note)
    {
    }
}

public class Validator
{
    private readonly IRule _rule;
    private readonly IAudit _audit;

    public Validator(IRule rule, IAudit audit)
    {
        _rule = rule;
        _audit = audit;
    }

    public string Run(Money amount)
    {
        _audit.Record("run");
        return _rule.Check(amount);
    }

    public IEnumerable<string> All(IEnumerable<Money> amounts) => amounts.Select(Show);

    static string Show(Money amount) => new Account().Count + amount.ToString();
}
