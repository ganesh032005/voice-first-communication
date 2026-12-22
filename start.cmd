@echo off
rem Double-click to start Clearspeak. Close this window to stop it.
title Clearspeak
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Clearspeak needs Node.js 18 or newer. Get it free from https://nodejs.org
  pause
  exit /b 1
)
node server.js --open
if errorlevel 1 pause
