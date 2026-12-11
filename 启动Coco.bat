@echo off
setlocal
set "PATH=C:\Program Files\Git\cmd;%PATH%"
set "ROOT=%~dp0"
set "ROOT=%ROOT:~0,-1%"
set "ORCA_DEV_USER_DATA_PATH=%ROOT%\.coco-dev-profile"
set "ORCA_BACKGROUND_LAUNCH=1"
cd /d "%ROOT%"
start "" "%ROOT%\node_modules\electron\dist\electron.exe" "%ROOT%" --user-data-dir="%ROOT%\.coco-dev-profile"
