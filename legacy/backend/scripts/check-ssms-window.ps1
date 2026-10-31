param([Parameter(Mandatory = $true)][string]$Server)
$ErrorActionPreference = 'Stop'
try {
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    $connected = $false
    foreach ($ssmsProcess in @(Get-Process -Name ssms -ErrorAction SilentlyContinue)) {
        $processCondition = [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::ProcessIdProperty, $ssmsProcess.Id)
        $windows = [System.Windows.Automation.AutomationElement]::RootElement.FindAll(
            [System.Windows.Automation.TreeScope]::Children, $processCondition)
        foreach ($ssmsWindow in $windows) {
            $explorerCondition = [System.Windows.Automation.AndCondition]::new(
                [System.Windows.Automation.PropertyCondition]::new(
                    [System.Windows.Automation.AutomationElement]::NameProperty, 'Object Explorer'),
                [System.Windows.Automation.PropertyCondition]::new(
                    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
                    [System.Windows.Automation.ControlType]::Pane))
            $explorers = $ssmsWindow.FindAll([System.Windows.Automation.TreeScope]::Descendants, $explorerCondition)
            foreach ($explorer in $explorers) {
                $items = $explorer.FindAll([System.Windows.Automation.TreeScope]::Descendants,
                    [System.Windows.Automation.Condition]::TrueCondition)
                foreach ($item in $items) {
                    $itemName = $item.Current.Name
                    if ($itemName -eq $Server -or $itemName.StartsWith($Server + ' (', [StringComparison]::OrdinalIgnoreCase)) {
                        $connected = $true
                        break
                    }
                }
                if ($connected) { break }
            }
            if ($connected) { break }
        }
        if ($connected) { break }
    }
    @{ connected = $connected } | ConvertTo-Json -Compress
} catch {
    # Inaccessible UI must not unlock business data.
    @{ connected = $false; diagnostic = $_.Exception.Message } | ConvertTo-Json -Compress
}
