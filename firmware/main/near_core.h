// How near paired boards are (near.c), and the screen that shows it.
//
// Plain C with whole-number maths only and no ESP-IDF headers, so the tests can
// run it on a computer and the website's preview (src/near/nearCore.ts) can
// draw exactly the same pixels. Keep the two in step.
//
// Distance comes from signal strength: each board hears the other's "I'm
// here" frames, smooths what it hears, and the two share their readings so
// both show the same. A reading of `ref` dBm counts as 1 m (until the pair is
// calibrated, -50 less each board's antenna allowance: near_default_ref), and each 25 dB weaker is ten times further (indoors, walls
// and people soak up more than open air would). Up to 10 m it gives a rough
// distance in whole metres; past that, only a 10 m band: 10-20, 20-30, 30-40
// or 40 m and more. Those far bands are a few dB apart, about as much as a
// reading moves anyway, so they're the roughest of all.
//
// The proximity screen's payload in the media partition (kind 6, media_format.h):
//   0x00  char     magic[4]  "NEAR"
//   0x04  uint16_t version   1
//   0x06  uint16_t zero
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define NEAR_W 170
#define NEAR_H 320
#define NEAR_MAX 8          // boards one board can be paired with
#define NEAR_NAME_LEN 24    // a name's field, NUL-padded (the last byte stays NUL)
#define NEAR_PAYLOAD_BYTES 8
#define NEAR_DEFAULT_REF (-50) // dBm two boards hear each other at 1 m apart, until calibrated
#define NEAR_AWAY_MS 10000  // not heard for this long: away
#define NEAR_LIST_ROWS 6    // boards listed under the radar

// Nearest last, so "nearer" is a bigger number.
typedef enum {
    NEAR_UNSEEN = 0, // not heard since this board started
    NEAR_AWAY,       // not heard for NEAR_AWAY_MS
    NEAR_40,         // heard, 40 m or more
    NEAR_30,         // 30 to 40 m
    NEAR_20,         // 20 to 30 m
    NEAR_10,         // 10 to 20 m
    NEAR_ROOM,       // 3 to 10 m
    NEAR_CLOSE,      // 50 cm to 3 m
    NEAR_HERE,       // under 50 cm
} near_zone_t;

// This zone and nearer ones: heard just now.
#define NEAR_HEARD NEAR_40

// How far a reading of `rssi` dBm is, in centimetres, for a pair that hears
// each other at `ref` dBm 1 m apart.
int near_distance_cm(int ref, int rssi);

// What an uncalibrated pair counts as 1 m: NEAR_DEFAULT_REF for two DevKits,
// less each board's antenna allowance (board.h BOARD_ANTENNA_DB, up to 40 dB
// each), since a weak antenna hears and is heard more faintly at any distance.
int near_default_ref(int mine_db, int theirs_db);

// The zone for `cm`, given the zone it was in: a reading wavering on an edge
// has to go 15% past it before the zone changes, so it doesn't flicker.
near_zone_t near_zone_for(int cm, near_zone_t current);

// Smooths readings: each new one moves the estimate a quarter of the way
// (and at least a sixteenth of a dB, so it settles on a steady reading).
// `q` is in sixteenths of a dBm, 0 before the first reading.
int near_smooth(int q, int rssi);

// A smoothed reading in whole dBm, to the nearest.
int near_dbm(int q);

// The reading both boards agree on, in dBm: the average of what this one
// hears (`q`, smoothed) and what the other reports hearing (`theirs`), or
// whichever there is. 0 when there's neither.
int near_shared(int q, int theirs);

// ---- The screen ----

typedef struct {
    char name[NEAR_NAME_LEN];
    uint8_t zone; // near_zone_t
    uint16_t cm;
} near_item_t;

typedef struct {
    char own[NEAR_NAME_LEN]; // this board's name
    bool pairing;            // looking for a board to pair with
    int count;
    near_item_t items[NEAR_MAX];
} near_view_t;

// What a board's row says on the right, five letters at most: "HERE", "~2M",
// "10-20", "20-30", "30-40", "40M+", "AWAY" or "----".
void near_label(const near_item_t *item, char out[8]);

// 0 when the payload is the proximity screen, -1 if not.
int near_parse(const uint8_t *payload, size_t len);
void near_pack(uint8_t out[NEAR_PAYLOAD_BYTES]);

// Draws rows y0..y0+rows-1 of the screen, row after row: this board's name, a
// radar with each paired board as a dot (further out the further away), and a
// list of them with how far each is.
void near_render(const near_view_t *v, int y0, int rows, uint16_t *out);
