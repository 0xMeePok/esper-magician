// The shot counter: a pixel-art drink and the count over a glass of it that
// sloshes, crashes to one side on every tilt and splashes, and a "groggy"
// wobble that gets stronger as the count goes up. Beer, tequila, cognac or a
// blue cocktail, with the screen standing upright, sideways or upside down.
//
// Plain C with whole-number maths only and no ESP-IDF headers, so the tests can
// run it on a computer and the website's preview (src/shots/shotsCore.ts) can
// draw exactly the same pixels. Keep the two in step.
//
// The shot counter's payload in the media partition (kind 4, media_format.h):
//   0x00  char     magic[4]  "SHOT"
//   0x04  uint16_t version   1
//   0x06  uint16_t count     the count to start from, 0..999
//   0x08  uint32_t sent      when the website sent it (seconds), so every send
//                            is new and starts from its own count
//   0x0C  uint8_t  drink     0 beer, 1 tequila, 2 cognac, 3 blue cocktail
//   0x0D  uint8_t  turn      how the screen stands, in quarter turns: 0 upright,
//                            1 sideways with its pins on the right, 2 upside
//                            down, 3 sideways with its pins on the left
//   0x0E  uint8_t  place     where it goes, which says which tilts count as a shot
//                            (imu_core.h): 0 lying flat, 1 on your forehead,
//                            2 on the left side of your head, 3 on the right
//   0x0F  uint8_t  zero
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// The screen itself, upright with its pins along the bottom.
#define SHOTS_SCREEN_W 170
#define SHOTS_SCREEN_H 320

#define SHOTS_MAX 999
#define SHOTS_DRINKS 4
#define SHOTS_PLACES 4
#define SHOTS_PAYLOAD_BYTES 16
#define SHOTS_STEP_MS 16   // the liquid moves in steps this long
#define SHOTS_FLASH_MS 900 // how long a new count flashes
#define SHOTS_MAX_COLS 160 // the liquid's surface, 2 pixels per column
#define SHOTS_DROPS 16
#define SHOTS_BUBBLES 10
// The wobble reads up to this many rows above and below the rows it draws.
#define SHOTS_MARGIN 20

// Positions and speeds are in 1/256 pixel.
typedef struct {
    int32_t x, y, vx, vy;
    bool alive;
} shots_drop_t;

typedef struct {
    int32_t x, y, vy;
} shots_bubble_t;

typedef struct {
    int32_t h[SHOTS_MAX_COLS]; // surface height above where it rests
    int32_t v[SHOTS_MAX_COLS];
    shots_drop_t drops[SHOTS_DROPS];
    shots_bubble_t bubbles[SHOTS_BUBBLES];
    uint32_t rng;
    uint32_t steps;
    uint32_t t_ms;        // how far the liquid has got
    int tilt;             // while tipped, the way it threw the liquid: -1 left, 1 right, and with
                          // a gyro 2 towards the top (as if drinking it), -2 the bottom; 0 upright
    int count;
    uint32_t flash_until; // the count flashes while t_ms is before this
    int drink;
    int turn;
    int32_t rock;         // the gentle lean it rocks with between tips
    // From a gyro (shots_set_lean); all 0 without one.
    int32_t lean;         // the slope the surface settles at: tan x 256, + when the right side is lower
    int32_t rise;         // how far the picture's top has dipped: tan x 256, + when it's lower
    int32_t shift;        // how far the level has risen up the glass (1/256 px), and how fast
    int32_t shift_v;
    bool gyro;            // a gyro has said: the liquid follows it
} shots_t;

// The count a payload starts from (and its drink, turn and place), or -1 if it
// isn't a shot counter.
int shots_parse(const uint8_t *payload, size_t len, int *drink, int *turn, int *place);
void shots_pack(int count, int drink, int turn, int place, uint8_t out[SHOTS_PAYLOAD_BYTES]);

void shots_init(shots_t *s, int count, uint32_t seed, int drink, int turn);

// Another drink, or another way up. Turning between upright and sideways pours
// the liquid afresh, since the glass changes shape.
void shots_set_look(shots_t *s, int drink, int turn);

// The picture as it stands: 170 x 320 upright or upside down, 320 x 170 sideways.
int shots_width(const shots_t *s);
int shots_height(const shots_t *s);

// 0 normal (0-2), 1 groggy (3-5), 2 stronger (6-7), 3 the most (8 and up).
int shots_level(int count);

// Moves the liquid on to `t_ms` (since shots_init), a step at a time.
void shots_advance(shots_t *s, uint32_t t_ms);

// Tipped (true), as the gyro counts one or the website's preview button does,
// or back upright (false). Tipping counts one, flashes the number and throws
// the liquid: with a gyro (shots_set_lean) the way it was tipped (to a side,
// towards the top or towards the bottom), otherwise to either side. True when
// it counted.
bool shots_set_tilt(shots_t *s, bool tilted);

// From a gyro, every frame. `lean`: the slope across the picture the liquid's
// surface settles at, so it stays level as the screen leans (tan of the angle
// x 256, -512..512, + when the right side is lower). `rise`: the same for the
// picture's top (+ when it's lower): the level rises up the glass, as when
// drinking from it. From the first call the liquid follows the gyro.
void shots_set_lean(shots_t *s, int lean, int rise);

// Sets the count (kept to 0..999) and flashes it.
void shots_set_count(shots_t *s, int count);

// How many rows of the picture the player draws at a time: 80 upright, 40
// sideways (where a row is nearly twice as long).
int shots_band_rows(const shots_t *s);

// Draws rows y0..y0+rows-1 of the picture as it stands. Pixel (x, row r) goes
// to out[r * row_step + x * x_step], so a band can land on the screen turned
// any way (see shots_place). `scratch` holds (rows + 2 * SHOTS_MARGIN) rows of
// shots_width() pixels.
void shots_render(const shots_t *s, int y0, int rows, uint16_t *out, int row_step, int x_step,
                  uint16_t *scratch);

// Where rows y0..y0+rows-1 of the picture land on the screen: the rectangle
// (x, y, w, h), and how to lay them out in a buffer sent as that rectangle:
// pass buffer + start, row_step and x_step to shots_render.
typedef struct {
    int x, y, w, h;
    int start, row_step, x_step;
} shots_place_t;

shots_place_t shots_place(const shots_t *s, int y0, int rows);
