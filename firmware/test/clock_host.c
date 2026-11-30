// Runs the digital clock (clock_core.c) on a computer for the website's tests.
//
//   clock_host OUT.raw LOCAL_SECONDS TWELVE DOTS [LOCAL_SECONDS TWELVE DOTS]...
//
// For each group draws the whole screen (in 80-row bands, as the player does)
// and adds it to OUT.raw as little-endian RGB565. LOCAL_SECONDS of -1 draws
// the clock before it knows the time. Prints each face as JSON, one per line.
#include <stdio.h>
#include <stdlib.h>
#include "clock_core.h"

int main(int argc, char **argv)
{
    if (argc < 5 || (argc - 2) % 3 != 0) {
        fprintf(stderr, "usage: clock_host OUT.raw LOCAL_SECONDS TWELVE DOTS ...\n");
        return 2;
    }
    FILE *out = fopen(argv[1], "wb");
    if (!out) {
        return 1;
    }
    static uint16_t band[80 * CLOCK_W];
    for (int i = 2; i + 2 < argc; i += 3) {
        long long local = strtoll(argv[i], NULL, 10);
        clock_face_t f = {0};
        if (local >= 0) {
            clock_face_at(local, atoi(argv[i + 1]) != 0, &f);
        }
        for (int y = 0; y < CLOCK_H; y += 80) {
            clock_render(&f, atoi(argv[i + 2]) != 0, y, 80, band);
            for (int k = 0; k < 80 * CLOCK_W; k++) {
                fputc(band[k] & 0xFF, out);
                fputc(band[k] >> 8, out);
            }
        }
        printf("{\"known\":%s,\"hour\":%d,\"minute\":%d,\"second\":%d,\"weekday\":%d,\"day\":%d,\"month\":%d}\n",
               f.known ? "true" : "false", f.hour, f.minute, f.second, f.weekday, f.day, f.month);
    }
    fclose(out);
    return 0;
}
