# UART Scope

**为什么发了 `UART!OK`，却只收到了 `UARTOK`？** 打开示例，选第 6 个事件。数据位拼出来确实是 `0x21`，但停止位采样为低，接收器丢掉了这个感叹号。

[下载完整项目 ZIP](https://github.com/M1Chen90517/UART-Scope/archive/refs/heads/main.zip) · [示例采样](examples/capture.csv) · [Verilog 接收器](rtl/uart_rx.v) · [验证记录](docs/verification.md)

![UART Scope 离线页面：第 6 帧的停止位为低，接收缓冲区显示 UARTOK](docs/preview.png)

UART Scope pairs an offline 8N1 logic trace viewer with a synthesizable FPGA receiver. Unzip the project and open **index.html** in a modern browser. No installation or network required. The demo uses the physical input edges from the RTL testbench. A separate JavaScript decoder checks the observed bytes and fault events against the RTL outputs.

## 一分钟看懂一帧

1. 解压整个项目，双击 **index.html**。保留旁边的 `web/` 目录。示例来自 ModelSim 仿真，接收端设为 **115200 baud、8N1**。
2. 选第 1 行 `0x55`。沿绿色波形从左到右读 D0 到 D7，依次是 `10101010`。串口先传最低位，写回普通二进制为 `01010101`。
3. 勾选 **仅异常**。第 5 个事件是 2.16 μs 的低脉冲，不足半位。第 6 个事件在 375.4 μs 开始，停止位采样失败。取消筛选后能看到随后的 `O` 和 `K`，说明接收器重新同步了。
4. 点击 **生成波形**，让发送端保持 115200，把接收端改成 9600，观察采样点怎样偏离。点 **估算** 尝试恢复。重复位、噪声和短采样都可能造成倍频误判，已知波特率时请直接输入。

## 导入自己的串口记录

只需要两列。可用边沿时间，也可用等间隔采样。比如 [zero.csv](examples/zero.csv) 在 115200 baud 下解出一个 `0x00`。

```csv
time_us,rx
0,1
10,0
88.125,1
100,1
```

- 第一列支持 `time_ns`、`time_us`、`time_ms`、`time_s` 或 `Time [s]`。时间非负且严格递增。第二列为数字电平 0 或 1。请先从多通道导出中选出目标通道。
- 先记录空闲高电平。边沿模式下务必补上采集结束时间，哪怕末两行电平相同。解码器不会在采样结束后猜测停止位。
- 支持非反相 8N1，单文件最多 4 MiB、10000 个事件。只读取本地文件，不连接串口设备。波形横轴相对当前下降沿，表格显示原始时间换算的微秒值。
- 导出包含当前筛选下的所有页。状态为 `ok`、`glitch`、`stop` 或 `short`。错误帧的 HEX 仅供排查，接收缓冲区只保留有效字节。生成器按 UTF-8 编码，字符栏按单字节 ASCII 展示。

## 终端与自动化

Node.js 22+，无需安装软件包。用 `auto` 或整数波特率。解码结果写入标准输出，统计写入标准错误。

```sh
node decode.cjs examples/zero.csv 115200
node decode.cjs examples/capture.csv auto > report.csv
node --test test/decoder.test.js test/cli.test.js
```

退出码 0 代表有帧且全部有效，1 代表文件或参数出错，2 代表有异常事件或未检出帧。第二条命令预期返回 **2**，这是故障样本。

## FPGA 复现

[接收器约定](docs/design.md) · [自检测试台](tb_script/tb_uart_rx.v) · [RTL 事件表](examples/events.csv)

```text
                            ┌─ uart_rx.v ──→ events.csv ──┐
tb_uart_rx.v ──→ RX 电平 ──┤                             ├─ 对比脉冲和保持值
                            └─ capture.csv → decoder.js ──┘
```

Windows 上将 ModelSim 的 vlib、vlog、vsim 加入 PATH，在项目根目录的 PowerShell 中运行以下命令。旧版 ModelSim 建议使用纯英文短路径。

```powershell
.\tb_script\sim.bat
$env:UART_TRACE = 'tb_script'
node --test test/decoder.test.js
Remove-Item Env:UART_TRACE
```

仿真会在 `tb_script/` 生成 `uart.vcd`、两份 CSV 和日志。VCD 和 CSV 只记录故障演示段，完整自检随后继续执行。默认 50 MHz 时钟，每位 434 拍。可在实例化时覆盖 `CLKS_PER_BIT`。

**Quartus 工程只用于编译验证。** [uart_rx.qpf](quartus/uart_rx.qpf) 面向 Cyclone IV E EP4CE6E22C8。没有绑定开发板时钟引脚，其他端口为虚拟引脚。未做板级 I/O 时序或上板测试，不能直接烧录。

## 采样余量实验

在解压目录运行下面的命令。两个参数依次是发送和接收波特率。

```sh
node margin.cjs 115200 115200
node margin.cjs 115200 108000 > margin.csv
node test-margin.cjs
```

从起始位下降沿算起，位序 i 从 0 数到 9。发送位中心为 (i + 0.5) / TX 秒，接收采样点为 (i + 0.5) / RX 秒。CSV 以微秒列出两者、偏移和余量。余量等于发送端半个位宽减去偏移的绝对值。

第二例中 D7 采样已晚约 4.919 μs，停止位采样晚约 5.498 μs，连续帧时会采到下一帧的起始位。若后面一直空闲，读数仍可能为高。越界说明采样位置有风险，不等于必然误码。

全部在位内为 inside，退出码 0。恰在边界 edge、过早 early 或过晚 late 时退出码 2。参数错误为 1。模型假设准确锁定起始沿、单点采样和固定速率，未计入时钟量化、抖动或过采样投票。测试覆盖 7 组速率下的 256 种字节、两个边界、CSV 和命令行退出码。
