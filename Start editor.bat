@echo off
title PoE Lodestone Eclipse
cd /d "%~dp0"
if not exist node_modules call npm ci
if errorlevel 1 goto problem
call npm run tauri dev
if errorlevel 1 goto problem
exit /b
:problem
echo Check the Eclipse setup instructions in README.md.
pause
