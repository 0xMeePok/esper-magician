// Runs the guessing game (guess_core.c) on a computer for the website's tests.
//
//   guess_host PAYLOAD OUT.raw SEED STEP...
//
// Each STEP is "t<ms>:<facing>[,<tilt>]" (the game moves on to that time, the
// screen facing that many degrees up or down, "n" for no reading, and tilted
// that many degrees, + right side lower), or "f<ms>" (draw the whole picture at that time, 320 x 170
// little-endian RGB565, and add it to OUT.raw). Prints the end state as JSON.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "guess_core.h"

int main(int argc, char **argv)
{
    if (argc < 4) {
        fprintf(stderr, "usage: guess_host PAYLOAD OUT.raw SEED STEP...\n");
        return 2;
    }
    static uint8_t payload[GUESS_MAX_BYTES + 1];
    FILE *in = fopen(argv[1], "rb");
    if (!in) {
        return 1;
    }
    size_t len = fread(payload, 1, sizeof(payload), in);
    fclose(in);
    static guess_deck_t deck;
    if (!guess_parse(payload, len, &deck)) {
        printf("null\n");
        return 0;
    }
    FILE *out = fopen(argv[2], "wb");
    if (!out) {
        return 1;
    }
    static guess_t g;
    guess_init(&g, &deck, (uint32_t)strtoul(argv[3], NULL, 10));
    static uint16_t frame[GUESS_W * GUESS_H];
    for (int i = 4; i < argc; i++) {
        const char *step = argv[i];
        uint32_t at = (uint32_t)strtoul(step + 1, NULL, 10);
        switch (step[0]) {
        case 't': {
            const char *colon = strchr(step, ':');
            const char *comma = strchr(step, ',');
            int facing = !colon || colon[1] == 'n' ? GUESS_NO_FACING : atoi(colon + 1);
            guess_tick(&g, at, facing, comma ? atoi(comma + 1) : 0);
            break;
        }
        case 'f':
            guess_render(&g, at, 0, GUESS_H, frame, GUESS_W, 1);
            for (int k = 0; k < GUESS_W * GUESS_H; k++) {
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
    printf("{\"phase\":%d,\"pick\":%d,\"word\":%d,\"got\":%d,\"passed\":%d,\"dealt\":%d,\"rng\":%u,\"key\":%u}\n", (int)g.phase,
           g.pick, g.word, g.got_n, g.passed_n, g.dealt, (unsigned)g.rng, (unsigned)guess_key(&g, 0));
    return 0;
}
