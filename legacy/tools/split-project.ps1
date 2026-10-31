[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = 'Low')]
param()

$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$rootPrefix = $projectRoot.TrimEnd('\') + '\'
$backendItems = @('server.cjs', 'seed.cjs', 'init-admin.cjs', 'seed-sqlserver.cjs', 'src', 'scripts', 'tests', 'data')
$frontendItems = @('index.html', 'styles.css', 'app.js', 'domain.js')

function Assert-WorkspacePath([string]$Candidate) {
    $resolved = [IO.Path]::GetFullPath($Candidate)
    if (-not $resolved.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Path outside the project: $resolved"
    }
    return $resolved
}

# Verify every source and destination before moving any directory.
foreach ($folder in @('backend', 'frontend')) {
    $destination = Assert-WorkspacePath (Join-Path $projectRoot $folder)
    if (Test-Path -LiteralPath $destination) {
        throw "Folder already exists: $destination. Stop to avoid merging or overwriting files."
    }
}
foreach ($item in ($backendItems + $frontendItems)) {
    $source = Assert-WorkspacePath (Join-Path $projectRoot $item)
    if (-not (Test-Path -LiteralPath $source)) { throw "Missing source: $source" }
}

$packagePath = Assert-WorkspacePath (Join-Path $projectRoot 'package.json')
$package = Get-Content -LiteralPath $packagePath -Raw -Encoding UTF8 | ConvertFrom-Json
$serverText = [IO.File]::ReadAllText((Join-Path $projectRoot 'server.cjs'))
$oldServerRoot = 'const root = __dirname;'
if (-not $serverText.Contains($oldServerRoot)) {
    throw 'Unexpected server.cjs layout. No files have been moved; update the script for this version.'
}
$serverText = $serverText.Replace($oldServerRoot, "const root = path.join(__dirname, '..', 'frontend');")

$dbText = [IO.File]::ReadAllText((Join-Path $projectRoot 'src\db.cjs'))
$oldEnvLoader = "require('dotenv').config({quiet:true});"
if (-not $dbText.Contains($oldEnvLoader)) {
    throw 'Unexpected dotenv loader. No files have been moved; update the script for this version.'
}
$dbText = $dbText.Replace($oldEnvLoader, "require('dotenv').config({path:require('node:path').join(__dirname,'..','..','.env'),quiet:true});")

$replacements = [ordered]@{
    'node server.cjs' = 'node backend/server.cjs'
    'node seed.cjs' = 'node backend/seed.cjs'
    'node init-admin.cjs' = 'node backend/init-admin.cjs'
    'node seed-sqlserver.cjs' = 'node backend/seed-sqlserver.cjs'
    'node scripts/' = 'node backend/scripts/'
    'node tests/' = 'node backend/tests/'
    'node --test tests/' = 'node --test backend/tests/'
    'node --check app.js' = 'node --check frontend/app.js'
    'node --check domain.js' = 'node --check frontend/domain.js'
    'node --check server.cjs' = 'node --check backend/server.cjs'
    'node --check src/' = 'node --check backend/src/'
}
foreach ($property in $package.scripts.PSObject.Properties) {
    $command = [string]$property.Value
    foreach ($old in $replacements.Keys) { $command = $command.Replace($old, $replacements[$old]) }
    $property.Value = $command
}

# Only this exact default SQLite path needs updating. Preserve other environment settings.
$envUpdates = @{}
foreach ($envName in @('.env', '.env.example')) {
    $envPath = Assert-WorkspacePath (Join-Path $projectRoot $envName)
    if (Test-Path -LiteralPath $envPath) {
        $envUpdates[$envPath] = [regex]::Replace(
            [IO.File]::ReadAllText($envPath),
            '(?m)^(\s*#?\s*DB_PATH\s*=\s*)data/uniassets\.db\s*$',
            '${1}backend/data/uniassets.db'
        )
    }
}

Write-Host 'Planned backend files:' ($backendItems -join ', ')
Write-Host 'Planned frontend files:' ($frontendItems -join ', ')
Write-Host 'Keep package.json, node_modules, .env, database and docs at the project root.'
Write-Host 'Stop the running UniAssets server with Ctrl+C before applying this script.'
if (-not $PSCmdlet.ShouldProcess($projectRoot, 'Move backend/frontend files and update runtime paths')) { return }

$utf8 = [Text.UTF8Encoding]::new($false)
foreach ($folder in @('backend', 'frontend')) {
    New-Item -ItemType Directory -Path (Join-Path $projectRoot $folder) | Out-Null
}
foreach ($item in $backendItems) {
    $source = Assert-WorkspacePath (Join-Path $projectRoot $item)
    $target = Assert-WorkspacePath (Join-Path (Join-Path $projectRoot 'backend') $item)
    Move-Item -LiteralPath $source -Destination $target
}
foreach ($item in $frontendItems) {
    $source = Assert-WorkspacePath (Join-Path $projectRoot $item)
    $target = Assert-WorkspacePath (Join-Path (Join-Path $projectRoot 'frontend') $item)
    Move-Item -LiteralPath $source -Destination $target
}
[IO.File]::WriteAllText((Join-Path $projectRoot 'backend\server.cjs'), $serverText, $utf8)
[IO.File]::WriteAllText((Join-Path $projectRoot 'backend\src\db.cjs'), $dbText, $utf8)
[IO.File]::WriteAllText($packagePath, ($package | ConvertTo-Json -Depth 20) + [Environment]::NewLine, $utf8)
foreach ($envPath in $envUpdates.Keys) { [IO.File]::WriteAllText($envPath, $envUpdates[$envPath], $utf8) }

$ignorePath = Join-Path $projectRoot '.gitignore'
if (Test-Path -LiteralPath $ignorePath) {
    $ignore = [IO.File]::ReadAllText($ignorePath)
    if (-not $ignore.Contains('backend/data/*.db*')) {
        [IO.File]::AppendAllText($ignorePath, [Environment]::NewLine + 'backend/data/*.db*' + [Environment]::NewLine, $utf8)
    }
}
Write-Host 'Done. From the project root run: npm run check, npm test, npm run db:check, npm start.'
