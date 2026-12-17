# Puts the Fontin fonts (the game's lettering, by Jos Buivenga / exljbris) in public/fonts, where the app is built from.
# They are not in git: the free licence (https://www.exljbris.com/eula.html) allows building them into a program, but
# not passing the font files on by themselves, and this repo is public. Files are kept exactly as downloaded.
# Run from the repo folder: pwsh tools/get_fontin.ps1
$ErrorActionPreference = "Stop"
$dest = Join-Path $PSScriptRoot "..\public\fonts"
New-Item -ItemType Directory -Force $dest | Out-Null
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("fontin-" + [Guid]::NewGuid())
New-Item -ItemType Directory -Force $tmp | Out-Null
try {
  $zip = Join-Path $tmp "fontin2_pc.zip"
  # The official free download (TrueType conversion), linked from https://www.exljbris.com/fontin.html
  Invoke-WebRequest "https://www.exljbris.com/dl/fontin2_pc.zip" -OutFile $zip
  Expand-Archive $zip -DestinationPath $tmp
  foreach ($f in "Fontin-Regular.ttf", "Fontin-Italic.ttf", "Fontin-Bold.ttf", "Fontin-SmallCaps.ttf") {
    Copy-Item (Join-Path $tmp $f) (Join-Path $dest $f) -Force
  }
  Copy-Item (Join-Path $tmp "ReadMe.txt") (Join-Path $dest "Fontin ReadMe.txt") -Force
  Write-Host "Fontin fonts are in $dest"
} finally {
  Remove-Item -Recurse -Force $tmp
}
