// Spin the Bottle, for the screen lying flat on the table among your friends.
// A pixel bottle spins and slows to a stop pointing at someone; then it asks
// "truth or dare?" and deals one from the lists sent with it. Give the screen
// a quick twist on the table (the gyro board) to spin it, and tip it left for a
// truth or right for a dare; the website can do both too ("bottle spin",
// "bottle truth", "bottle dare", serial_cmd.h).
//
// Plain C with whole-number maths only and no ESP-IDF headers, so the tests can
// run it on a computer and the website's copy (src/bottle/bottleCore.ts) draws
// exactly the same pixels. Keep the two in step.
//
// The game's payload in the media partition (kind 8, media_format.h):
//   0x00  char     magic[4]  "BOTL"
//   0x04  uint16_t version   1
//   0x06  uint8_t  truths    0..BOTTLE_MAX_PROMPTS
//   0x07  uint8_t  dares     0..BOTTLE_MAX_PROMPTS
//   0x08  each truth, then each dare: uint8_t length (1..BOTTLE_MAX_PROMPT) and
//         its letters: capitals, digits, spaces and the marks in BOTTLE_MARKS
// With no truths and no dares it's just the bottle.
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// The picture, as the screen stands (portrait).
#define BOTTLE_W 170
#define BOTTLE_H 320

#define BOTTLE_MAX_PROMPTS 120 // truths, and dares
#define BOTTLE_MAX_PROMPT 90   // letters in one
#define BOTTLE_MAX_BYTES (8 + 2 * BOTTLE_MAX_PROMPTS * (1 + BOTTLE_MAX_PROMPT))
#define BOTTLE_MARKS "!'&?,.:-+/()\""
#define BOTTLE_NO_READING 100000 // no reading from the gyro

#define BOTTLE_TURN 4096        // angle units in a whole turn; 0 points up, clockwise
#define BOTTLE_FRICTION 2600    // how fast a spin slows, in angle units a second, a second
#define BOTTLE_TWIST_DPS 150    // turned this fast on the table (degrees a second) spins it
#define BOTTLE_STILL_DPS 60     // and it has to slow under this before another twist counts
#define BOTTLE_TILT_DEG 30      // tipped this far left or right picks truth or dare
#define BOTTLE_LEVEL_DEG 15     // after lying within this of level
#define BOTTLE_GESTURE_MS 150   // tipped this long
#define BOTTLE_POINT_MS 1500    // it points this long before asking

typedef struct {
    const uint8_t *data; // the payload, kept by the caller while the game runs
    int truths, dares;
    uint16_t truth_at[BOTTLE_MAX_PROMPTS]; // where each one's length byte is
    uint16_t dare_at[BOTTLE_MAX_PROMPTS];
} bottle_deck_t;

// Reads a payload into `deck`, which points into it. False if it isn't one.
bool bottle_parse(const uint8_t *payload, size_t len, bottle_deck_t *deck);

typedef enum {
    BOTTLE_READY,  // the bottle, waiting for a spin
    BOTTLE_SPIN,   // spinning, slowing down
    BOTTLE_POINT,  // stopped: its cap flashes at whoever it points to
    BOTTLE_CHOOSE, // truth or dare?
    BOTTLE_TRUTH,  // a truth
    BOTTLE_DARE,   // a dare
} bottle_phase_t;

typedef struct {
    const bottle_deck_t *deck;
    bottle_phase_t phase;
    uint32_t since;   // when this phase began (ms)
    int from;         // where it pointed when the spin began, 0..BOTTLE_TURN-1
    int speed;        // how fast it began, angle units a second
    int dir;          // 1 clockwise, -1 the other way
    int angle;        // where it points, once it stops
    int prompt;       // the truth or dare showing
    uint8_t truth_order[BOTTLE_MAX_PROMPTS], dare_order[BOTTLE_MAX_PROMPTS];
    int truth_dealt, dare_dealt; // how many of each have been shown since the last shuffle
    int spins;
    int held;         // how it's tipped: 0 level or between, 1 left, 2 right
    uint32_t held_since;
    bool level;       // has lain level since it asked
    bool still;       // has stopped twisting since the last spin
    bool gyro;        // a reading has come from the gyro
    uint32_t rng;
} bottle_t;

void bottle_init(bottle_t *b, const bottle_deck_t *deck, uint32_t seed);

// Moves the game on to `now_ms`. `spin_dps` is how fast the screen is turning
// on the table (degrees a second, + anticlockwise seen from above, as the gyro
// says), or BOTTLE_NO_READING; `tilt` how far it's tipped in degrees, + its
// right side lower.
void bottle_tick(bottle_t *b, uint32_t now_ms, int spin_dps, int tilt);

// Spins it (unless it's spinning): `power` 0..100, `dir` 1 clockwise, -1 the
// other way, 0 either. From the website: bottle_spin(b, now, 50, 0).
void bottle_spin(bottle_t *b, uint32_t now_ms, int power, int dir);

// Truth (false) or dare (true), when it asks; from the website.
void bottle_choose(bottle_t *b, uint32_t now_ms, bool dare);

// Where it points at `now_ms`, 0..BOTTLE_TURN-1 (0 up, clockwise).
int bottle_angle(const bottle_t *b, uint32_t now_ms);

// The truth or dare showing: its letters and length, or NULL.
const uint8_t *bottle_prompt(const bottle_t *b, int *len);

// Changes whenever the picture does: draw again only then.
uint32_t bottle_key(const bottle_t *b, uint32_t now_ms);

// Draws rows y0..y0+rows-1 of the picture (BOTTLE_W a row) into `out`.
void bottle_render(const bottle_t *b, uint32_t now_ms, int y0, int rows, uint16_t *out);
