@echo off
setlocal
cd /d "%~dp0deploy"
where npx >nul || goto missing
echo Deploy ReedSplice to reedsplice.spenc.vip using your Cloudflare account.
call npx --yes wrangler@4.177.0 deploy
pause
exit /b
:missing
echo Install current Node.js LTS from https://nodejs.org/ first.
pause
