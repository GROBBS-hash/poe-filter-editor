@echo off
cd /d "%~dp0"
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'),'PoE Lodestone Eclipse.lnk')); $s.TargetPath=Join-Path $pwd 'Start editor.bat'; $s.WorkingDirectory=$pwd.Path; $s.IconLocation=Join-Path $pwd 'src-tauri\icons\icon.ico'; $s.Save()"
