# Publish i6-playground as a static subsite on the 550W server.
# It only writes files into the dedicated /play/ folder of the existing car-dashboard web root.
# The nginx config already serves any static folder, so no nginx reload is needed.
# Public URL: https://66.keyu.party/play/
#
# Usage (from i6-playground\deploy):
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\deploy.ps1
#
# ASCII only on purpose: Windows PowerShell 5.1 reads .ps1 as ANSI.

$ErrorActionPreference = "Stop"

$sshHost = "550w"
$remote  = "/opt/container-stacks/car-dashboard/site/play"
$baseUrl = "https://66.keyu.party/play"
$src     = Split-Path -Parent $PSScriptRoot

if (-not (Test-Path "$src\index.html")) { throw "index.html not found; run this from i6-playground\deploy" }
if (-not (Test-Path "$src\assets\base.css")) { throw "assets folder not found under $src" }

Write-Host "-> create remote folder" -ForegroundColor Cyan
ssh $sshHost "mkdir -p '$remote/assets'"

Write-Host "-> upload pages" -ForegroundColor Cyan
$pages = Get-ChildItem "$src\*.html" | ForEach-Object { $_.FullName }
if ($pages.Count -eq 0) { throw "no html pages found" }
scp $pages "${sshHost}:${remote}/"

Write-Host "-> upload shared assets" -ForegroundColor Cyan
$assets = Get-ChildItem "$src\assets" -File | ForEach-Object { $_.FullName }
scp $assets "${sshHost}:${remote}/assets/"

Write-Host "-> upload painting images" -ForegroundColor Cyan
ssh $sshHost "mkdir -p '$remote/assets/paintings'"
$paintings = Get-ChildItem "$src\assets\paintings" -File | ForEach-Object { $_.FullName }
if ($paintings.Count -eq 0) { throw "no painting images found under assets\paintings" }
scp $paintings "${sshHost}:${remote}/assets/paintings/"

Write-Host "-> verify" -ForegroundColor Cyan
$checks = @(
  "/",
  "index.html",
  "cosmos.html",
  "rain.html",
  "synth.html",
  "studio.html",
  "hockey.html",
  "oracle.html",
  "puzzle.html",
  "kengwang.html",
  "match3.html",
  "gomoku.html",
  "pool.html",
  "preview.html",
  "assets/base.css",
  "assets/common.js",
  "assets/theme.js",
  "assets/cosmos.js",
  "assets/rain.js",
  "assets/synth.js",
  "assets/studio.js",
  "assets/hockey.css",
  "assets/hockey.js",
  "assets/oracle.css",
  "assets/oracle.js",
  "assets/oracle-data.js",
  "assets/puzzle.css",
  "assets/puzzle.js",
  "assets/puzzle-data.js",
  "assets/kengwang.css",
  "assets/kengwang-engine.js",
  "assets/kengwang-render.js",
  "assets/kengwang.js",
  "assets/kengwang-sky.webp",
  "assets/kengwang-plush.webp",
  "assets/kengwang-regolith.webp",
  "assets/gomoku-audio.js",
  "assets/gomoku-card.jpg",
  "assets/gomoku-cover.webp",
  "assets/gomoku-engine.js",
  "assets/gomoku-stone.wav",
  "assets/gomoku-win.wav",
  "assets/gomoku.css",
  "assets/gomoku.js",
  "assets/pool.css",
  "assets/pool-engine.js",
  "assets/pool-render.js",
  "assets/pool-audio.js",
  "assets/pool.js",
  "assets/pool-cover.webp",
  "assets/cosmos-cover.webp",
  "assets/synth-cover.webp",
  "assets/oracle-cover.webp",
  "assets/puzzle-cover.webp",
  "assets/hockey-cover.webp",
  "assets/match3-cover.webp",
  "assets/kengwang-cover.webp",
  "assets/match3-audio.js",
  "assets/match3-engine.js",
  "assets/match3-fx-frost.png",
  "assets/match3-fx-spark.png",
  "assets/match3-host.webp",
  "assets/match3-mascot-motion.css",
  "assets/match3-panorama.webp",
  "assets/match3-tile-battery.png",
  "assets/match3-tile-cloud.png",
  "assets/match3-tile-headphones.png",
  "assets/match3-tile-lantern.png",
  "assets/match3-tile-mug.png",
  "assets/match3-tile-navigation.png",
  "assets/match3.css",
  "assets/match3.js",
  "assets/paintings/qingming.jpg",
  "assets/paintings/qianli.jpg",
  "assets/paintings/hanxizai.jpg",
  "assets/paintings/fuchun.jpg",
  "assets/paintings/hangong.jpg",
  "assets/paintings/baijun.jpg",
  "assets/paintings/garden.jpg",
  "assets/paintings/venus.jpg",
  "assets/paintings/jatte.jpg",
  "assets/paintings/waterlilies.jpg",
  "assets/paintings/adam.jpg",
  "assets/paintings/beethoven.jpg",
  "assets/paintings/qingming-thumb.jpg",
  "assets/paintings/beethoven-thumb.jpg"
)
$failed = 0
foreach ($u in $checks) {
  $code = (ssh $sshHost "curl -s -o /dev/null -m 20 -w '%{http_code}' '$baseUrl/$u'").Trim()
  Write-Host ("   {0,-24} {1}" -f $u, $code)
  if ($code -ne "200") { $failed++ }
}
if ($failed -gt 0) { throw "$failed checks failed" }

Write-Host "done -> $baseUrl/" -ForegroundColor Green
