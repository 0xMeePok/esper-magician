// Runs the shot counter (shots_core.c) on a computer for the website's tests.
//
//   shots_host OUT.raw COUNT SEED DRINK TURN STEP...
//
// Each STEP is "a<ms>" (move on to that time), "t1" or "t0" (tilt switch
// tipped or upright), "g<lean>,<rise>" (a gyro, as shots_set_lean), "s<n>" (set the
// count), "l<drink><turn>" (another drink or way up), or "f" (draw the whole screen as the player does, band by band
// placed with shots_place, and add it to OUT.raw: 170 x 320 little-endian
// RGB565, the screen's own rows). Prints the end state as JSON.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "shots_core.h"

#define MAX_BAND_PIXELS (80 * SHOTS_SCREEN_W) // the bigger of 80 x 170 and 40 x 320

int main(int argc, char **argv)
{
    if (argc < 6) {
        fprintf(stderr, "usage: shots_host OUT.raw COUNT SEED DRINK TURN STEP...\n");
        return 2;
    }
    FILE *out = fopen(argv[1], "wb");
    if (!out) {
        return 1;
    }
    static shots_t s;
    shots_init(&s, atoi(argv[2]), (uint32_t)strtoul(argv[3], NULL, 10), atoi(argv[4]), atoi(argv[5]));
    static uint16_t band[MAX_BAND_PIXELS];
    static uint16_t scratch[(80 + 2 * SHOTS_MARGIN) * SHOTS_SCREEN_H];
    static uint16_t frame[SHOTS_SCREEN_W * SHOTS_SCREEN_H];
    int counted = 0;
    for (int i = 6; i < argc; i++) {
        const char *step = argv[i];
        switch (step[0]) {
        case 'a':
            shots_advance(&s, (uint32_t)strtoul(step + 1, NULL, 10));
            break;
        case 't':
            counted += shots_set_tilt(&s, step[1] == '1');
            break;
        case 'g': {
            const char *comma = strchr(step, ',');
            shots_set_lean(&s, atoi(step + 1), comma ? atoi(comma + 1) : 0);
            break;
        }
        case 's':
            shots_set_count(&s, atoi(step + 1));
            break;
        case 'l':
            shots_set_look(&s, step[1] - '0', step[2] - '0');
            break;
        case 'f': {
            memset(frame, 0, sizeof(frame));
            int h = shots_height(&s);
            for (int y = 0; y < h; y += shots_band_rows(&s)) {
                int rows = h - y < shots_band_rows(&s) ? h - y : shots_band_rows(&s);
                shots_place_t at = shots_place(&s, y, rows);
                shots_render(&s, y, rows, band + at.start, at.row_step, at.x_step, scratch);
                for (int r = 0; r < at.h; r++) {
                    memcpy(frame + (at.y + r) * SHOTS_SCREEN_W + at.x, band + r * at.w, (size_t)at.w * 2);
                }
            }
            for (int k = 0; k < SHOTS_SCREEN_W * SHOTS_SCREEN_H; k++) {
                fputc(frame[k] & 0xFF, out);
                fputc(frame[k] >> 8, out);
            }
            break;
        }
        default:
            fprintf(stderr, "unknown step %s\n", step);
            return 2;
        }
    }
    fclose(out);
    printf("{\"count\":%d,\"level\":%d,\"t\":%u,\"tilt\":%d,\"counted\":%d,\"rng\":%u,\"drink\":%d,\"turn\":%d}\n",
           s.count, shots_level(s.count), (unsigned)s.t_ms, s.tilt, counted, (unsigned)s.rng, s.drink, s.turn);
    return 0;
}
