// See serial_cmd.h.
#include "serial_cmd.h"
#include <stdlib.h>
#include <string.h>
#include "driver/uart.h"
#include "esp_check.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "sdkconfig.h"
#include "clock.h"
#include "shots.h"

static const char *TAG = "shots";

static char s_line[32];
static size_t s_len;

static void run(const char *line)
{
    if (strncmp(line, "time ", 5) == 0) {
        // "time MS OFFSET": milliseconds since 1970 (UTC), minutes ahead of UTC.
        char *end = NULL;
        long long ms = strtoll(line + 5, &end, 10);
        if (end && end != line + 5 && ms > 0) {
            clock_set_time(ms, atoi(end));
        }
        return;
    }
    if (strncmp(line, "shots", 5) != 0) {
        return;
    }
    const char *rest = line + 5;
    while (*rest == ' ') {
        rest++;
    }
    if (!shots_showing()) {
        ESP_LOGW(TAG, "not showing the shot counter: send it from the Shots page first");
        return;
    }
    if (*rest == '?') {
        shots_request_report();
    } else if (*rest >= '0' && *rest <= '9') {
        shots_request_count(atoi(rest));
    } else if (strncmp(rest, "drink ", 6) == 0) {
        shots_request_drink(atoi(rest + 6));
    } else if (strncmp(rest, "turn ", 5) == 0) {
        shots_request_turn(atoi(rest + 5));
    }
}

void serial_cmd_feed(uint8_t byte)
{
    if (byte == '\n' || byte == '\r') {
        s_line[s_len] = '\0';
        if (s_len) {
            run(s_line);
        }
        s_len = 0;
        return;
    }
    // Anything else that isn't text (Improv packets) starts the line over.
    if (byte < 0x20 || byte > 0x7E || s_len >= sizeof(s_line) - 1) {
        s_len = 0;
        return;
    }
    s_line[s_len++] = (char)byte;
}

#if !CONFIG_ESPER_WIFI
static void listen(void *arg)
{
    uint8_t buf[64];
    for (;;) {
        int n = uart_read_bytes(UART_NUM_0, buf, sizeof(buf), pdMS_TO_TICKS(50));
        for (int i = 0; i < n; i++) {
            serial_cmd_feed(buf[i]);
        }
    }
}
#endif

esp_err_t serial_cmd_start(void)
{
#if !CONFIG_ESPER_WIFI
    uart_config_t uart = {
        .baud_rate = 115200,
        .data_bits = UART_DATA_8_BITS,
        .parity = UART_PARITY_DISABLE,
        .stop_bits = UART_STOP_BITS_1,
        .flow_ctrl = UART_HW_FLOWCTRL_DISABLE,
        .source_clk = UART_SCLK_DEFAULT,
    };
    // Installing the driver empties the port: let the log lines already on
    // their way out finish first.
    uart_wait_tx_idle_polling(UART_NUM_0);
    ESP_RETURN_ON_ERROR(uart_driver_install(UART_NUM_0, 512, 0, 0, NULL, 0), TAG, "uart");
    uart_param_config(UART_NUM_0, &uart);
    ESP_RETURN_ON_FALSE(xTaskCreate(listen, "commands", 3072, NULL, 5, NULL) == pdPASS, ESP_ERR_NO_MEM, TAG,
                        "no task");
#endif
    return ESP_OK;
}
