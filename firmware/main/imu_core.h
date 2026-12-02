// The gyro board (an MPU-9250, 6500, 9255 or 6050 on I2C) worked out into what
// the shot counter needs: how far it's tipped from upright, and which side of
// the picture is lower. Plain C with no ESP-IDF headers, so the tests can run
// it on a computer (firmware/test/imu_host.c).
//
// Axes are the chip's own, printed on the board. Lying chip up beside the
// screen, with its pins along the same edge as the screen's (as in the wiring),
// Z points up out of the chip, X away from the pins (the screen's up) and Y
// towards VCC (the screen's left).
#pragma once

#include <stdbool.h>
#include <stdint.h>

#define IMU_REGS 14         // ACCEL_XOUT_H (0x3B) .. GYRO_ZOUT_L (0x48)
#define IMU_ONE_G 16384     // accelerometer counts per g, at +-2 g
#define IMU_TENTH_DPS 655   // gyro counts per 10 degrees a second, at +-500 deg/s
#define IMU_TIP_DEG 45      // tipped this far from upright counts, like a ball switch
#define IMU_UPRIGHT_DEG 30  // and it has to come back within this before the next
#define IMU_FULL_LEAN 256   // shots_set_lean()'s scale: a tip's worth

typedef struct {
    int16_t accel[3]; // x, y, z: IMU_ONE_G is 1 g
    int16_t temp;
    int16_t gyro[3];  // x, y, z: IMU_TENTH_DPS is 10 degrees a second
} imu_sample_t;

// The 14 registers from ACCEL_XOUT_H, as the chip sends them (big-endian).
void imu_unpack(const uint8_t regs[IMU_REGS], imu_sample_t *out);

typedef struct {
    int angle; // degrees from upright, 0..180
    int lean;  // which side of the picture is lower and how far, for shots_set_lean():
               // -256 (left) .. 256 (right), a full 256 at IMU_TIP_DEG to that side
} imu_tilt_t;

// How `accel` is tilted from `up` (what the accelerometer reads standing
// upright), for the shot counter turned `turn` quarter turns (shots_core.h).
// False when the reading is no use: nothing, falling, or shaken hard.
bool imu_tilt(const int16_t accel[3], const int32_t up[3], int turn, imu_tilt_t *out);

// Tipped, with some give: past IMU_TIP_DEG it's tipped, and stays tipped
// until it's back within IMU_UPRIGHT_DEG.
bool imu_tipped(int angle, bool was_tipped);

// The chip's name from its WHO_AM_I register (0x75).
const char *imu_chip_name(uint8_t who_am_i);
