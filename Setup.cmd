@echo off
setlocal
cd /d "%~dp0"
if not exist scratch mkdir scratch
set "TEMP=%CD%\scratch"
set "TMP=%TEMP%"
where ffmpeg >nul && where ffprobe >nul || goto tools
py -3 -m venv .venv || goto fail
.venv\Scripts\python.exe -m pip install --no-cache-dir vosk==0.3.45 || goto fail
powershell -NoProfile -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; $m='vosk-model-small-en-us-0.15'; Invoke-WebRequest -UseBasicParsing ('https://alphacephei.com/vosk/models/'+$m+'.zip') -OutFile scratch\model.zip; if ((Get-FileHash scratch\model.zip).Hash -ne '30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498') {throw 'Model hash mismatch'}; Expand-Archive scratch\model.zip -DestinationPath . -Force; Remove-Item scratch\model.zip" || goto fail
echo Ready. Drag one recording onto Edit.cmd
pause
exit /b 0
:tools
echo Add ffmpeg.exe and ffprobe.exe to PATH. See README.md
:fail
echo Setup incomplete. Check messages above.
pause
exit /b 1
