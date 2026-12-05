$ErrorActionPreference = "Stop"
$root = Resolve-Path (Join-Path $PSScriptRoot "..")
$html = Get-Content -Raw (Join-Path $root "index.html")
$css = Get-Content -Raw (Join-Path $root "styles.css")
$game = Get-Content -Raw (Join-Path $root "src\game.js")

function Assert-Check {
    param([bool]$Condition, [string]$Message)
    if (-not $Condition) {
        throw "FAILED: $Message"
    }
    Write-Output "PASS: $Message"
}

Assert-Check ((Test-Path (Join-Path $root "index.html")) -and (Test-Path (Join-Path $root "src\game.js")) -and (Test-Path (Join-Path $root "styles.css"))) "static app entry points exist"
Assert-Check ($html.Contains('href="./styles.css"') -and $html.Contains('import("./src/game.js")')) "HTML loads local assets"
Assert-Check ($html.Contains("WebGL") -and $game.Contains('getContext("webgl"')) "WebGL startup and fallback are present"
Assert-Check ($game.Contains("const RELIC_TOTAL = 3") -and $game.Contains("const SENTINEL_GOAL = 3") -and $game.Contains("function interact(") -and $game.Contains("function restartAtCheckpoint(")) "quest, checkpoint, and recovery loop are wired"
Assert-Check ($game.Contains("function movePlayer(") -and $game.Contains("function attack(") -and $game.Contains("function damageEnemy(") -and $game.Contains("navigator.getGamepads")) "movement, combat, and gamepad input are wired"
Assert-Check ($html.Contains('id="minimap"') -and $html.Contains('id="touch-interact"') -and $css.Contains("@media (max-width: 680px)")) "responsive HUD and touch controls exist"
Assert-Check (-not ($html + $css + $game).Contains("https://")) "runtime has no external network dependencies"

$functionNames = [regex]::Matches($game, "(?m)^function\s+(\w+)\s*\(") | ForEach-Object { $_.Groups[1].Value }
$duplicates = $functionNames | Group-Object | Where-Object { $_.Count -gt 1 }
Assert-Check (-not $duplicates) "JavaScript function declarations are unique"

Write-Output "All game checks passed."
