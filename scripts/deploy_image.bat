@echo off
rem Windows version of scripts/deploy_image.sh: deploys the last commit of this
rem local repo to the VPS, without building on the VPS. Builds the app image
rem here, uploads it over SSH, then runs scripts/vps_run_image.sh there
rem (database backup, start, health check, automatic rollback if it doesn't
rem come up).
rem
rem Usage, from a Command Prompt (or by double-click for a plain deploy):
rem   scripts\deploy_image.bat              build HEAD, upload, run it
rem   scripts\deploy_image.bat --no-run     build and upload only
rem   scripts\deploy_image.bat --rollback   run the image before the current one
rem
rem Only committed code goes in: the image is built from a clean copy of HEAD,
rem so uncommitted changes (the landing page, local .env files) never do.
rem Settings: VPS (default root@185.246.164.81), APP_DIR on the VPS (default
rem /opt/pure), e.g.  set VPS=deploy@1.2.3.4 ^& scripts\deploy_image.bat
rem See DEPLOY.md, "Deploying an update".
rem
rem Differences from the .sh, all because of Windows:
rem - Windows' ssh can't share one connection between steps, so a password
rem   login asks for it at each step (about 3 times per deploy; once for a
rem   rollback). An SSH key avoids the prompts.
rem - Docker Desktop's docker.exe is found even when it isn't on PATH.
rem - Git here turns line endings into CRLF (core.autocrlf), so the clean copy
rem   is made with that off (the image gets the same files as on Linux), and the
rem   VPS script has its CRs stripped on the VPS before it runs.
rem - Stopping it with Ctrl+C during the build can leave the temporary build
rem   copy behind; "git worktree prune" after deleting the folder clears it.

setlocal EnableExtensions

if not defined VPS set "VPS=root@185.246.164.81"
if not defined APP_DIR set "APP_DIR=/opt/pure"
set "MODE=deploy"
if "%~1"=="" goto :args_done
if "%~1"=="--no-run" set "MODE=upload" & goto :args_done
if "%~1"=="--rollback" set "MODE=rollback" & goto :args_done
echo usage: %~nx0 [--no-run ^| --rollback] 1>&2
exit /b 1
:args_done

for /f "delims=" %%r in ('git -C "%~dp0." rev-parse --show-toplevel') do set "REPO=%%r"
if not defined REPO (
  echo Not inside the git repo. 1>&2
  exit /b 1
)
cd /d "%REPO%"

set "REMOTE_SCRIPT=/tmp/pure_vps_run_image.sh"

if "%MODE%"=="rollback" (
  echo == Rolling back to the previous image on %VPS%
  call :run_on_vps previous
  exit /b
)

rem Docker: on PATH, or Docker Desktop's own folder (per-user or machine-wide).
where docker >nul 2>&1
if errorlevel 1 (
  for %%d in ("%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin" "%ProgramFiles%\Docker\Docker\resources\bin") do (
    if exist "%%~d\docker.exe" set "PATH=%%~d;%PATH%"
  )
)
where docker >nul 2>&1
if errorlevel 1 (
  echo docker.exe not found: install Docker Desktop, or put its resources\bin folder on PATH. 1>&2
  exit /b 1
)
docker info >nul 2>&1
if errorlevel 1 (
  echo Docker is installed but not running: start Docker Desktop and try again. 1>&2
  exit /b 1
)

for /f "delims=" %%t in ('git rev-parse --short HEAD') do set "TAG=%%t"
echo == Deploying this commit to %VPS%:
git log --oneline -1 HEAD
git branch --show-current
git status --porcelain | findstr /r "." >nul && echo    (uncommitted changes in this folder are left out)

docker image inspect "pure-app:%TAG%" >nul 2>&1
if not errorlevel 1 (
  echo == pure-app:%TAG% already built here
  goto :built
)
echo == Building pure-app:%TAG% from a clean copy of %TAG%
set "WORKTREE=%TEMP%\pure-build-%RANDOM%%RANDOM%"
git -c core.autocrlf=false worktree add --detach "%WORKTREE%" HEAD >nul
if errorlevel 1 (
  echo Could not make the clean copy of %TAG%. 1>&2
  exit /b 1
)
docker build --platform linux/amd64 -t "pure-app:%TAG%" "%WORKTREE%"
set "BUILD_RC=%errorlevel%"
git worktree remove --force "%WORKTREE%" >nul 2>&1
if not "%BUILD_RC%"=="0" (
  echo The build failed. 1>&2
  exit /b %BUILD_RC%
)
:built

rem The remote side swallows its own output, so the password prompt (if any)
rem still shows here.
ssh %VPS% "docker image inspect pure-app:%TAG% >/dev/null 2>&1"
if not errorlevel 1 (
  echo == pure-app:%TAG% is already on the VPS, not uploading again
  goto :uploaded
)
echo == Uploading pure-app:%TAG% to the VPS (this may take a while)
rem Compressed with Git for Windows' gzip when it's there; docker load takes
rem the plain stream too, just larger.
set "GZIP_EXE=%ProgramFiles%\Git\usr\bin\gzip.exe"
if exist "%GZIP_EXE%" (
  docker save "pure-app:%TAG%" | "%GZIP_EXE%" -c | ssh %VPS% "gunzip | docker load"
) else (
  docker save "pure-app:%TAG%" | ssh %VPS% "docker load"
)
if errorlevel 1 (
  echo The upload failed. 1>&2
  exit /b 1
)
:uploaded

if "%MODE%"=="upload" (
  echo == Uploaded. To run it later: scripts\deploy_image.bat ^(it skips the build and upload^)
  exit /b 0
)

echo == Running it on the VPS
call :run_on_vps %TAG%
if errorlevel 1 exit /b 1
echo == Done: commit %TAG% is live
exit /b 0

rem The VPS script is copied to a file there and run from it with its input
rem closed. Piped straight into bash, any command in it that reads input (as
rem docker compose exec does, even with -T) swallows the rest of the script:
rem bash then stops early and still reports success. Copying and running in
rem one ssh call saves a password prompt; tr drops the CRs of this checkout.
:run_on_vps
ssh %VPS% "tr -d '\r' > %REMOTE_SCRIPT% && APP_DIR='%APP_DIR%' bash %REMOTE_SCRIPT% '%~1' </dev/null; rc=$?; rm -f %REMOTE_SCRIPT%; exit $rc" < "%REPO%\scripts\vps_run_image.sh"
exit /b %errorlevel%
