// See near_core.h. Whole numbers only, so the website's copy
// (src/near/nearCore.ts) gets the same pixels.
#include "near_core.h"
#include <string.h>

#define RGB(r, g, b) ((uint16_t)((((r) >> 3) << 11) | (((g) >> 2) << 5) | ((b) >> 3)))

#define WHITE RGB(255, 255, 255)
#define DIM RGB(150, 162, 188)
#define FAINT RGB(90, 100, 120)
#define RING RGB(40, 60, 90)
#define ACCENT RGB(45, 212, 191)

// Each paired board's colour, on the radar and in the list.
static const uint16_t PALETTE[NEAR_MAX] = {
    RGB(45, 212, 191), RGB(251, 191, 36), RGB(244, 114, 182), RGB(96, 165, 250),
    RGB(163, 230, 53), RGB(248, 113, 113), RGB(192, 132, 252), RGB(253, 224, 71),
};

// ---- Distance ----

// 100 x 10^(d / 25) cm for d = -20 .. 40 dB weaker than at 1 m.
static const uint16_t DISTANCE_CM[61] = {
    16,  17,  19,  21,  23,  25,  28,  30,  33,  36,  40,  44,  48,   52,   58,   63,   69,   76,   83,   91,   100,
    110, 120, 132, 145, 158, 174, 191, 209, 229, 251, 275, 302, 331,  363,  398,  437,  479,  525,  575,  631,  692,
    759, 832, 912, 1000, 1096, 1202, 1318, 1445, 1585, 1738, 1905, 2089, 2291, 2512, 2754, 3020, 3311, 3631, 3981,
};

int near_distance_cm(int ref, int rssi)
{
    int d = ref - rssi;
    if (d < -20) {
        d = -20;
    }
    if (d > 40) {
        d = 40;
    }
    return DISTANCE_CM[d + 20];
}

// Where the zones meet: HERE | CLOSE, CLOSE | ROOM, ROOM | FAR.
static const int EDGE[3] = {50, 300, 1000};

static near_zone_t zone_of(int cm)
{
    return cm < EDGE[0] ? NEAR_HERE : cm < EDGE[1] ? NEAR_CLOSE : cm < EDGE[2] ? NEAR_ROOM : NEAR_FAR;
}

near_zone_t near_zone_for(int cm, near_zone_t current)
{
    near_zone_t raw = zone_of(cm);
    if (current < NEAR_FAR || raw == current) {
        return raw; // the first reading since it was away, or no change
    }
    if (raw < current) {
        // Further: past the edge on the far side of the current zone, by 15%.
        int edge = EDGE[NEAR_HERE - current];
        return cm > edge * 115 / 100 ? raw : current;
    }
    // Nearer: past the edge on the near side, by 15%.
    int edge = EDGE[NEAR_HERE - current - 1];
    return cm < edge * 85 / 100 ? raw : current;
}

int near_smooth(int q, int rssi)
{
    int s = rssi * 16;
    if (q == 0) {
        return s;
    }
    int step = (s - q) / 4;
    if (step == 0 && s != q) {
        step = s > q ? 1 : -1;
    }
    return q + step;
}

// a / b to the nearest whole number (b > 0), halves away from zero.
static int nearest(int a, int b)
{
    return a >= 0 ? (a + b / 2) / b : -((-a + b / 2) / b);
}

int near_dbm(int q)
{
    return nearest(q, 16);
}

int near_shared(int q, int theirs)
{
    if (q && theirs) {
        return nearest(q + theirs * 16, 32);
    }
    if (q) {
        return near_dbm(q);
    }
    return theirs;
}

// ---- The payload ----

int near_parse(const uint8_t *p, size_t len)
{
    if (len < NEAR_PAYLOAD_BYTES || memcmp(p, "NEAR", 4) != 0 || (p[4] | p[5] << 8) != 1) {
        return -1;
    }
    return 0;
}

void near_pack(uint8_t out[NEAR_PAYLOAD_BYTES])
{
    memset(out, 0, NEAR_PAYLOAD_BYTES);
    memcpy(out, "NEAR", 4);
    out[4] = 1;
}

// ---- Letters: 5 x 7 dots (as the clock's), digits, A to Z and a few marks ----

static const uint8_t DIGIT_FONT[10][7] = {
    {0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E}, {0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E},
    {0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F}, {0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E},
    {0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02}, {0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E},
    {0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E}, {0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08},
    {0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E}, {0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C},
};

static const uint8_t LETTER_FONT[26][7] = {
    {0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11}, {0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E},
    {0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E}, {0x1E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1E},
    {0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F}, {0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10},
    {0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0F}, {0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11},
    {0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E}, {0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0C},
    {0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11}, {0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F},
    {0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11}, {0x11, 0x11, 0x19, 0x15, 0x13, 0x11, 0x11},
    {0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E}, {0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10},
    {0x0E, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0D}, {0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11},
    {0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E}, {0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04},
    {0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E}, {0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04},
    {0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0A}, {0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11},
    {0x11, 0x11, 0x11, 0x0A, 0x04, 0x04, 0x04}, {0x1F, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1F},
};

