@echo off
title LCK PRO DRAFT Server
cd /d "%~dp0"
start "" "http://localhost:3456"
node server.js
pause
