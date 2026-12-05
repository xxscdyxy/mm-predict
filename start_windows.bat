@echo off
REM 在本机启动网站（Windows）。需要安装 Python 3。
cd /d "%~dp0"
echo 打开浏览器访问: http://localhost:8000  （关闭此窗口即停止）
start "" http://localhost:8000
python -m http.server 8000 --bind 127.0.0.1
