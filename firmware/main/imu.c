// See imu.h. The register numbers are the same on all four chips.
//
// Only the main loop talks to the chip (imu_poll), between frames: while a frame
// goes out, the screen's 40 MHz lines disturb the gyro's on a breadboard, and
// reads fail or come back as nonsense. Everything else (the shot counter, the
// "imu ..." commands) uses the latest reading it kept.
#include "imu.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "board.h"
#include "driver/i2c_master.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs.h"

static const char *TAG = "imu";

#define REG_SMPLRT_DIV 0x19
#define REG_CONFIG 0x1A
#define REG_GYRO_CONFIG 0x1B
#define REG_ACCEL_CONFIG 0x1C
#define REG_ACCEL_CONFIG2 0x1D // not on the MPU-6050
#define REG_ACCEL_XOUT_H 0x3B
#define REG_PWR_MGMT_1 0x6B
#define REG_WHO_AM_I 0x75
#define WHO_MPU6050 0x68

#define TIMEOUT_MS 20
#define READ_MS 15          // imu_poll reads it at most this often (it makes 100 a second)
#define STALE_MS 250        // a reading older than this means it stopped answering
#define UPRIGHT_READINGS 16 // averaged for "imu upright", over about half a second

static i2c_master_bus_handle_t s_bus;
static i2c_master_dev_handle_t s_dev;
static uint8_t s_addr;
static uint8_t s_who;

// What the accelerometer reads standing upright: lying flat, chip up, until set.
static const int32_t FLAT[3] = {0, 0, IMU_ONE_G};
static int32_t s_up[3] = {0, 0, IMU_ONE_G};
// The latest reading, and when it came (0: none yet).
static imu_sample_t s_latest;
static int64_t s_latest_us;
static portMUX_TYPE s_lock = portMUX_INITIALIZER_UNLOCKED; // s_up and the latest reading

static esp_err_t write_reg(uint8_t reg, uint8_t value)
{
    uint8_t data[2] = {reg, value};
    return i2c_master_transmit(s_dev, data, sizeof(data), TIMEOUT_MS);
}

static esp_err_t read_regs(uint8_t reg, uint8_t *out, size_t len)
{
    return i2c_master_transmit_receive(s_dev, &reg, 1, out, len, TIMEOUT_MS);
}

static void set_up(const int32_t up[3])
{
    taskENTER_CRITICAL(&s_lock);
    memcpy(s_up, up, sizeof(s_up));
    taskEXIT_CRITICAL(&s_lock);
}

static void get_up(int32_t up[3])
{
    taskENTER_CRITICAL(&s_lock);
    memcpy(up, s_up, sizeof(s_up));
    taskEXIT_CRITICAL(&s_lock);
}

static void load_up(void)
{
    nvs_handle_t nvs;
    if (nvs_open("imu", NVS_READONLY, &nvs) != ESP_OK) {
        return;
    }
    int32_t up[3];
    size_t len = sizeof(up);
    if (nvs_get_blob(nvs, "up", up, &len) == ESP_OK && len == sizeof(up)) {
        set_up(up);
    }
    nvs_close(nvs);
}

static void save_up(const int32_t up[3])
{
    set_up(up);
    nvs_handle_t nvs;
    if (nvs_open("imu", NVS_READWRITE, &nvs) != ESP_OK) {
        return;
    }
    nvs_set_blob(nvs, "up", up, 3 * sizeof(int32_t));
    nvs_commit(nvs);
    nvs_close(nvs);
}

static void give_up(void)
{
    if (s_dev) {
        i2c_master_bus_rm_device(s_dev);
    }
    if (s_bus) {
        i2c_del_master_bus(s_bus); // leaves the pins free
    }
    s_dev = NULL;
    s_bus = NULL;
    s_addr = 0;
}

static void keep(const uint8_t regs[IMU_REGS])
{
    imu_sample_t s;
    imu_unpack(regs, &s);
    int64_t now = esp_timer_get_time();
    taskENTER_CRITICAL(&s_lock);
    s_latest = s;
    s_latest_us = now;
    taskEXIT_CRITICAL(&s_lock);
}

void imu_poll(void)
{
    if (!s_dev) {
        return;
    }
    taskENTER_CRITICAL(&s_lock);
    int64_t at = s_latest_us;
    taskEXIT_CRITICAL(&s_lock);
    if (at && esp_timer_get_time() - at < READ_MS * 1000LL) {
        return; // fresh enough
    }
    uint8_t regs[IMU_REGS];
    if (read_regs(REG_ACCEL_XOUT_H, regs, sizeof(regs)) == ESP_OK) {
        keep(regs);
    }
}

