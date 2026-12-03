// Forehead, a guessing game for the screen. Held sideways on your forehead,
// facing out, it shows a word your friends describe without saying it. Tip it
// face down when you get it, face up to pass, and get as many as you can
// before the time runs out. Between rounds, tilting it left or right (like a
// steering wheel) picks the deck, and holding it steady starts the countdown.
// It all comes from the gyro board: the board has no button.
//
// Plain C with whole-number maths only and no ESP-IDF headers, so the tests can
// run it on a computer and the website's copy (src/guess/guessCore.ts) draws
// exactly the same pixels. Keep the two in step.
//
// The game's payload in the media partition (kind 7, media_format.h):
//   0x00  char     magic[4]  "GUES"
//   0x04  uint16_t version   1
//   0x06  uint8_t  turn      how it's held: 1 sideways with the screen's pins on
//                            the right, 3 with them on the left
//   0x07  uint8_t  seconds   how long a round lasts, GUESS_MIN_SECONDS..GUESS_MAX_SECONDS
//   0x08  uint8_t  decks     1..GUESS_MAX_DECKS
//   0x09  each deck: uint8_t name length (1..GUESS_MAX_NAME), the name, uint8_t
//         words (1..GUESS_MAX_WORDS), then each word: uint8_t length
//         (1..GUESS_MAX_WORD) and its letters
// Names and words are capitals, digits, spaces and the marks in GUESS_MARKS:
// what the screen's font can draw.
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// The picture, sideways on the screen.
#define GUESS_W 320
#define GUESS_H 170

#define GUESS_MAX_DECKS 12
#define GUESS_MAX_WORDS 250
#define GUESS_MAX_TOTAL 1500 // words across all the decks
#define GUESS_MAX_NAME 24
#define GUESS_MAX_WORD 32
#define GUESS_MAX_BYTES 16384
#define GUESS_MIN_SECONDS 20
#define GUESS_MAX_SECONDS 180
#define GUESS_MAX_KEPT 60    // words a round remembers for its score, each way
#define GUESS_NO_FACING 1000 // no reading from the gyro
#define GUESS_MARKS "!'&?,.:-+/()\""

// The timings, in ms.
#define GUESS_START_MS 2000   // held steady this long starts a round
#define GUESS_COUNT_MS 3000   // the countdown: 3, 2, 1
#define GUESS_GESTURE_MS 120  // tipped this long is a got-it or a pass
#define GUESS_FLASH_MS 700    // "GOT IT!" or "PASS" stays this long
#define GUESS_TIME_MS 1500    // "TIME'S UP!" stays this long
#define GUESS_PAGE_MS 3000    // the score shows each page of words this long
#define GUESS_IDLE_MS 60000   // and goes back to the decks after this long

// Gestures, in degrees the screen faces up (+) or down (-) from upright, and
// tilts in its own plane (+ right side lower).
#define GUESS_TIP_DEG 45   // past this, face down is a got-it and face up a pass
#define GUESS_TILT_DEG 35  // tilted this far left or right is the previous or next deck
#define GUESS_LEVEL_DEG 20 // and it has to come back within this (both ways) before the next

typedef struct {
    const uint8_t *data; // the payload, kept by the caller while the game runs
    int turn, seconds, decks;
    uint16_t name_at[GUESS_MAX_DECKS];
    uint8_t name_len[GUESS_MAX_DECKS];
    uint16_t first[GUESS_MAX_DECKS]; // its first word, in word_at
    uint16_t count[GUESS_MAX_DECKS];
    uint16_t word_at[GUESS_MAX_TOTAL]; // where each word's length byte is
} guess_deck_t;

// Reads a payload into `deck`, which points into it. False if it isn't one.
bool guess_parse(const uint8_t *payload, size_t len, guess_deck_t *deck);

typedef enum {
    GUESS_MENU,      // a deck's name: tilting picks another, holding steady starts
    GUESS_COUNTDOWN, // 3, 2, 1
    GUESS_PLAY,      // a word
    GUESS_GOT,       // a flash: got it
    GUESS_PASSED,    // a flash: passed
    GUESS_TIME,      // time's up
    GUESS_SCORE,     // how the round went
} guess_phase_t;

typedef struct {
    const guess_deck_t *deck;
    int pick;            // the deck chosen
    guess_phase_t phase;
    uint32_t since;      // when this phase began (ms)
    uint32_t ends;       // when the round runs out (ms)
    uint8_t order[GUESS_MAX_WORDS]; // the deck's words, shuffled
    int dealt;           // how many of them have been shown
    int word;            // the word showing, in the deck
    uint8_t got[GUESS_MAX_KEPT], passed[GUESS_MAX_KEPT];
    int got_n, passed_n; // all of them, though only GUESS_MAX_KEPT are kept
    int held;            // how it's held: 0 between, 1 level, 2 face down, 3 face up,
                         // 4 tilted right, 5 tilted left
    uint32_t held_since;
    bool ready;          // back level since the last got-it or pass
    bool gyro;           // a reading has come from the gyro
    uint32_t rng;
} guess_t;

void guess_init(guess_t *g, const guess_deck_t *deck, uint32_t seed);

// Moves the game on to `now_ms`, the screen facing `facing` degrees up (+) or
// down (-) from upright, or GUESS_NO_FACING, and tilted `tilt` degrees in its
// own plane (+ right side lower). Between rounds a tilt picks the deck; after
// one it goes back to the decks.
void guess_tick(guess_t *g, uint32_t now_ms, int facing, int tilt);

// Changes whenever the picture does: draw again only then.
uint32_t guess_key(const guess_t *g, uint32_t now_ms);

// Draws rows y0..y0+rows-1 of the picture (GUESS_W x GUESS_H). Pixel (x, row
// r) goes to out[r * row_step + x * x_step], so a band can land on the screen
// turned either way (see guess_place).
void guess_render(const guess_t *g, uint32_t now_ms, int y0, int rows, uint16_t *out, int row_step, int x_step);

// Where rows y0..y0+rows-1 of the picture land on the 170 x 320 screen, held
// `turn` (1 or 3): the rectangle, and how to lay a buffer out for it.
typedef struct {
    int x, y, w, h;
    int start, row_step, x_step;
} guess_place_t;

guess_place_t guess_place(int turn, int y0, int rows);
