// Runs Spin the Bottle (bottle_core.c) on a computer for the website's tests.
//
//   bottle_host PAYLOAD OUT.raw SEED STEP...
//
// Each STEP is one of:
//   t<ms>:<dps>[,<tilt>]  the game moves on to that time, the screen turning that
//                         many degrees a second on the table ("n" for no reading)
//                         and tipped that many degrees (+ right side lower)
//   s<ms>:<power>,<dir>   spun from the website
//   c<ms>:<0|1>           truth (0) or dare (1) picked on the website
//   f<ms>                 draw the whole picture at that time, 170 x 320
//                         little-endian RGB565, and add it to OUT.raw
// Prints the end state as JSON.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "bottle_core.h"

int main(int argc, char **argv)
{
    if (argc < 4) {
        fprintf(stderr, "usage: bottle_host PAYLOAD OUT.raw SEED STEP...\n");
        return 2;
    }
    static uint8_t payload[BOTTLE_MAX_BYTES + 1];
    FILE *in = fopen(argv[1], "rb");
    if (!in) {
        return 1;
    }
    size_t len = fread(payload, 1, sizeof(payload), in);
    fclose(in);
    static bottle_deck_t deck;
    if (!bottle_parse(payload, len, &deck)) {
        printf("null\n");
        return 0;
    }
    FILE *out = fopen(argv[2], "wb");
    if (!out) {
        return 1;
    }
    static bottle_t b;
    bottle_init(&b, &deck, (uint32_t)strtoul(argv[3], NULL, 10));
    static uint16_t frame[BOTTLE_W * BOTTLE_H];
    uint32_t last = 0;
    for (int i = 4; i < argc; i++) {
        const char *step = argv[i];
        uint32_t at = (uint32_t)strtoul(step + 1, NULL, 10);
        const char *colon = strchr(step, ':');
        const char *comma = strchr(step, ',');
        last = at;
        switch (step[0]) {
        case 't': {
            int dps = !colon || colon[1] == 'n' ? BOTTLE_NO_READING : atoi(colon + 1);
            bottle_tick(&b, at, dps, comma ? atoi(comma + 1) : 0);
            break;
        }
        case 's':
            bottle_spin(&b, at, colon ? atoi(colon + 1) : 50, comma ? atoi(comma + 1) : 0);
            break;
        case 'c':
            bottle_choose(&b, at, colon && colon[1] == '1');
            break;
        case 'f':
            bottle_render(&b, at, 0, BOTTLE_H, frame);
            for (int k = 0; k < BOTTLE_W * BOTTLE_H; k++) {
                fputc(frame[k] & 0xFF, out);
                fputc(frame[k] >> 8, out);
            }
            break;
        default:
            fprintf(stderr, "unknown step %s\n", step);
            return 2;
        }
    }
    fclose(out);
    printf("{\"phase\":%d,\"angle\":%d,\"slice\":%d,\"prompt\":%d,\"spins\":%d,\"truthDealt\":%d,\"dareDealt\":%d,\"gyro\":%d,"
           "\"rng\":%u,\"key\":%u}\n",
           (int)b.phase, bottle_angle(&b, last), bottle_slice(&b, last), b.prompt, b.spins, b.truth_dealt, b.dare_dealt, b.gyro ? 1 : 0,
           (unsigned)b.rng, (unsigned)bottle_key(&b, last));
    return 0;
}
