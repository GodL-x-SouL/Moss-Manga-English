@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node not found. Please install Node 22 or newer first & pause & exit /b 1)
if not exist "config\config.json" (
  echo First run - generating default config...
  node manga.mjs doctor
)
node manga.mjs serve --open
pause