static const uint8_t DASH[7] = {0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00};
static const uint8_t DOT[7] = {0x00, 0x00, 0x00, 0x00, 0x00, 0x0C, 0x0C};
static const uint8_t PLUS[7] = {0x00, 0x04, 0x04, 0x1F, 0x04, 0x04, 0x00};

static const uint8_t *glyph(char c)
{
    if (c >= '0' && c <= '9') {
        return DIGIT_FONT[c - '0'];
    }
    if (c >= 'A' && c <= 'Z') {
        return LETTER_FONT[c - 'A'];
    }
    return c == '-' ? DASH : c == '.' ? DOT : c == '+' ? PLUS : NULL;
}

// Up to `max` characters of `in` the font can draw, in capitals. Other bytes
// (accents, emoji) are left out rather than drawn as gaps.
static void fit(const char *in, int max, char *out)
{
    int n = 0;
    for (; *in && n < max; in++) {
        char c = *in;
        if (c >= 'a' && c <= 'z') {
            c = (char)(c - 'a' + 'A');
        }
        if (glyph(c) || c == ' ') {
            out[n++] = c;
        }
    }
    out[n] = '\0';
}

void near_label(const near_item_t *item, char out[8])
{
    switch (item->zone) {
    case NEAR_UNSEEN:
        strcpy(out, "----");
        return;
    case NEAR_AWAY:
        strcpy(out, "AWAY");
        return;
    case NEAR_FAR:
        strcpy(out, "FAR");
        return;
    case NEAR_HERE:
        strcpy(out, "HERE");
        return;
    default: {
        // Metres to one decimal place: "1.5M".
        int dm = (item->cm + 5) / 10;
        if (dm > 99) {
            dm = 99;
        }
        out[0] = (char)('0' + dm / 10);
        out[1] = '.';
        out[2] = (char)('0' + dm % 10);
        out[3] = 'M';
        out[4] = '\0';
        return;
    }
    }
}

// ---- Layout ----

#define SCALE 2              // letters are 5 x 7 dots of 2 pixels
#define STEP 12              // and 12 pixels apart
#define TEXT_H (7 * SCALE)
#define TITLE_TOP 10
#define PAIRING_TOP 30
#define CX 85                // the radar's centre: this board
#define CY 134
#define CENTRE_R 4
#define DOT_R 5
#define LIST_TOP 228
#define ROW_H 15
#define NAME_X 15
#define NAME_CHARS 8 // and the label after it is never more than 4
#define LABEL_RIGHT 168 // a clear gap after an 8-letter name

static const int RINGS[3] = {26, 52, 78}; // HERE | CLOSE | ROOM, as on the list
#define FAR_R 84

// Where the paired boards sit round the radar: from the top, clockwise.
static const int COS[NEAR_MAX] = {0, 707, 1000, 707, 0, -707, -1000, -707};
static const int SIN[NEAR_MAX] = {-1000, -707, 0, 707, 1000, 707, 0, -707};

static int clamp(int v, int lo, int hi)
{
    return v < lo ? lo : v > hi ? hi : v;
}

// How far from the centre a board's dot sits, by its zone and distance.
static int radius_for(const near_item_t *item)
{
    int cm = item->cm;
    switch (item->zone) {
    case NEAR_HERE:
        return clamp(RINGS[0] * cm / 50, 8, RINGS[0]);
    case NEAR_CLOSE:
        return clamp(RINGS[0] + (RINGS[1] - RINGS[0]) * (cm - 50) / 250, RINGS[0], RINGS[1]);
    case NEAR_ROOM:
        return clamp(RINGS[1] + (RINGS[2] - RINGS[1]) * (cm - 300) / 700, RINGS[1], RINGS[2]);
    default:
        return FAR_R;
    }
}

static uint16_t label_colour(uint8_t zone)
{
    return zone >= NEAR_ROOM ? WHITE : zone == NEAR_FAR ? DIM : FAINT;
}

// Draws the part of `text` (starting at x0, letters `top`..`top`+TEXT_H) that falls on row y.
static void draw_text(const char *text, int x0, int top, uint16_t colour, int y, uint16_t *row)
{
    int r = y - top;
    if (r < 0 || r >= TEXT_H) {
        return;
    }
    r /= SCALE;
    for (int k = 0; text[k]; k++) {
        const uint8_t *g = glyph(text[k]);
        if (!g) {
            continue;
        }
        for (int c = 0; c < 5; c++) {
            if (!(g[r] & (0x10 >> c))) {
                continue;
            }
            int from = x0 + k * STEP + c * SCALE;
            for (int x = from; x < from + SCALE; x++) {
                if (x >= 0 && x < NEAR_W) {
                    row[x] = colour;
                }
            }
        }
    }
}

