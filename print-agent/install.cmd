@echo off
setlocal
set "SRC=%~dp0"
set "DEST=%LOCALAPPDATA%\MiGananciaPrintAgent"

if not exist "%SRC%MiGananciaPrintAgent.exe" (
  echo.
  echo No se encontro MiGananciaPrintAgent.exe.
  echo Descomprimi el paquete completo antes de ejecutar install.cmd.
  echo.
  pause
  exit /b 1
)

if not exist "%DEST%" mkdir "%DEST%"

taskkill /IM MiGananciaPrintAgent.exe /F >nul 2>&1
timeout /t 1 /nobreak >nul

copy /Y "%SRC%MiGananciaPrintAgent.exe" "%DEST%\" >nul
copy /Y "%SRC%uninstall.cmd" "%DEST%\" >nul
copy /Y "%SRC%LEEME.txt" "%DEST%\" >nul

powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup')+'\MiGananciaPrintAgent.lnk'); $s.TargetPath='%DEST%\MiGananciaPrintAgent.exe'; $s.WorkingDirectory='%DEST%'; $s.Save()"

start "" "%DEST%\MiGananciaPrintAgent.exe"

echo.
echo Agente instalado en:
echo   %DEST%
echo.
echo Se iniciara automaticamente con Windows.
echo Configuralo en Mi Ganancia: Ajustes ^> Impresion automatica.
echo.
pause
