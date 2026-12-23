@echo off
chcp 65001 >nul
title nyang
cd /d "%~dp0transfer"
node start.mjs
pause
