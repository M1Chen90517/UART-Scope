`timescale 1ns/1ps
`default_nettype none

// 8N1, active-high idle, LSB first. CLKS_PER_BIT: 8..65535.
// data changes only on valid. All event outputs are one clock wide.
module uart_rx #(
    parameter integer CLKS_PER_BIT = 434
) (
    input  wire       clk,
    input  wire       rst_n,
    input  wire       rx,
    output reg  [7:0] data,
    output reg        valid,
    output reg        frame_error,
    output reg        glitch
);
    localparam integer W = $clog2(CLKS_PER_BIT);
    localparam [W-1:0] FULL = CLKS_PER_BIT - 1;
    localparam [W-1:0] HALF = CLKS_PER_BIT / 2 - 1;
    localparam [1:0] IDLE = 2'd0, START = 2'd1, BITS = 2'd2, STOP = 2'd3;

    reg meta, sync_rx, prev_rx;
    reg [1:0] state;
    reg [W-1:0] ticks;
    reg [2:0] index;
    reg [7:0] shift;

    always @(posedge clk) begin
        if (!rst_n) begin
            meta    <= 1'b1;
            sync_rx <= 1'b1;
            prev_rx <= 1'b1;
        end else begin
            meta    <= rx;
            sync_rx <= meta;
            prev_rx <= sync_rx;
        end
    end

    always @(posedge clk) begin
        if (!rst_n) begin
            state       <= IDLE;
            ticks       <= {W{1'b0}};
            shift       <= 8'd0;
            index       <= 3'd0;
            data        <= 8'd0;
            valid       <= 1'b0;
            glitch      <= 1'b0;
            frame_error <= 1'b0;
        end else begin
            // A sample event below overrides the default low pulse outputs.
            valid       <= 1'b0;
            glitch      <= 1'b0;
            frame_error <= 1'b0;
            if (state == IDLE) begin
                if (prev_rx && !sync_rx) begin
                    state <= START;
                    ticks <= HALF;
                end
            end else if (ticks != {W{1'b0}}) begin
                ticks <= ticks - 1'b1;
            end else begin
                ticks <= FULL;
                case (state)
                    START: begin
                        if (sync_rx) begin
                            glitch <= 1'b1;
                            state  <= IDLE;
                        end else begin
                            index <= 3'd0;
                            state <= BITS;
                        end
                    end
                    BITS: begin
                        shift <= {sync_rx, shift[7:1]};
                        if (index == 3'd7) begin
                            state <= STOP;
                        end else begin
                            index <= index + 1'b1;
                        end
                    end
                    STOP: begin
                        state <= IDLE;
                        if (sync_rx) begin
                            data  <= shift;
                            valid <= 1'b1;
                        end else begin
                            frame_error <= 1'b1;
                        end
                    end
                    default: state <= IDLE;
                endcase
            end
        end
    end
endmodule
`default_nettype wire
