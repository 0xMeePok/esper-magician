// Spin the Bottle, for the screen lying flat on the table among your friends.
// A pixel bottle spins and slows to a stop pointing at someone; then it asks
// "truth or dare?" and deals one from the lists sent with it. Give the screen
// a quick twist on the table (the gyro board) to spin it; then whoever it
// points to lifts it and tilts it towards them for a truth, or away from them
// (its top edge down) for a dare. The website can do both too ("bottle spin",
// "bottle truth", "bottle dare", serial_cmd.h). The table can be cut into
// 2..20 slices, one for each player, each with a name: the slice it stops on
// lights up and its name shows.
//
// Plain C with whole-number maths only and no ESP-IDF headers, so the tests can
// run it on a computer and the website's copy (src/bottle/bottleCore.ts) draws
// exactly the same pixels. Keep the two in step.
//
// The game's payload in the media partition (kind 8, media_format.h):
//   0x00  char     magic[4]  "BOTL"
//   0x04  uint16_t version   2 (1 is the same with no slices byte or names)
//   0x06  uint8_t  truths    0..BOTTLE_MAX_PROMPTS
//   0x07  uint8_t  dares     0..BOTTLE_MAX_PROMPTS
//   0x08  uint8_t  slices    0 (a plain table) or BOTTLE_MIN_SLICES..BOTTLE_MAX_SLICES
//   0x09  each slice's name, clockwise from the top: uint8_t length
//         (0..BOTTLE_MAX_NAME; 0 shows its number) and its letters
//   then  each truth, then each dare: uint8_t length (1..BOTTLE_MAX_PROMPT) and
//         its letters
// Names and prompts are capitals, digits, spaces and the marks in BOTTLE_MARKS.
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
#define BOTTLE_MIN_SLICES 2
#define BOTTLE_MAX_SLICES 20
#define BOTTLE_MAX_NAME 12
#define BOTTLE_MAX_BYTES \
    (9 + BOTTLE_MAX_SLICES * (1 + BOTTLE_MAX_NAME) + 2 * BOTTLE_MAX_PROMPTS * (1 + BOTTLE_MAX_PROMPT))
#define BOTTLE_CELL 5 // the table and the bottle are drawn in blocks this big
#define BOTTLE_CELLS_X (BOTTLE_W / BOTTLE_CELL)
#define BOTTLE_CELLS_Y (BOTTLE_H / BOTTLE_CELL)
#define BOTTLE_MARKS "!'&?,.:-+/()\""
#define BOTTLE_NO_READING 100000 // no reading from the gyro

#define BOTTLE_TURN 4096        // angle units in a whole turn; 0 points up, clockwise
#define BOTTLE_FRICTION 2600    // how fast a spin slows, in angle units a second, a second
#define BOTTLE_TWIST_DPS 150    // turned this fast on the table (degrees a second) spins it
#define BOTTLE_HARD_DPS 480     // and this fast (near the gyro's 500) is the hardest spin
#define BOTTLE_WIND_MS 100      // a twist is felt this long, for its fastest, before it lets go
#define BOTTLE_MOST_TURNS 8     // the hardest spin goes round about this many times; the softest, a 20th
#define BOTTLE_STILL_DPS 60     // and it has to slow under this before another twist counts
#define BOTTLE_TILT_DEG 30      // tilted this far towards you (truth) or away (dare) picks
#define BOTTLE_LEVEL_DEG 15     // after lying within this of level
#define BOTTLE_GESTURE_MS 150   // tipped this long
#define BOTTLE_POINT_MS 1500    // it points this long before asking

typedef struct {
    const uint8_t *data; // the payload, kept by the caller while the game runs
    int truths, dares;
    int slices; // 0 for a plain table
    uint16_t name_at[BOTTLE_MAX_SLICES]; // where each name's length byte is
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
    int held;         // how it's tilted: 0 level or between, 1 towards you, 2 away
    uint32_t held_since;
    bool level;       // has lain level since it asked
    bool still;       // has stopped twisting since the last spin
    int wind;         // the fastest of the twist being felt (degrees a second), 0 if none
    uint32_t wind_since;
    int wind_dir;
    bool gyro;        // a reading has come from the gyro
    uint32_t rng;
    uint8_t wedge[BOTTLE_CELLS_X * BOTTLE_CELLS_Y]; // each block's slice; 255 off the table
} bottle_t;

void bottle_init(bottle_t *b, const bottle_deck_t *deck, uint32_t seed);

// Moves the game on to `now_ms`. `spin_dps` is how fast the screen is turning
// on the table (degrees a second, + anticlockwise seen from above, as the gyro
// says), or BOTTLE_NO_READING; `tilt` how far it's tilted in degrees, + its top
// edge lower (away from whoever is reading it), - its top edge higher (towards them).
void bottle_tick(bottle_t *b, uint32_t now_ms, int spin_dps, int tilt);

// Spins it (unless it's spinning): `power` 0..100, `dir` 1 clockwise, -1 the
// other way, 0 either. Power 0 turns it a 20th of the way round, 100 about
// BOTTLE_MOST_TURNS times, and up to a quarter more by chance. From the
// website: bottle_spin(b, now, 50, 0).
void bottle_spin(bottle_t *b, uint32_t now_ms, int power, int dir);

// Truth (false) or dare (true), when it asks; from the website.
void bottle_choose(bottle_t *b, uint32_t now_ms, bool dare);

// Where it points at `now_ms`, 0..BOTTLE_TURN-1 (0 up, clockwise).
int bottle_angle(const bottle_t *b, uint32_t now_ms);

// The truth or dare showing: its letters and length, or NULL.
const uint8_t *bottle_prompt(const bottle_t *b, int *len);

// The slice it points to (0..slices-1) at `now_ms`, or -1 on a plain table.
int bottle_slice(const bottle_t *b, uint32_t now_ms);

// Slice `k`'s name, or its number when it has none: written into `out` (at
// least BOTTLE_MAX_NAME bytes), and its length.
int bottle_name(const bottle_t *b, int k, uint8_t *out);

// Changes whenever the picture does: draw again only then.
uint32_t bottle_key(const bottle_t *b, uint32_t now_ms);

// Draws rows y0..y0+rows-1 of the picture (BOTTLE_W a row) into `out`.
void bottle_render(const bottle_t *b, uint32_t now_ms, int y0, int rows, uint16_t *out);
