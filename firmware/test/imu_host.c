// Runs the gyro maths (imu_core.c) on a computer for the website's tests.
//
// Reads lines from stdin and answers each on its own line:
//   tilt AX AY AZ UX UY UZ TURN  -> ANGLE LEAN, or "none"
//   tipped ANGLE WAS             -> 1 or 0
//   unpack B0 .. B13 (hex)       -> AX AY AZ TEMP GX GY GZ
//   name WHO (hex)               -> the chip's name
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "imu_core.h"

int main(void)
{
    char line[256];
    while (fgets(line, sizeof(line), stdin)) {
        char *word = strtok(line, " \n");
        if (!word) {
            continue;
        }
        if (strcmp(word, "tilt") == 0) {
            long v[7];
            for (int k = 0; k < 7; k++) {
                v[k] = strtol(strtok(NULL, " \n"), NULL, 10);
            }
            int16_t accel[3] = {(int16_t)v[0], (int16_t)v[1], (int16_t)v[2]};
            int32_t up[3] = {(int32_t)v[3], (int32_t)v[4], (int32_t)v[5]};
            imu_tilt_t t;
            if (imu_tilt(accel, up, (int)v[6], &t)) {
                printf("%d %d\n", t.angle, t.lean);
            } else {
                printf("none\n");
            }
        } else if (strcmp(word, "tipped") == 0) {
            int angle = atoi(strtok(NULL, " \n"));
            int was = atoi(strtok(NULL, " \n"));
            printf("%d\n", imu_tipped(angle, was) ? 1 : 0);
        } else if (strcmp(word, "unpack") == 0) {
            uint8_t regs[IMU_REGS];
            for (int k = 0; k < IMU_REGS; k++) {
                regs[k] = (uint8_t)strtoul(strtok(NULL, " \n"), NULL, 16);
            }
            imu_sample_t s;
            imu_unpack(regs, &s);
            printf("%d %d %d %d %d %d %d\n", s.accel[0], s.accel[1], s.accel[2], s.temp, s.gyro[0], s.gyro[1], s.gyro[2]);
        } else if (strcmp(word, "name") == 0) {
            printf("%s\n", imu_chip_name((uint8_t)strtoul(strtok(NULL, " \n"), NULL, 16)));
        } else {
            printf("?\n");
        }
    }
    return 0;
}
