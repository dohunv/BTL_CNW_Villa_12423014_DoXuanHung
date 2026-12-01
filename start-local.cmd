@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "VILLA_BOOKING_HOST=127.0.0.1"

set "node_exe="
for /f "delims=" %%I in ('where.exe node.exe 2^>nul') do if not defined node_exe set "node_exe=%%I"

if not defined node_exe (
  for /f "delims=" %%I in ('powershell.exe -NoLogo -NoProfile -Command "Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending | ForEach-Object { Join-Path $_.InstallLocation 'dependencies\node\bin\node.exe' } | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1"') do set "node_exe=%%I"
)

if not defined node_exe (
  echo Node.js was not found. Install Node.js LTS and reopen PowerShell.
  popd
  exit /b 1
)

"%node_exe%" ".\server.js"
set "server_exit=%errorlevel%"
popd
exit /b %server_exit%
