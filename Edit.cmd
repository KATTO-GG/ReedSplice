@echo off
setlocal
set "SOURCE=%~f1"
cd /d "%~dp0"
if not defined SOURCE (
 echo Drag one recording onto Edit.cmd
 pause
 exit /b 1
)
if exist ".venv\Scripts\python.exe" if exist "vosk-model-small-en-us-0.15\am\final.mdl" goto speech
py -3 reed.py "%SOURCE%"
goto finish
:speech
choice /c CD /m "Cleanup or Digest"
if errorlevel 2 goto digest
.venv\Scripts\python.exe reed.py "%SOURCE%" --model vosk-model-small-en-us-0.15
goto finish
:digest
.venv\Scripts\python.exe reed.py "%SOURCE%" --model vosk-model-small-en-us-0.15 --digest
:finish
pause
