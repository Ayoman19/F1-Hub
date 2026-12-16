@echo off
REM Hosts the F1 Hub from this computer on a free public URL.
REM Starts the app on port 8090 and a Cloudflare quick tunnel in front of it.
REM Keep this window open; close it (or Ctrl+C) to stop sharing.
cd /d "%~dp0"
if not exist target\sehja-0.0.1-SNAPSHOT.jar (
  echo Building jar...
  call mvnw.cmd -q clean package -DskipTests -Djava.version=17 -Dmaven.compiler.release=17
)
start "F1 Hub app (port 8090)" java -jar target\sehja-0.0.1-SNAPSHOT.jar --server.port=8090
echo Waiting for app to start...
timeout /t 20 /nobreak >nul
echo.
echo Your public link appears below (the https://....trycloudflare.com line).
echo It changes every time you run this script.
echo.
"C:\Program Files (x86)\cloudflared\cloudflared.exe" tunnel --url http://localhost:8090 --no-autoupdate
