`timescale 1ns/1ps
`default_nettype none
module tb_uart_rx;
    localparam integer BIT = 434;
    reg clk = 0, rst_n = 0, rx = 1;
    wire [7:0] data;
    wire valid, frame_error, glitch;
    uart_rx #(.CLKS_PER_BIT(BIT)) dut(
        .clk(clk), .rst_n(rst_n), .rx(rx), .data(data),
        .valid(valid), .frame_error(frame_error), .glitch(glitch)
    );
    always #10 clk = !clk;

    integer errors = 0, checks = 0, accepted = 0, rejected = 0, spikes = 0;
    integer capture, events, origin, i;
    reg recording = 0;
    reg [2:0] expected = 0;
    reg [7:0] next_byte, held = 0;
    time due;
    // Driver changes RX on falling edges. Reference time includes half
    // a clock to the first rising edge and two synchronizer delays.
    task expect_event;
        input [2:0] kind;
        input [7:0] value;
        begin
            if (expected != 0) begin
                errors = errors + 1;
                $display("[TB_ERROR] missing previous event");
            end
            expected = kind;
            next_byte = value;
            due = $time + 50 + (BIT/2 + ((kind == 1) ? 0 : 9*BIT))*20;
        end
    endtask

    always @(posedge clk) begin
        #1;
        checks = checks + 1;
        if (!rst_n) begin
            held = 0;
            expected = 0;
        end
        if (expected != 0 && $time == due + 1) begin
            if ({valid,frame_error,glitch} !== expected) begin
                $display("[TB_ERROR] t=%0t event got=%b want=%b", $time,
                         {valid,frame_error,glitch}, expected);
                errors = errors + 1;
            end
            if (expected == 4) begin
                held = next_byte;
                accepted = accepted + 1;
            end else if (expected == 2) rejected = rejected + 1;
            else spikes = spikes + 1;
            if (recording)
                $fdisplay(events,"%0d,%0d,%0d,%0d",valid,frame_error,glitch,data);
            expected = 0;
        end else if ({valid,frame_error,glitch} !== 3'b000) begin
            errors = errors + 1;
            $display("[TB_ERROR] unexpected pulse t=%0t", $time);
        end
        if (data !== held) begin
            $display("[TB_ERROR] t=%0t data got=%h want=%h", $time,data,held);
            errors = errors + 1;
        end
    end

    task drive;
        input level;
        input integer cycles;
        begin
            if (recording && level != rx)
                $fdisplay(capture,"%0d,%0d", $time-origin,level);
            rx = level;
            repeat (cycles) @(negedge clk);
        end
    endtask

    task send;
        input [7:0] value;
        input integer width;
        input good_stop;
        integer j;
        begin
            expect_event(good_stop ? 3'b100 : 3'b010, value);
            drive(0,width);
            for (j=0; j<8; j=j+1) drive(value[j],width);
            drive(good_stop,width);
        end
    endtask

    initial begin
        #40000000;
        $display("[TB_ERROR] timeout");
        $finish;
    end

    initial begin
        $dumpfile("uart.vcd");
        $dumpvars(0,tb_uart_rx);
        repeat (6) @(negedge clk);
        rst_n = 1;
        drive(1, BIT);
        $display("[TB_MONITOR] capture: UART / glitch / bad stop / OK");
        origin = $time;
        capture = $fopen("capture.csv","w");
        events = $fopen("events.csv","w");
        if (capture == 0 || events == 0) begin
            $display("[TB_ERROR] cannot open trace");
            $finish;
        end
        $fdisplay(capture,"time_ns,rx");
        $fdisplay(capture,"0,1");
        $fdisplay(events,"valid,frame_error,glitch,data");
        recording = 1;
        drive(1,BIT);
        send("U",BIT,1);
        send("A",BIT,1);
        send("R",BIT,1);
        send("T",BIT,1);
        expect_event(1,0);
        drive(0,BIT/4);
        drive(1,2*BIT);
        send("!",BIT,0);
        drive(1,2*BIT);
        send("O",BIT,1);
        send("K",BIT,1);
        drive(1,BIT);
        recording = 0;
        $fdisplay(capture,"%0d,1",$time-origin);
        $fclose(capture);
        $fclose(events);
        $dumpoff;

        $display("[TB_MONITOR] mid-frame reset");
        drive(0,3*BIT);
        rst_n = 0;
        drive(1,5);
        rst_n = 1;
        drive(1,BIT);
        $display("[TB_MONITOR] all 256 values, no inserted idle");
        for (i=0; i<256; i=i+1) send(i[7:0],BIT,1);
        $display("[TB_MONITOR] bit period offsets and break recovery");
        send(8'h55,BIT-9,1);
        send(8'haa,BIT+9,1);
        send(8'h00,BIT,0);
        drive(0,25*BIT);
        drive(1,2*BIT);
        send(8'h5a,BIT,1);
        drive(1,2*BIT);
        $display("[TB_DATA] cycles=%0d valid=%0d errors_on_line=%0d glitches=%0d",
                 checks,accepted,rejected,spikes);
        if (errors != 0 || expected != 0 || accepted != 265 || rejected != 2 || spikes != 1)
            $display("[TB_ERROR] regression failed");
        else
            $display("[TB_INFO] Simulation Finished!");
        $finish;
    end
endmodule
`default_nettype wire
