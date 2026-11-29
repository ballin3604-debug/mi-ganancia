@echo off
setlocal
cd /d "%~dp0"

call build.cmd
if errorlevel 1 exit /b 1

set "OUT=..\public\downloads"
if not exist "%OUT%" mkdir "%OUT%"
if exist "%OUT%\MiGananciaPrintAgent.zip" del "%OUT%\MiGananciaPrintAgent.zip"

powershell -NoProfile -ExecutionPolicy Bypass -Command "Compress-Archive -Path 'dist\MiGananciaPrintAgent.exe','install.cmd','uninstall.cmd','LEEME.txt' -DestinationPath '%OUT%\MiGananciaPrintAgent.zip' -Force"
if errorlevel 1 exit /b 1

echo.
echo Paquete listo: %OUT%\MiGananciaPrintAgent.zip
exit /b 0
