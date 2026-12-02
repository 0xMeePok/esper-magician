// See imu_core.h.
#include "imu_core.h"
#include <math.h>

#define PI_F 3.14159265f

void imu_unpack(const uint8_t r[IMU_REGS], imu_sample_t *out)
{
    for (int k = 0; k < 3; k++) {
        out->accel[k] = (int16_t)((r[2 * k] << 8) | r[2 * k + 1]);
        out->gyro[k] = (int16_t)((r[8 + 2 * k] << 8) | r[9 + 2 * k]);
    }
    out->temp = (int16_t)((r[6] << 8) | r[7]);
}

// The picture's right in the chip's axes, for each of the shot counter's turns.
static const int8_t RIGHT[4][3] = {
    {0, -1, 0}, // upright: the screen's right, away from VCC
    {-1, 0, 0}, // sideways with the screen's pins on the right: towards the pins
    {0, 1, 0},  // upside down
    {1, 0, 0},  // sideways with the pins on the left
};

static float length(const float v[3])
{
    return sqrtf(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
}

// How far the picture's right dips below level, as a sine: standing still the
// accelerometer reads straight up, so the right dips when it points away from up.
static float dip(const float v[3], float len, const int8_t right[3])
{
    return -(v[0] * right[0] + v[1] * right[1] + v[2] * right[2]) / len;
}

bool imu_tilt(const int16_t accel[3], const int32_t up[3], int turn, imu_tilt_t *out)
{
    float a[3] = {accel[0], accel[1], accel[2]};
    float u[3] = {(float)up[0], (float)up[1], (float)up[2]};
    float la = length(a), lu = length(u);
    // Under a quarter of a g it's falling (or nothing was read); near the 2 g
    // the chip can measure, it's being shaken, or the reading is garbled.
    if (la < IMU_ONE_G / 4 || la > IMU_ONE_G * 19 / 10 || lu < IMU_ONE_G / 4) {
        return false;
    }
    float c = (a[0] * u[0] + a[1] * u[1] + a[2] * u[2]) / (la * lu);
    c = c > 1 ? 1 : c < -1 ? -1 : c;
    out->angle = (int)lroundf(acosf(c) * 180 / PI_F);
    // Measured from how it stands upright, so upright never leans.
    const int8_t *right = RIGHT[turn & 3];
    float s = dip(a, la, right) - dip(u, lu, right);
    long lean = lroundf(s / sinf(IMU_TIP_DEG * PI_F / 180) * IMU_FULL_LEAN);
    out->lean = lean > IMU_FULL_LEAN ? IMU_FULL_LEAN : lean < -IMU_FULL_LEAN ? -IMU_FULL_LEAN : (int)lean;
    return true;
}

bool imu_tipped(int angle, bool was_tipped)
{
    return was_tipped ? angle > IMU_UPRIGHT_DEG : angle >= IMU_TIP_DEG;
}

const char *imu_chip_name(uint8_t who_am_i)
{
    switch (who_am_i) {
    case 0x68:
        return "MPU-6050";
    case 0x70:
        return "MPU-6500";
    case 0x71:
        return "MPU-9250";
    case 0x73:
        return "MPU-9255";
    default:
        return "MPU (unknown kind)";
    }
}
