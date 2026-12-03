@echo off
setlocal

cd /d "%~dp0"

set "OLLAMA_CMD=ollama"
where ollama >nul 2>&1
if errorlevel 1 if exist "%LOCALAPPDATA%\Programs\Ollama\ollama.exe" set "OLLAMA_CMD=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
if "%OLLAMA_CMD%"=="ollama" where ollama >nul 2>&1
if errorlevel 1 (
  echo Ollama belum terpasang atau belum masuk ke PATH Windows.
  echo Pasang Ollama dari https://ollama.com/download/windows, lalu jalankan file ini lagi.
  pause
  exit /b 1
)

"%OLLAMA_CMD%" list >nul 2>&1
if errorlevel 1 (
  echo Menyalakan Ollama...
  start "Ollama" /min "%OLLAMA_CMD%" serve
  timeout /t 3 /nobreak >nul
)

echo Menjalankan AI-GEN di http://localhost:3000
npm start

pause