// The digital clock: hours over minutes in big digits, a blinking separator,
// the seconds (24-hour) or AM/PM (12-hour), then the day and date.
//
// Plain C with whole-number maths only and no ESP-IDF headers, so the tests can
// run it on a computer and the website's preview (src/clock/clockCore.ts) can
// draw exactly the same pixels. Keep the two in step.
//
// The clock's payload in the media partition (kind 5, media_format.h):
//   0x00  char     magic[4]  "CLOK"
//   0x04  uint16_t version   1
//   0x06  uint8_t  twelve    1: 12-hour with AM/PM, 0: 24-hour with seconds
//   0x07  uint8_t  turn      how the screen stands: 0 upright, 1 sideways with its
//                            pins on the right, 2 upside down, 3 pins on the left
//                            (0 from websites before the choice existed)
//   0x08  int16_t  offset    minutes ahead of UTC when it was sent
//   0x0A  uint16_t zero
//   0x0C  uint32_t sent      when the website sent it (seconds since 1970)
//
// The screen has no clock of its own that survives a power cut, and Wi-Fi is
// off, so the website tells it the time over USB ("time MS OFFSET").
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// The screen, upright. Sideways, the clock is drawn 320 wide and 170 tall and
// turned onto it (clock_place).
#define CLOCK_W 170
#define CLOCK_H 320
#define CLOCK_PAYLOAD_BYTES 16

typedef struct {
    bool known;   // false until the website has told it the time
    bool twelve;  // 12-hour with AM/PM
    int hour;     // 0..23
    int minute;
    int second;
    int weekday;  // 0 Sunday .. 6 Saturday
    int day;      // 1..31
    int month;    // 0 January .. 11 December
} clock_face_t;

// The clock as the person reads it, turned the way the screen stands: 170 x 320
// upright or upside down (turns 0 and 2), 320 x 170 sideways (1 and 3).
int clock_width(int turn);
int clock_height(int turn);

// The parts of the clock that change on their own, in its rows [top, bottom).
typedef enum { CLOCK_HOURS, CLOCK_DOTS, CLOCK_MINUTES, CLOCK_DETAIL, CLOCK_DATE, CLOCK_PARTS } clock_part_t;
void clock_part_rows(int turn, clock_part_t part, int *top, int *bottom);

// 1 for 12-hour, 0 for 24-hour, or -1 if it isn't a clock. `turn` gets 0..3.
int clock_parse(const uint8_t *payload, size_t len, int *offset_min, int *turn);
void clock_pack(bool twelve, int turn, int offset_min, uint32_t sent, uint8_t out[CLOCK_PAYLOAD_BYTES]);

// The face at `local_s`: seconds since 1970 in local time (UTC plus the offset).
void clock_face_at(int64_t local_s, bool twelve, clock_face_t *f);

// Draws the clock's rows y0..y0+rows-1, putting pixel (x, r) of the band at
// out[r * row_step + x * x_step], so a band can land on the screen turned any
// way (see clock_place). `dots` is the blinking separator.
void clock_render(const clock_face_t *f, bool dots, int turn, int y0, int rows, uint16_t *out, int row_step, int x_step);

// Where the clock's rows y0..y0+rows-1 land on the screen: the rectangle
// (x, y, w, h), and how to lay them out in a buffer sent as that rectangle:
// pass buffer + start, row_step and x_step to clock_render.
typedef struct {
    int x, y, w, h;
    int start, row_step, x_step;
} clock_place_t;
clock_place_t clock_place(int turn, int y0, int rows);
