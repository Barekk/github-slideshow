@echo off
rem Usuwa pomocnika Edge Music z autostartu i zatrzymuje go.
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Edge Music.lnk" 2>nul
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='pythonw.exe'\" | Where-Object { $_.CommandLine -like '*music_server.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId }"
echo Usunieto z autostartu.
pause