static int text_width(const char *text)
{
    int n = (int)strlen(text);
    return n ? n * STEP - (STEP - 5 * SCALE) : 0;
}

static void draw_centred(const char *text, int top, uint16_t colour, int y, uint16_t *row)
{
    draw_text(text, (NEAR_W - text_width(text)) / 2, top, colour, y, row);
}

void near_render(const near_view_t *v, int y0, int rows, uint16_t *out)
{
    int count = v->count < 0 ? 0 : v->count > NEAR_MAX ? NEAR_MAX : v->count;
    char own[16];
    fit(v->own, 13, own);

    // Where each dot goes, and whether it's shown at all (not when away).
    int dx[NEAR_MAX], dy[NEAR_MAX];
    bool shown[NEAR_MAX];
    for (int i = 0; i < count; i++) {
        const near_item_t *item = &v->items[i];
        shown[i] = item->zone >= NEAR_FAR;
        int r = radius_for(item);
        dx[i] = CX + r * COS[i] / 1000;
        dy[i] = CY + r * SIN[i] / 1000;
    }

    // The list: the first boards, and how many more there are past the last row.
    int listed = count > NEAR_LIST_ROWS ? NEAR_LIST_ROWS - 1 : count;
    char names[NEAR_MAX][NAME_CHARS + 1];
    char labels[NEAR_MAX][8];
    for (int i = 0; i < listed; i++) {
        fit(v->items[i].name, NAME_CHARS, names[i]);
        near_label(&v->items[i], labels[i]);
    }
    char more[12] = "";
    if (count > listed) {
        int n = count - listed;
        more[0] = '+';
        more[1] = (char)('0' + n);
        strcpy(more + 2, " MORE");
    }

    for (int r = 0; r < rows; r++) {
        int y = y0 + r;
        uint16_t *row = out + r * NEAR_W;
        uint16_t bg = RGB((8 * (NEAR_H - 1 - y) + 16 * y) / (NEAR_H - 1), (12 * (NEAR_H - 1 - y) + 22 * y) / (NEAR_H - 1),
                          (26 * (NEAR_H - 1 - y) + 44 * y) / (NEAR_H - 1));
        for (int x = 0; x < NEAR_W; x++) {
            row[x] = bg;
        }

        draw_centred(own, TITLE_TOP, DIM, y, row);
        if (v->pairing) {
            draw_centred("PAIRING", PAIRING_TOP, ACCENT, y, row);
        }

        // The radar: rings, then the paired boards' dots, then this board in the middle.
        int ry = y - CY;
        if (ry >= -(FAR_R + DOT_R) && ry <= FAR_R + DOT_R) {
            for (int x = 0; x < NEAR_W; x++) {
                int rx = x - CX;
                int d2 = rx * rx + ry * ry;
                for (int k = 0; k < 3; k++) {
                    if (d2 >= (RINGS[k] - 1) * (RINGS[k] - 1) && d2 < RINGS[k] * RINGS[k]) {
                        row[x] = RING;
                    }
                }
                for (int i = 0; i < count; i++) {
                    int ex = x - dx[i], ey = y - dy[i];
                    if (shown[i] && ex * ex + ey * ey <= DOT_R * DOT_R) {
                        row[x] = PALETTE[i];
                    }
                }
                if (d2 <= CENTRE_R * CENTRE_R) {
                    row[x] = WHITE;
                }
            }
        }

        if (count == 0) {
            draw_centred("NOT PAIRED", LIST_TOP + ROW_H, DIM, y, row);
            draw_centred("PAIR ON THE", LIST_TOP + 2 * ROW_H, FAINT, y, row);
            draw_centred("WEBSITE", LIST_TOP + 3 * ROW_H, FAINT, y, row);
            continue;
        }
        for (int i = 0; i < listed; i++) {
            int top = LIST_TOP + i * ROW_H;
            if (y < top || y >= top + TEXT_H) {
                continue;
            }
            if (y >= top + 3 && y < top + 11) {
                for (int x = 3; x < 10; x++) {
                    row[x] = PALETTE[i];
                }
            }
            uint8_t zone = v->items[i].zone;
            draw_text(names[i], NAME_X, top, zone >= NEAR_FAR ? WHITE : FAINT, y, row);
            draw_text(labels[i], LABEL_RIGHT - text_width(labels[i]), top, label_colour(zone), y, row);
        }
        if (more[0]) {
            draw_text(more, NAME_X, LIST_TOP + listed * ROW_H, DIM, y, row);
        }
    }
}
