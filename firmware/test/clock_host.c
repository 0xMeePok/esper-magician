// Runs the digital clock (clock_core.c) on a computer for the website's tests.
//
//   clock_host OUT.raw LOCAL_SECONDS TWELVE DOTS TURN [LOCAL_SECONDS TWELVE DOTS TURN]...
//
// For each group draws the whole screen as the player does: in bands of the
// clock's rows, each turned onto the screen by clock_place. Adds the screen
// (170 x 320, upright) to OUT.raw as little-endian RGB565. LOCAL_SECONDS of -1
// draws the clock before it knows the time. Prints each face as JSON, one per line.
#include <stdio.h>
#include <stdlib.h>
#include "clock_core.h"

#define BAND_PIXELS (80 * CLOCK_W)

int main(int argc, char **argv)
{
    if (argc < 6 || (argc - 2) % 4 != 0) {
        fprintf(stderr, "usage: clock_host OUT.raw LOCAL_SECONDS TWELVE DOTS TURN ...\n");
        return 2;
    }
    FILE *out = fopen(argv[1], "wb");
    if (!out) {
        return 1;
    }
    static uint16_t screen[CLOCK_W * CLOCK_H];
    static uint16_t band[BAND_PIXELS];
    for (int i = 2; i + 3 < argc; i += 4) {
        long long local = strtoll(argv[i], NULL, 10);
        clock_face_t f = {0};
        if (local >= 0) {
            clock_face_at(local, atoi(argv[i + 1]) != 0, &f);
        }
        int dots = atoi(argv[i + 2]) != 0;
        int turn = atoi(argv[i + 3]);
        int per_band = BAND_PIXELS / clock_width(turn);
        for (int y = 0; y < clock_height(turn); y += per_band) {
            int rows = clock_height(turn) - y < per_band ? clock_height(turn) - y : per_band;
            clock_place_t at = clock_place(turn, y, rows);
            clock_render(&f, dots, turn, y, rows, band + at.start, at.row_step, at.x_step);
            // What screen_draw(at.x, at.y, at.w, at.h, band) would put on the screen.
            for (int r = 0; r < at.h; r++) {
                for (int x = 0; x < at.w; x++) {
                    screen[(at.y + r) * CLOCK_W + at.x + x] = band[r * at.w + x];
                }
            }
        }
        for (int k = 0; k < CLOCK_W * CLOCK_H; k++) {
            fputc(screen[k] & 0xFF, out);
            fputc(screen[k] >> 8, out);
        }
        printf("{\"known\":%s,\"hour\":%d,\"minute\":%d,\"second\":%d,\"weekday\":%d,\"day\":%d,\"month\":%d}\n",
               f.known ? "true" : "false", f.hour, f.minute, f.second, f.weekday, f.day, f.month);
    }
    fclose(out);
    return 0;
}
