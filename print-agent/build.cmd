@echo off
setlocal
cd /d "%~dp0"

set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%CSC%" (
  echo No se encontro csc.exe de .NET Framework 4.
  echo Instala .NET Framework 4.x o compila en una PC con Visual Studio.
  exit /b 1
)

if not exist dist mkdir dist

"%CSC%" /nologo /target:winexe /optimize+ /out:dist\MiGananciaPrintAgent.exe /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll PrintAgent.cs
if errorlevel 1 exit /b 1

echo.
echo Compilado: dist\MiGananciaPrintAgent.exe
exit /b 0
