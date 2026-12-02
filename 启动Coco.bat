@echo off
setlocal
set "PATH=C:\Program Files\Git\cmd;%PATH%"
cd /d "D:\软件\coco"
start "" "D:\软件\coco\node_modules\electron\dist\electron.exe" "D:\软件\coco" --user-data-dir="D:\软件\coco\.coco-dev-profile"
