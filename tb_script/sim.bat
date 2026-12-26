@echo off
setlocal
cd /d "%~dp0"
if not exist work vlib work
if errorlevel 1 exit /b 1
vlog -f modelsim_filelist.f > vlog.log 2>&1
if errorlevel 1 exit /b 1
vsim -c -onfinish stop -voptargs=+acc work.tb_uart_rx -do modelsim_sim.do > vsim.log 2>&1
if errorlevel 1 exit /b 1
findstr /L /C:"[TB_ERROR]" vsim.log && exit /b 1
findstr /L /C:"[TB_INFO] Simulation Finished!" vsim.log || exit /b 1
exit /b 0
