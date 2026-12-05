#!/bin/bash
# 在本机启动网站（Mac / Linux）。需要 Python 3。只在本机监听，别的电脑访问不到。
cd "$(dirname "$0")"
echo "打开浏览器访问: http://localhost:8000   （按 Ctrl+C 停止）"
python3 -m http.server 8000 --bind 127.0.0.1
