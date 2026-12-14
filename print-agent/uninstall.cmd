@echo off
setlocal
taskkill /IM MiGananciaPrintAgent.exe /F >nul 2>&1
schtasks /Delete /TN "MiGananciaPrintAgentWatchdog" /F >nul 2>&1
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v "MiGananciaPrintAgent" /f >nul 2>&1
reg delete "HKCU\Software\Classes\miganancia-print" /f >nul 2>&1
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\MiGananciaPrintAgent.lnk" >nul 2>&1
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Mi Ganancia Impresion.lnk" >nul 2>&1

set "DEST=%LOCALAPPDATA%\MiGananciaPrintAgent"
cd /d "%TEMP%"
rmdir /S /Q "%DEST%" >nul 2>&1

echo.
echo Agente de impresion desinstalado.
echo.
pause
