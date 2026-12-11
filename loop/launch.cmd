@echo off
rem loop\launch.cmd: runs a loop launch script (.loop\launch\*.sh) with Git Bash from cmd or
rem PowerShell. The launch script stays the one place a run's settings live: this file only finds
rem Git's bash.exe and hands it the script.
rem
rem   loop\launch.cmd .loop\launch\2026-12-04-a-write-basket.sh
rem
rem Why not plain "bash": on Windows with WSL, "bash" on PATH is WSL's launcher, which would run
rem the loop in Linux with another node, pnpm and claude.
rem Git Bash is found from CLAUDE_CODE_GIT_BASH_PATH (the variable Claude Code itself honours),
rem then from where git.exe is installed, then from the default install folder.
rem
rem When it ends, it says how the run ended and waits for a key, so a window opened by
rem double-clicking a launch .cmd stays open to be read. Set LOOP_NO_PAUSE=1 to skip the wait.
setlocal

set "RC=2"
if "%~1"=="" goto :usage
if not exist "%~1" goto :not_found

set "GIT_BASH=%CLAUDE_CODE_GIT_BASH_PATH%"
if defined GIT_BASH if not exist "%GIT_BASH%" set "GIT_BASH="
if not defined GIT_BASH for /f "delims=" %%G in ('where git 2^>nul') do call :bash_beside_git "%%G"
if not defined GIT_BASH if exist "%ProgramFiles%\Git\bin\bash.exe" set "GIT_BASH=%ProgramFiles%\Git\bin\bash.exe"
if not defined GIT_BASH goto :no_bash

rem Resolve the path before pushd, which would change what a relative path points to. The launch
rem script finds the repo with git rev-parse, so it starts inside its own folder.
set "SCRIPT=%~f1"
set "SCRIPT_DIR=%~dp1"
pushd "%SCRIPT_DIR%"
"%GIT_BASH%" "%SCRIPT%"
set "RC=%ERRORLEVEL%"
popd
echo.
if "%RC%"=="0" (
  echo Loop run finished, exit code 0: see the pull request or the summary above.
) else if "%RC%"=="1" (
  echo Loop run stopped for a person, exit code 1: see summary.md in its folder under .loop\runs.
) else (
  echo Loop run ended with exit code %RC%.
)
goto :done

rem Git for Windows puts git.exe in cmd\, bin\ or mingw64\bin\; bash.exe lives in bin\.
:bash_beside_git
if defined GIT_BASH exit /b 0
for %%B in ("%~dp1..\bin\bash.exe" "%~dp1..\..\bin\bash.exe") do (
  if not defined GIT_BASH if exist "%%~fB" set "GIT_BASH=%%~fB"
)
exit /b 0

:usage
echo Usage: loop\launch.cmd ^<launch script^>
echo   e.g. loop\launch.cmd .loop\launch\2026-12-04-a-write-basket.sh
goto :done

:not_found
echo Launch script not found: %1
goto :done

:no_bash
echo Git Bash not found. Install Git for Windows, or set CLAUDE_CODE_GIT_BASH_PATH to its bash.exe.
goto :done

rem Keeps the window open until a key is pressed, unless LOOP_NO_PAUSE is 1.
:done
if not "%LOOP_NO_PAUSE%"=="1" (
  echo Press any key to close this window.
  pause >nul
)
exit /b %RC%
