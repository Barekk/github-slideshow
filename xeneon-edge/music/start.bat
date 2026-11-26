@echo off
rem Edge Music - lokalny pomocnik (Windows). Uruchamia serwer na http://localhost:5577/
cd /d "%~dp0"
python -m pip install --disable-pip-version-check -q -r requirements.txt
start "Edge Music" pythonw music_server.py
echo Edge Music dziala: http://localhost:5577/
timeout /t 3 >nul
