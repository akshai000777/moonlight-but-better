@echo off
rem Opens the web GUI that start-bridge.cmd is serving. The certificate is
rem self-signed, so the browser asks once - that is expected.
start "" "https://localhost:8770"
