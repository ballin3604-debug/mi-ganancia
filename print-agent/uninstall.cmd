@echo off
setlocal
taskkill /IM MiGananciaPrintAgent.exe /F >nul 2>&1
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\MiGananciaPrintAgent.lnk" >nul 2>&1

set "DEST=%LOCALAPPDATA%\MiGananciaPrintAgent"
cd /d "%TEMP%"
rmdir /S /Q "%DEST%" >nul 2>&1

echo.
echo Agente de impresion desinstalado.
echo.
pause
