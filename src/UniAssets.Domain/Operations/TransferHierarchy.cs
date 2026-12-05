namespace UniAssets.Domain.Operations;

/// <summary>
/// Bàn giao đi theo cơ cấu từ trên xuống: mỗi lần chỉ giao xuống một cấp (đơn vị trực thuộc trực tiếp).
/// Được xếp lại phòng trong cùng đơn vị, điều chuyển ngang hoặc trả lên cấp trên
/// (đơn vị nhận có đơn vị cha là cấp trên của bên giao), nhưng không giao vượt cấp xuống đơn vị nhỏ hơn.
/// </summary>
public static class TransferHierarchy
{
    public static bool Allows(IReadOnlyDictionary<string, string?> parents, string from, string to)
    {
        if (from == to) return true;
        var parent = parents.GetValueOrDefault(to);
        if (parent == from) return true;
        var ancestors = Ancestors(parents, from);
        return ancestors.Contains(to) || parent is not null && ancestors.Contains(parent);
    }

    /// <summary>Cấp trên gần nhất của đơn vị nhận mà bên giao được giao tới (phải giao qua đó trước), nếu có.</summary>
    public static string? NextStep(IReadOnlyDictionary<string, string?> parents, string from, string to)
    {
        var seen = new HashSet<string>(StringComparer.Ordinal) { to };
        for (var unit = parents.GetValueOrDefault(to); unit is not null && seen.Add(unit); unit = parents.GetValueOrDefault(unit))
            if (Allows(parents, from, unit)) return unit;
        return null;
    }

    private static HashSet<string> Ancestors(IReadOnlyDictionary<string, string?> parents, string unit)
    {
        var result = new HashSet<string>(StringComparer.Ordinal);
        for (var parent = parents.GetValueOrDefault(unit); parent is not null && result.Add(parent); parent = parents.GetValueOrDefault(parent)) { }
        return result;
    }
}