bool imu_start(void)
{
    i2c_master_bus_config_t bus = {
        .i2c_port = -1,
        .sda_io_num = BOARD_PIN_IMU_SDA,
        .scl_io_num = BOARD_PIN_IMU_SCL,
        .clk_source = I2C_CLK_SRC_DEFAULT,
        .glitch_ignore_cnt = 7,
        .flags.enable_internal_pullup = true, // the board has its own too
    };
    // The driver logs every failed try, and warns that its own pins are taken
    // each time it sets them up again (as resetting the bus does). This file
    // says itself, once and in words, when the board stops answering.
    esp_log_level_set("i2c.common", ESP_LOG_NONE);
    esp_log_level_set("i2c.master", ESP_LOG_NONE);
    if (i2c_new_master_bus(&bus, &s_bus) != ESP_OK) {
        ESP_LOGW(TAG, "couldn't start I2C on GPIO %d and %d", BOARD_PIN_IMU_SDA, BOARD_PIN_IMU_SCL);
        s_bus = NULL;
        return false;
    }
    // A chip stopped half way through a reading (this board restarted) can
    // hold SDA low: clock it free first.
    i2c_master_bus_reset(s_bus);
    // ADO to GND (as wired) is 0x68; to 3.3 V, 0x69.
    for (uint8_t addr = 0x68; addr <= 0x69 && !s_addr; addr++) {
        if (i2c_master_probe(s_bus, addr, TIMEOUT_MS) == ESP_OK) {
            s_addr = addr;
        }
    }
    if (!s_addr) {
        ESP_LOGI(TAG, "no gyro board on SDA GPIO %d, SCL GPIO %d: the shot counter uses the tilt switch",
                 BOARD_PIN_IMU_SDA, BOARD_PIN_IMU_SCL);
        give_up();
        return false;
    }
    i2c_device_config_t dev = {
        .dev_addr_length = I2C_ADDR_BIT_LEN_7,
        .device_address = s_addr,
        .scl_speed_hz = 400000,
    };
    if (i2c_master_bus_add_device(s_bus, &dev, &s_dev) != ESP_OK) {
        s_dev = NULL;
        give_up();
        return false;
    }
    // Start it afresh, wake it on its own clock, then: 100 readings a second,
    // smoothed to about 10 Hz (a tip, not every jolt), gyro to +-500 deg/s,
    // accelerometer to +-2 g.
    esp_err_t err = write_reg(REG_PWR_MGMT_1, 0x80);
    vTaskDelay(pdMS_TO_TICKS(100));
    if (err == ESP_OK) {
        err = read_regs(REG_WHO_AM_I, &s_who, 1);
    }
    const uint8_t setup[][2] = {
        {REG_PWR_MGMT_1, 0x01},
        {REG_SMPLRT_DIV, 9},
        {REG_CONFIG, 0x05},
        {REG_GYRO_CONFIG, 0x08},
        {REG_ACCEL_CONFIG, 0x00},
        {REG_ACCEL_CONFIG2, 0x05},
    };
    for (size_t k = 0; k < sizeof(setup) / sizeof(setup[0]) && err == ESP_OK; k++) {
        if (setup[k][0] == REG_ACCEL_CONFIG2 && s_who == WHO_MPU6050) {
            continue; // the 6050 smooths both with REG_CONFIG
        }
        err = write_reg(setup[k][0], setup[k][1]);
    }
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "gyro board at 0x%02X didn't take its settings (%s)", s_addr, esp_err_to_name(err));
        give_up();
        return false;
    }
    vTaskDelay(pdMS_TO_TICKS(30)); // the first smoothed readings
    // The first reading now, so the shot counter starts from it.
    uint8_t regs[IMU_REGS];
    if (read_regs(REG_ACCEL_XOUT_H, regs, sizeof(regs)) != ESP_OK) {
        ESP_LOGW(TAG, "gyro board at 0x%02X found, but couldn't read it", s_addr);
        give_up();
        return false;
    }
    keep(regs);
    load_up();
    ESP_LOGI(TAG, "gyro board: %s (WHO_AM_I 0x%02X) at 0x%02X on SDA GPIO %d, SCL GPIO %d", imu_chip_name(s_who), s_who,
             s_addr, BOARD_PIN_IMU_SDA, BOARD_PIN_IMU_SCL);
    return true;
}

bool imu_ready(void)
{
    return s_dev != NULL;
}

