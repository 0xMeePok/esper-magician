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
#include "bottle_screen.h"
#include "clock.h"
#include "imu.h"
#include "shots.h"
#if CONFIG_ESPER_LINK
#include "link.h"
#include "near.h"
#endif

static const char *TAG = "shots";

static char s_line[128];
static size_t s_len;
#if CONFIG_ESPER_LINK
static size_t s_raw_left; // raw bytes still to come after "link data"
#endif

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
    if (strncmp(line, "imu", 3) == 0 && (line[3] == ' ' || line[3] == '?' || line[3] == '\0')) {
        imu_serial_line(line);
        return;
    }
    if (strncmp(line, "bottle ", 7) == 0) {
        const char *what = line + 7;
        if (!bottle_showing()) {
            ESP_LOGW("bottle", "not showing Spin the Bottle: send it from the Bottle page first");
        } else if (strcmp(what, "spin") == 0) {
            bottle_request_spin();
        } else if (strcmp(what, "truth") == 0 || strcmp(what, "dare") == 0) {
            bottle_request_choose(what[0] == 'd');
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
    } else if (strncmp(rest, "place ", 6) == 0) {
        shots_request_place(atoi(rest + 6));
    }
}

void serial_cmd_run(const char *line)
{
    // Only from the website itself: a linked board doesn't take link commands from its hub.
    if (strncmp(line, "link", 4) != 0) {
        run(line);
    }
}

void serial_cmd_feed(uint8_t byte)
{
    if (byte == '\n' || byte == '\r') {
        s_line[s_len] = '\0';
        size_t len = s_len;
        s_len = 0;
        if (!len) {
            return;
        }
#if CONFIG_ESPER_LINK
        if (strncmp(s_line, "link", 4) == 0 && (s_line[4] == ' ' || s_line[4] == '?' || s_line[4] == '\0')) {
            s_raw_left = link_serial_line(s_line);
            return;
        }
        if (strncmp(s_line, "near", 4) == 0 && (s_line[4] == ' ' || s_line[4] == '?' || s_line[4] == '\0')) {
            near_serial_line(s_line);
            return;
        }
#endif
        run(s_line);
        return;
    }
    // Anything else that isn't text (Improv packets) starts the line over.
    // Bytes from 0x80 up are UTF-8, as in a board's name.
    if (byte < 0x20 || byte == 0x7F || s_len >= sizeof(s_line) - 1) {
        s_len = 0;
        return;
    }
    s_line[s_len++] = (char)byte;
}

#if !CONFIG_ESPER_WIFI
static void listen(void *arg)
{
    uint8_t buf[256];
#if CONFIG_ESPER_LINK
    int idle = 0;
#endif
    for (;;) {
        int n = uart_read_bytes(UART_NUM_0, buf, sizeof(buf), pdMS_TO_TICKS(50));
#if CONFIG_ESPER_LINK
        // The raw bytes of a "link data" stopped part way: give up on them after a second.
        if (n <= 0 && s_raw_left && ++idle >= 20) {
            s_raw_left = 0;
            link_serial_data_stalled();
        }
        if (n > 0) {
            idle = 0;
        }
#endif
        for (int i = 0; i < n;) {
#if CONFIG_ESPER_LINK
            if (s_raw_left) {
                size_t take = (size_t)(n - i) < s_raw_left ? (size_t)(n - i) : s_raw_left;
                s_raw_left -= take;
                link_serial_data(buf + i, take);
                i += (int)take;
                continue;
            }
#endif
            serial_cmd_feed(buf[i++]);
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
    // Room for a whole piece of a picture passed on to a linked board (link.h).
    ESP_RETURN_ON_ERROR(uart_driver_install(UART_NUM_0, 4096, 0, 0, NULL, 0), TAG, "uart");
    uart_param_config(UART_NUM_0, &uart);
    ESP_RETURN_ON_FALSE(xTaskCreate(listen, "commands", 4096, NULL, 5, NULL) == pdPASS, ESP_ERR_NO_MEM, TAG,
                        "no task");
#endif
    return ESP_OK;
}
