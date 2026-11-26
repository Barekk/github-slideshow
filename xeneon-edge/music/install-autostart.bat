@echo off
rem Edge Music: instaluje zaleznosci, dodaje pomocnika do autostartu Windows i uruchamia go.
rem Pomocnik daje widgetowi iCUE "Edge Music" pozycje i dlugosc utworu, przewijanie, losowo i powtarzanie.
cd /d "%~dp0"
python -m pip install --disable-pip-version-check -q -r requirements.txt
if errorlevel 1 (
  echo Nie udalo sie zainstalowac zaleznosci. Czy Python jest zainstalowany i dodany do PATH?
  pause
  exit /b 1
)
set "PYW="
for /f "delims=" %%i in ('where pythonw 2^>nul') do if not defined PYW set "PYW=%%i"
if not defined PYW (
  echo Nie znaleziono pythonw.exe w PATH.
  pause
  exit /b 1
)
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup')+'\Edge Music.lnk'); $s.TargetPath='%PYW%'; $s.Arguments='\"%~dp0music_server.py\"'; $s.WorkingDirectory='%~dp0'; $s.WindowStyle=7; $s.Save()"
start "" "%PYW%" "%~dp0music_server.py"
echo.
echo Gotowe. Pomocnik Edge Music dziala i bedzie startowal razem z Windows.
echo Test: otworz http://127.0.0.1:5577/api/state w przegladarce.
pause
