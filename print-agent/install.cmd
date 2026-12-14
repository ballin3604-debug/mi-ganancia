@echo off
setlocal
set "SRC=%~dp0"
set "DEST=%LOCALAPPDATA%\MiGananciaPrintAgent"
set "EXE=%DEST%\MiGananciaPrintAgent.exe"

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

powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut([Environment]::GetFolderPath('Startup') + '\MiGananciaPrintAgent.lnk'); $s.TargetPath = '%EXE%'; $s.Arguments = '--silent'; $s.WorkingDirectory = '%DEST%'; $s.Save(); $p = $ws.CreateShortcut([Environment]::GetFolderPath('Programs') + '\Mi Ganancia Impresion.lnk'); $p.TargetPath = '%EXE%'; $p.WorkingDirectory = '%DEST%'; $p.Save()"

reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v "MiGananciaPrintAgent" /t REG_SZ /d "\"%EXE%\" --silent" /f >nul 2>&1

reg add "HKCU\Software\Classes\miganancia-print" /ve /t REG_SZ /d "URL:Mi Ganancia Print Agent" /f >nul 2>&1
reg add "HKCU\Software\Classes\miganancia-print" /v "URL Protocol" /t REG_SZ /d "" /f >nul 2>&1
reg add "HKCU\Software\Classes\miganancia-print\DefaultIcon" /ve /t REG_SZ /d "\"%EXE%\",0" /f >nul 2>&1
reg add "HKCU\Software\Classes\miganancia-print\shell\open\command" /ve /t REG_SZ /d "\"%EXE%\" \"%%1\"" /f >nul 2>&1

schtasks /Create /F /SC MINUTE /MO 5 /TN "MiGananciaPrintAgentWatchdog" /TR "\"%EXE%\" --silent" >nul 2>&1

start "" "%EXE%"

echo.
echo Agente instalado (v1.1.0) en:
echo   %DEST%
echo.
echo - Se iniciara automaticamente con Windows.
echo - Incluye recuperacion automatica si se cierra o tras suspension.
echo - Puede abrirse desde Mi Ganancia con el boton "Abrir agente".
echo.
echo Configuralo en Mi Ganancia: Ajustes ^> Impresion automatica.
echo.
pause
