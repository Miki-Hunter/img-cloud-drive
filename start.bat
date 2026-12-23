@echo off
setlocal
cd /d "%~dp0"
call npm ci --prefix backend --no-fund --no-audit || exit /b 1
call npm ci --prefix frontend --no-fund --no-audit || exit /b 1
call npm run build --prefix frontend || exit /b 1
node backend\src\index.js
pause
