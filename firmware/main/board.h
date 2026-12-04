// Pin map for the ESPER screen: a 1.9-inch ST7789 (170x320) wired to an ESP32
// DevKit, 38-pin or 30-pin, or an ESP32-C3 Super Mini (pick in
// `idf.py menuconfig` -> "ESPER screen").
// The wirings are in firmware/README.md. If you move a wire, change the
// matching line here and build again.
#pragma once

#include "sdkconfig.h"
#include "driver/gpio.h"
#include "driver/spi_master.h"
#include "esp_lcd_panel_vendor.h" // esp_lcd_new_panel_st7789, built into ESP-IDF

#if CONFIG_ESPER_BOARD_C3_MINI
#define BOARD_ID            "c3-mini"
#define BOARD_NAME          "1.9-inch ST7789 on an ESP32-C3 Super Mini"
#elif CONFIG_ESPER_BOARD_DEVKIT_30
#define BOARD_ID            "devkit-30"
#define BOARD_NAME          "1.9-inch ST7789 on an ESP32 DevKit 30-pin"
#else
#define BOARD_ID            "devkit-38"
#define BOARD_NAME          "1.9-inch ST7789 on an ESP32 DevKit 38-pin"
#endif

#if CONFIG_ESPER_BOARD_C3_MINI
// On a half breadboard the screen takes the C3's top row (GPIO 21 to 5), next
// to its pins, and the gyro board takes GPIO 0 and 1 on the bottom row. GPIO 2,
// 8 and 9 are boot pins (8 is the blue LED, 9 the BOOT button), so they stay
// free. GPIO 20 and 21 are free too: the C3 talks to the computer over its own
// USB, not a serial chip on those pins.
#define BOARD_LCD_SPI_HOST  SPI2_HOST   // the C3's only free SPI
#define BOARD_LCD_PIN_SCLK  GPIO_NUM_21 // screen SCL
#define BOARD_LCD_PIN_MOSI  GPIO_NUM_20 // screen SDA
#define BOARD_LCD_PIN_MISO  GPIO_NUM_NC // the screen never sends data back
#define BOARD_LCD_PIN_CS    GPIO_NUM_6  // screen CS
#define BOARD_LCD_PIN_DC    GPIO_NUM_7  // screen DC
#define BOARD_LCD_PIN_RST   GPIO_NUM_10 // screen RES
#define BOARD_LCD_PIN_BL    GPIO_NUM_5  // screen BLK, high = on
#define BOARD_PIN_IMU_SDA   GPIO_NUM_1
#define BOARD_PIN_IMU_SCL   GPIO_NUM_0
// The Super Mini's little antenna sends and hears about 20 dB weaker than a
// DevKit's: held right next to a DevKit it heard it at -60 dBm, not -40.
#define BOARD_ANTENNA_DB    20
// And sending at full power its antenna garbles the signal, so other boards
// hear nothing at all: 8.5 dBm (in quarter dBm) is the usual cure.
#define BOARD_RADIO_MAX_TX_QDBM 34
#else
#define BOARD_ANTENNA_DB    0   // the DevKits' antennas, which LINK_NEAR_RSSI is set for
#define BOARD_LCD_SPI_HOST  SPI3_HOST   // "VSPI"; GPIO 18 and 23 are its own fast pins
#define BOARD_LCD_PIN_SCLK  GPIO_NUM_18 // screen SCL
#define BOARD_LCD_PIN_MOSI  GPIO_NUM_23 // screen SDA
#define BOARD_LCD_PIN_MISO  GPIO_NUM_NC // the screen never sends data back
#define BOARD_LCD_PIN_CS    GPIO_NUM_22 // screen CS
#define BOARD_LCD_PIN_DC    GPIO_NUM_21 // screen DC
#define BOARD_LCD_PIN_RST   GPIO_NUM_4  // screen RES
// On the 30-pin board GPIO 32 sits under the board on a breadboard, so the
// backlight moves to GPIO 17.
#if CONFIG_ESPER_BOARD_DEVKIT_30
#define BOARD_LCD_PIN_BL    GPIO_NUM_17 // screen BLK, high = on
#else
#define BOARD_LCD_PIN_BL    GPIO_NUM_32 // screen BLK, high = on
#endif

// The shot counter's gyro board on I2C (imu.h): an MPU-9250, 6500 or
// 9255 board, or an MPU-6050. ADO to GND (address 0x68), NCS to 3.3 V, FSYNC to
// GND. GPIO 21 and 22, the usual I2C pins, already drive the screen.
#if CONFIG_ESPER_BOARD_DEVKIT_30
// On a breadboard only the 30-pin board's top row is free. GPIO 5 and 15 are
// boot pins, but they rest high (pulled up), just as I2C lines do.
#define BOARD_PIN_IMU_SDA   GPIO_NUM_5
#define BOARD_PIN_IMU_SCL   GPIO_NUM_15
#else
#define BOARD_PIN_IMU_SDA   GPIO_NUM_16
#define BOARD_PIN_IMU_SCL   GPIO_NUM_17
#endif
#endif

// Portrait, with the screen's pins along the bottom edge.
#define BOARD_LCD_WIDTH     170
#define BOARD_LCD_HEIGHT    320
#define BOARD_LCD_SWAP_XY   false
// The ST7789 has memory for 240 columns. This 170-pixel panel shows the
// middle 170, so drawing starts 35 columns in.
#define BOARD_LCD_GAP_X     35
#define BOARD_LCD_GAP_Y     0
#define board_lcd_new_panel esp_lcd_new_panel_st7789
