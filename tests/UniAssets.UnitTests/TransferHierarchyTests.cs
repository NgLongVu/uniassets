using UniAssets.Domain.Operations;

namespace UniAssets.UnitTests;

public sealed class TransferHierarchyTests
{
    // Trường → (Phòng Quản trị, Khoa A → Bộ môn A1, A2, Trung tâm A; Khoa B → Bộ môn B1)
    private static readonly Dictionary<string, string?> Tree = new()
    {
        ["TRUONG"] = null, ["QT"] = "TRUONG", ["KA"] = "TRUONG", ["KB"] = "TRUONG",
        ["A1"] = "KA", ["A2"] = "KA", ["TTA"] = "KA", ["B1"] = "KB",
    };

    [Theory]
    [InlineData("QT", "KA")]   // Phòng Quản trị giao cho khoa
    [InlineData("KA", "A1")]   // Khoa giao cho bộ môn
    [InlineData("KA", "TTA")]  // Khoa giao cho trung tâm trực thuộc
    [InlineData("A1", "A1")]   // Bộ môn xếp phòng của mình
    [InlineData("A1", "A2")]   // Điều chuyển ngang trong khoa
    [InlineData("A1", "KA")]   // Trả về khoa
    [InlineData("A1", "QT")]   // Nộp về Phòng Quản trị
    [InlineData("KA", "KB")]   // Điều chuyển giữa các khoa
    public void AllowsOneLevelDownSameLevelAndUpward(string from, string to) => Assert.True(TransferHierarchy.Allows(Tree, from, to));

    [Theory]
    [InlineData("QT", "A1", "KA")]  // Không giao thẳng từ Phòng Quản trị xuống bộ môn
    [InlineData("QT", "TTA", "KA")]
    [InlineData("A1", "B1", "KB")]  // Bộ môn khoa khác: giao cho khoa đó để khoa giao tiếp xuống
    [InlineData("KB", "A1", "KA")]
    public void RejectsSkippingLevels(string from, string to, string? next)
    {
        Assert.False(TransferHierarchy.Allows(Tree, from, to));
        Assert.Equal(next, TransferHierarchy.NextStep(Tree, from, to));
    }
}
