@echo off
rem Starts the API, the Android emulator and the app in Expo Go. Run: npm run android
cd /d "%~dp0.."
if not defined ANDROID_HOME set "ANDROID_HOME=%USERPROFILE%\Android\Sdk"
set "PATH=%ANDROID_HOME%\platform-tools;%ANDROID_HOME%\emulator;%PATH%"

docker compose up -d || (echo Docker neveikia: atidarykite Docker Desktop ir bandykite dar karta. & exit /b 1)

adb devices | findstr /c:"emulator-" >nul || start "" emulator -avd still-good
echo Laukiama, kol emuliatorius pasileis...
adb wait-for-device
:boot
for /f %%b in ('adb shell getprop sys.boot_completed 2^>nul') do if "%%b"=="1" goto ready
ping -n 3 127.0.0.1 >nul
goto boot

:ready
npx expo start --android
