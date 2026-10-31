$ErrorActionPreference = 'Stop'
$excel = $null
try {
    $excel = New-Object -ComObject Excel.Application
    $excel.Visible = $false
    $excel.DisplayAlerts = $false
    $excel.EnableEvents = $false
    $excel.AutomationSecurity = 3
    foreach ($name in @('report-assets', 'report-tickets')) {
        $source = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "../../.preview/$name.xlsx")).Path
        $book = $null
        try {
            $book = $excel.Workbooks.Open($source, 0, $true)
            if ($book.FileFormat -ne 51) { throw 'Workbook is not a genuine XLSX.' }
            if ($book.RepairMode) { throw 'Excel opened the workbook in repair mode.' }
            $sheet = $book.Worksheets.Item(1)
            if (-not $sheet.Cells.Item(8, 2).Text.StartsWith('000')) { throw 'Leading zeros lost.' }
            if ($sheet.Cells.Item(7, 2).Font.Name -ne 'Arial') { throw 'Unexpected font.' }
            if (-not $sheet.AutoFilterMode) { throw 'Missing column filters.' }
            if ($sheet.PageSetup.PaperSize -ne 9) { throw 'Missing A4 setup.' }
            if ($sheet.PageSetup.Orientation -ne 2) { throw 'Missing landscape setup.' }
            if ($sheet.PageSetup.PrintTitleRows -notlike '*7*') { throw 'Missing repeated table headers.' }
            if ($sheet.PageSetup.FitToPagesWide -ne 1) { throw 'Missing fit to width.' }
            $pdf = Join-Path (Split-Path $source) "$name.pdf"
            $sheet.ExportAsFixedFormat(0, $pdf)
            Write-Output ("PASS: Microsoft Excel opened {0}; normal XLSX, no repair, leading zeros, Arial, filters, A4; {1} rows. Print PDF: {2}" -f $name, $sheet.UsedRange.Rows.Count, $pdf)
            [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($sheet)
        }
        finally {
            if ($null -ne $book) { $book.Close($false); [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($book) }
        }
    }
}
finally {
    if ($null -ne $excel) { $excel.Quit(); [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($excel) }
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
}
