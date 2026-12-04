// The USB serial port the website talks to. On the ESP32 DevKits that is UART0,
// through the board's USB chip (CP2102 or CH340C). The ESP32-C3 Super Mini has
// no USB chip: its own USB (USB Serial/JTAG) carries the port, and the logs too
// (CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG).
#pragma once

#include <stddef.h>
#include <stdint.h>
#include "esp_err.h"
#include "freertos/FreeRTOS.h"

// Takes over the port, with room for rx_buffer bytes waiting to be read. The
// log keeps printing to it.
esp_err_t usb_port_start(size_t rx_buffer);

// Waits up to `wait` for bytes; returns how many it read (0 if none came).
int usb_port_read(uint8_t *buf, size_t len, TickType_t wait);

void usb_port_write(const void *data, size_t len);
