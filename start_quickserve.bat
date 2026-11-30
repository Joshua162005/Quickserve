@echo off
setlocal

where php >nul 2>nul
if errorlevel 1 (
    echo PHP was not found. Install PHP or use XAMPP and add PHP to PATH.
    pause
    exit /b 1
)

start "QuickServe PHP Server" /D "%~dp0" php -S 127.0.0.1:8000 -t "%~dp0"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:8000/"
