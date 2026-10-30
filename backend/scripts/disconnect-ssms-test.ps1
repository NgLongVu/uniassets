param([Parameter(Mandatory = $true)][string]$Server)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$disconnected = 0
foreach ($ssmsProcess in @(Get-Process -Name ssms -ErrorAction SilentlyContinue)) {
    $processCondition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::ProcessIdProperty, $ssmsProcess.Id)
    $windows = [System.Windows.Automation.AutomationElement]::RootElement.FindAll(
        [System.Windows.Automation.TreeScope]::Children, $processCondition)
    foreach ($ssmsWindow in $windows) {
        $treeCondition = [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
            [System.Windows.Automation.ControlType]::TreeItem)
        $items = $ssmsWindow.FindAll([System.Windows.Automation.TreeScope]::Descendants, $treeCondition)
        foreach ($item in $items) {
            $itemName = $item.Current.Name
            if ($itemName -eq $Server -or $itemName.StartsWith($Server + ' (', [StringComparison]::OrdinalIgnoreCase)) {
                $item.SetFocus()
                $disconnectCondition = [System.Windows.Automation.AndCondition]::new(
                    [System.Windows.Automation.PropertyCondition]::new(
                        [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
                        [System.Windows.Automation.ControlType]::Button),
                    [System.Windows.Automation.PropertyCondition]::new(
                        [System.Windows.Automation.AutomationElement]::NameProperty, 'Disconnect'))
                $buttons = $ssmsWindow.FindAll([System.Windows.Automation.TreeScope]::Descendants, $disconnectCondition)
                foreach ($button in $buttons) {
                    if ($button.Current.IsEnabled) {
                        $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
                        $disconnected++
                        break
                    }
                }
            }
        }
    }
}
@{ disconnected = $disconnected } | ConvertTo-Json -Compress