bool imu_read(imu_sample_t *out)
{
    if (!s_dev) {
        return false;
    }
    int64_t now = esp_timer_get_time();
    taskENTER_CRITICAL(&s_lock);
    *out = s_latest;
    int64_t at = s_latest_us;
    taskEXIT_CRITICAL(&s_lock);
    return at && now - at < STALE_MS * 1000LL;
}

bool imu_tilt_now(int turn, imu_tilt_t *out)
{
    imu_sample_t s;
    int32_t up[3];
    get_up(up);
    return imu_read(&s) && imu_tilt(s.accel, up, turn, out);
}

// "-0.25": hundredths, from counts where `one` is 1.
static const char *hundredths(char *buf, size_t size, int32_t counts, int32_t one)
{
    int32_t v = (int32_t)(((int64_t)counts * 100 + (counts < 0 ? -one / 2 : one / 2)) / one);
    snprintf(buf, size, "%s%ld.%02ld", v < 0 ? "-" : "", (long)(labs(v) / 100), (long)(labs(v) % 100));
    return buf;
}

static void report(void)
{
    imu_sample_t s;
    imu_tilt_t t;
    int32_t up[3];
    get_up(up);
    if (!imu_read(&s)) {
        ESP_LOGW(TAG, "the gyro board at 0x%02X didn't answer: check its wires", s_addr);
        return;
    }
    char ax[12], ay[12], az[12];
    ESP_LOGI(TAG, "%s at 0x%02X: accel x %s, y %s, z %s g; turning x %d, y %d, z %d deg/s", imu_chip_name(s_who), s_addr,
             hundredths(ax, sizeof(ax), s.accel[0], IMU_ONE_G), hundredths(ay, sizeof(ay), s.accel[1], IMU_ONE_G),
             hundredths(az, sizeof(az), s.accel[2], IMU_ONE_G), s.gyro[0] * 10 / IMU_TENTH_DPS,
             s.gyro[1] * 10 / IMU_TENTH_DPS, s.gyro[2] * 10 / IMU_TENTH_DPS);
    if (imu_tilt(s.accel, up, 0, &t)) {
        ESP_LOGI(TAG, "%d deg from upright (%s): %s", t.angle, t.angle >= IMU_TIP_DEG ? "a tip" : "not a tip",
                 t.lean > 8 ? "the screen's right side is lower" : t.lean < -8 ? "the screen's left side is lower" : "level side to side");
    }
}

static void set_upright(void)
{
    int64_t sum[3] = {0};
    int got = 0;
    for (int k = 0; k < UPRIGHT_READINGS; k++) {
        imu_sample_t s;
        if (imu_read(&s)) {
            for (int i = 0; i < 3; i++) {
                sum[i] += s.accel[i];
            }
            got++;
        }
        vTaskDelay(pdMS_TO_TICKS(2 * READ_MS)); // the main loop's next reading
    }
    if (!got) {
        ESP_LOGW(TAG, "the gyro board didn't answer: upright unchanged");
        return;
    }
    int32_t up[3] = {(int32_t)(sum[0] / got), (int32_t)(sum[1] / got), (int32_t)(sum[2] / got)};
    imu_tilt_t check;
    if (!imu_tilt((int16_t[3]){(int16_t)up[0], (int16_t)up[1], (int16_t)up[2]}, FLAT, 0, &check)) {
        ESP_LOGW(TAG, "that reading is no use (moving?): upright unchanged");
        return;
    }
    save_up(up);
    char x[12], y[12], z[12];
    ESP_LOGI(TAG, "upright is now the way it stands: accel x %s, y %s, z %s g", hundredths(x, sizeof(x), up[0], IMU_ONE_G),
             hundredths(y, sizeof(y), up[1], IMU_ONE_G), hundredths(z, sizeof(z), up[2], IMU_ONE_G));
}

void imu_serial_line(const char *line)
{
    const char *rest = line + 3;
    while (*rest == ' ') {
        rest++;
    }
    if (!imu_ready()) {
        ESP_LOGI(TAG, "no gyro board found at start-up on SDA GPIO %d, SCL GPIO %d", BOARD_PIN_IMU_SDA, BOARD_PIN_IMU_SCL);
        return;
    }
    if (*rest == '?' || *rest == '\0') {
        report();
    } else if (strcmp(rest, "upright") == 0) {
        set_upright();
    } else if (strcmp(rest, "flat") == 0) {
        save_up(FLAT);
        ESP_LOGI(TAG, "upright is now lying flat, chip up");
    }
}
