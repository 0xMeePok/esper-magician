// See usb_port.h.
#include "usb_port.h"
#include "esp_check.h"
#include "sdkconfig.h"
#if CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG
#include "driver/usb_serial_jtag.h"
#include "driver/usb_serial_jtag_vfs.h"
#else
#include "driver/uart.h"
#endif

static const char *TAG = "usb";

esp_err_t usb_port_start(size_t rx_buffer)
{
#if CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG
    usb_serial_jtag_driver_config_t usb = {.rx_buffer_size = rx_buffer, .tx_buffer_size = 1024};
    ESP_RETURN_ON_ERROR(usb_serial_jtag_driver_install(&usb), TAG, "usb");
    // The log goes through the driver from now on, so the two never write over
    // each other. With nothing plugged in, a log line waits at most 50 ms.
    usb_serial_jtag_vfs_use_driver();
#else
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
    ESP_RETURN_ON_ERROR(uart_driver_install(UART_NUM_0, rx_buffer, 0, 0, NULL, 0), TAG, "uart");
    uart_param_config(UART_NUM_0, &uart);
#endif
    return ESP_OK;
}

int usb_port_read(uint8_t *buf, size_t len, TickType_t wait)
{
#if CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG
    return usb_serial_jtag_read_bytes(buf, len, wait);
#else
    return uart_read_bytes(UART_NUM_0, buf, len, wait);
#endif
}

void usb_port_write(const void *data, size_t len)
{
#if CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG
    // Not forever: with no computer reading, the bytes are dropped.
    usb_serial_jtag_write_bytes(data, len, pdMS_TO_TICKS(50));
#else
    uart_write_bytes(UART_NUM_0, data, len);
#endif
}
