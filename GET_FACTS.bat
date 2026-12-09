@echo off
rem Double-click to pull all wrestling facts on this PC (about 40 minutes). Safe to close and run again; it keeps what it finished.
cd /d "%~dp0"
node scripts\facts_pull.mjs all
node scripts\build_db.mjs
pause
