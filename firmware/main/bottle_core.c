// See bottle_core.h. Everything here is whole numbers, so the website's copy
// (src/bottle/bottleCore.ts) gets the same pixels.
#include "bottle_core.h"
#include <string.h>

#define RGB(r, g, b) ((uint16_t)((((r) >> 3) << 11) | (((g) >> 2) << 5) | ((b) >> 3)))

#define BG RGB(22, 18, 44)
#define TABLE RGB(92, 56, 36)
#define TABLE_B RGB(122, 78, 46)  // every other slice
#define TABLE_C RGB(106, 66, 40)  // the last of an odd number, so no two side by side match
#define SLICE_LIT RGB(214, 160, 64) // the slice it points to
#define NAME RGB(244, 228, 186)
#define NAME_LIT RGB(52, 30, 20)
#define RIM RGB(140, 90, 52)
#define SHADOW RGB(52, 30, 20)
#define GLASS RGB(40, 150, 80)
#define HIGHLIGHT RGB(150, 230, 170)
#define OUTLINE RGB(14, 70, 40)
#define LIP RGB(110, 200, 140)
#define CAP RGB(220, 170, 40)
#define CAP_LIT RGB(255, 240, 150)
#define LABEL RGB(244, 228, 186)
#define STRIPE RGB(214, 58, 72)
#define BG_TRUTH RGB(20, 60, 90)
#define BG_DARE RGB(110, 24, 40)
#define WHITE RGB(255, 255, 255)
#define DIM RGB(170, 170, 200)
#define GOLD RGB(255, 210, 63)
#define MINT RGB(130, 232, 160)
#define ORANGE RGB(255, 150, 60)

#define CELL BOTTLE_CELL
#define TABLE_R 160 // the table's radius, in half pixels
#define RIM_R 146   // and where its rim starts
#define NAME_R 52   // how far out the slices' names sit, in pixels
#define NAME_FITS 7 // letters of a name that fit on the table (all of it shows at the top)
#define BLINK_MS 250

// ---- Letters: 5 x 7 dots, as in Forehead (guess_core.c) ----

static const uint8_t DIGITS[10][7] = {
    {0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E}, {0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E},
    {0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F}, {0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E},
    {0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02}, {0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E},
    {0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E}, {0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08},
    {0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E}, {0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C},
};

static const uint8_t LETTERS[26][7] = {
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

// In the order of BOTTLE_MARKS: ! ' & ? , . : - + / ( ) "
static const uint8_t MARKS[13][7] = {
    {0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04}, {0x04, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00},
    {0x0C, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0D}, {0x0E, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04},
    {0x00, 0x00, 0x00, 0x00, 0x0C, 0x04, 0x08}, {0x00, 0x00, 0x00, 0x00, 0x00, 0x0C, 0x0C},
    {0x00, 0x0C, 0x0C, 0x00, 0x0C, 0x0C, 0x00}, {0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00},
    {0x00, 0x04, 0x04, 0x1F, 0x04, 0x04, 0x00}, {0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x00},
    {0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02}, {0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08},
    {0x0A, 0x0A, 0x00, 0x00, 0x00, 0x00, 0x00},
};

static const uint8_t *glyph(uint8_t c)
{
    if (c >= '0' && c <= '9') {
        return DIGITS[c - '0'];
    }
    if (c >= 'A' && c <= 'Z') {
        return LETTERS[c - 'A'];
    }
    const char *mark = c ? strchr(BOTTLE_MARKS, c) : NULL;
    return mark ? MARKS[mark - BOTTLE_MARKS] : NULL;
}

// sin x 1024 of a quarter turn in 64 steps.
static const int16_t SINE[65] = {
    0,   25,  50,  75,  100, 125, 150, 175, 200, 224, 249, 273, 297, 321, 345, 369, 392,
    415, 438, 460, 483, 505, 526, 548, 569, 590, 610, 630, 650, 669, 688, 706, 724, 742,
    759, 775, 792, 807, 822, 837, 851, 865, 878, 891, 903, 915, 926, 936, 946, 955, 964,
    972, 980, 987, 993, 999, 1004, 1009, 1013, 1016, 1019, 1021, 1023, 1024, 1024,
};

// sin x 1024 of `a` 256ths of a turn.
static int sin256(int a)
{
    a &= 255;
    int i = a & 63;
    switch (a >> 6) {
    case 0:
        return SINE[i];
    case 1:
        return SINE[64 - i];
    case 2:
        return -SINE[i];
    default:
        return -SINE[64 - i];
    }
}

// ---- The payload ----

bool bottle_parse(const uint8_t *p, size_t len, bottle_deck_t *d)
{
    memset(d, 0, sizeof(*d));
    if (len < 8 || len > BOTTLE_MAX_BYTES || memcmp(p, "BOTL", 4) != 0) {
        return false;
    }
    int version = p[4] | p[5] << 8;
    int truths = p[6], dares = p[7];
    if ((version != 1 && version != 2) || truths > BOTTLE_MAX_PROMPTS || dares > BOTTLE_MAX_PROMPTS) {
        return false;
    }
    size_t at = 8;
    if (version == 2) {
        int slices = len > 8 ? p[8] : -1;
        if (slices != 0 && (slices < BOTTLE_MIN_SLICES || slices > BOTTLE_MAX_SLICES)) {
            return false;
        }
        at = 9;
        for (int k = 0; k < slices; k++) {
            int n = at < len ? p[at] : -1;
            if (n < 0 || n > BOTTLE_MAX_NAME || at + 1 + (size_t)n > len) {
                return false;
            }
            d->name_at[k] = (uint16_t)at;
            at += 1 + (size_t)n;
        }
        d->slices = slices;
    }
    for (int k = 0; k < truths + dares; k++) {
        if (at >= len) {
            return false;
        }
        int n = p[at];
        if (n < 1 || n > BOTTLE_MAX_PROMPT || at + 1 + (size_t)n > len) {
            return false;
        }
        if (k < truths) {
            d->truth_at[k] = (uint16_t)at;
        } else {
            d->dare_at[k - truths] = (uint16_t)at;
        }
        at += 1 + (size_t)n;
    }
    if (at != len) {
        return false;
    }
    d->data = p;
    d->truths = truths;
    d->dares = dares;
    return true;
}

// ---- The game ----

static uint32_t rnd(bottle_t *b, uint32_t n)
{
    uint32_t x = b->rng;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    b->rng = x;
    return x % n;
}

void bottle_init(bottle_t *b, const bottle_deck_t *deck, uint32_t seed)
{
    memset(b, 0, sizeof(*b));
    b->deck = deck;
    b->rng = seed ? seed : 0x9E3779B9u;
    b->phase = BOTTLE_READY;
    b->dir = 1;
    b->angle = (int)rnd(b, BOTTLE_TURN);
    b->still = true;
    // Which slice each block of the table is in: the nearest of 256 ways round.
    memset(b->wedge, 255, sizeof(b->wedge));
    int n = deck->slices;
    for (int cy = 0; n && cy < BOTTLE_CELLS_Y; cy++) {
        for (int cx = 0; cx < BOTTLE_CELLS_X; cx++) {
            int x2 = cx * 2 * CELL + CELL - BOTTLE_W, y2 = cy * 2 * CELL + CELL - BOTTLE_H;
            if (x2 * x2 + y2 * y2 >= RIM_R * RIM_R) {
                continue;
            }
            int best = 0, most = x2 * sin256(0) - y2 * sin256(64);
            for (int a = 1; a < 256; a++) {
                int dot = x2 * sin256(a) - y2 * sin256(a + 64);
                if (dot > most) {
                    most = dot;
                    best = a;
                }
            }
            b->wedge[cy * BOTTLE_CELLS_X + cx] = (uint8_t)(best * n / 256);
        }
    }
}

static int wrap_angle(int a)
{
    return ((a % BOTTLE_TURN) + BOTTLE_TURN) % BOTTLE_TURN;
}

static uint32_t spin_ms(const bottle_t *b)
{
    return (uint32_t)b->speed * 1000 / BOTTLE_FRICTION;
}

// How far it has turned `t` ms into the spin: slowing evenly to a stop.
static int travelled(const bottle_t *b, uint32_t t)
{
    uint32_t end = spin_ms(b);
    if (t > end) {
        t = end;
    }
    int64_t tt = (int64_t)t;
    return (int)((int64_t)b->speed * tt / 1000 - (int64_t)BOTTLE_FRICTION * (tt * tt / 1000) / 2000);
}

int bottle_angle(const bottle_t *b, uint32_t now)
{
    if (b->phase != BOTTLE_SPIN) {
        return b->angle;
    }
    return wrap_angle(b->from + b->dir * travelled(b, now - b->since));
}

// The next truth (or dare), shuffling them again once every one has been shown.
static void deal(bottle_t *b, uint32_t now, bool dare)
{
    int n = dare ? b->deck->dares : b->deck->truths;
    uint8_t *order = dare ? b->dare_order : b->truth_order;
    int *dealt = dare ? &b->dare_dealt : &b->truth_dealt;
    if (*dealt == 0 || *dealt >= n) {
        for (int i = 0; i < n; i++) {
            order[i] = (uint8_t)i;
        }
        for (int i = n - 1; i > 0; i--) {
            int j = (int)rnd(b, (uint32_t)(i + 1));
            uint8_t t = order[i];
            order[i] = order[j];
            order[j] = t;
        }
        *dealt = 0;
    }
    b->prompt = order[(*dealt)++];
    b->phase = dare ? BOTTLE_DARE : BOTTLE_TRUTH;
    b->since = now;
}

// Stopped and pointed: truth or dare? (Straight to one if there's only one kind.)
static void ask(bottle_t *b, uint32_t now)
{
    const bottle_deck_t *d = b->deck;
    if (d->truths && d->dares) {
        b->phase = BOTTLE_CHOOSE;
        b->since = now;
        b->level = false;
        b->held = 0;
    } else if (d->truths || d->dares) {
        deal(b, now, d->dares > 0);
    } else {
        b->phase = BOTTLE_READY;
        b->since = now;
    }
}

// The whole-number square root.
static int isqrt(int n)
{
    int r = 0;
    for (int bit = 1 << 30; bit; bit >>= 2) {
        if (n >= r + bit) {
            n -= r + bit;
            r = (r >> 1) + bit;
        } else {
            r >>= 1;
        }
    }
    return r;
}

void bottle_spin(bottle_t *b, uint32_t now, int power, int dir)
{
    if (b->phase == BOTTLE_SPIN) {
        return;
    }
    power = power < 0 ? 0 : power > 100 ? 100 : power;
    b->from = b->angle;
    // How far it goes, harder going further; then the speed that slows to a
    // stop just there (a distance of speed squared over twice the friction).
    int least = (BOTTLE_TURN + 19) / 20;
    int far = least + power * (BOTTLE_MOST_TURNS * BOTTLE_TURN - least) / 100;
    far += (int)rnd(b, (uint32_t)(far / 4 + 1));
    b->speed = isqrt(2 * BOTTLE_FRICTION * far) + 1;
    b->dir = dir > 0 ? 1 : dir < 0 ? -1 : rnd(b, 2) ? 1 : -1;
    b->phase = BOTTLE_SPIN;
    b->since = now;
    b->spins++;
    b->still = false;
    b->held = 0;
    b->wind = 0;
}

void bottle_choose(bottle_t *b, uint32_t now, bool dare)
{
    bool ok = b->phase == BOTTLE_POINT || b->phase == BOTTLE_CHOOSE || b->phase == BOTTLE_TRUTH ||
              b->phase == BOTTLE_DARE;
    if (ok && (dare ? b->deck->dares : b->deck->truths) > 0) {
        deal(b, now, dare);
    }
}

void bottle_tick(bottle_t *b, uint32_t now, int spin_dps, int tilt)
{
    bool reading = spin_dps != BOTTLE_NO_READING;
    int rate = spin_dps < 0 ? -spin_dps : spin_dps;
    if (reading) {
        b->gyro = true;
        if (rate < BOTTLE_STILL_DPS) {
            b->still = true;
        }
    }
    switch (b->phase) {
    case BOTTLE_SPIN:
        if (now - b->since >= spin_ms(b)) {
            b->angle = wrap_angle(b->from + b->dir * travelled(b, spin_ms(b)));
            b->phase = BOTTLE_POINT;
            b->since = now;
        }
        break;
    case BOTTLE_POINT:
        if (now - b->since >= BOTTLE_POINT_MS) {
            ask(b, now);
        }
        break;
    case BOTTLE_CHOOSE: {
        if (!reading) {
            b->held = 0;
            break;
        }
        int way = tilt >= BOTTLE_TILT_DEG ? 2 : tilt <= -BOTTLE_TILT_DEG ? 1 : 0; // away: dare; towards: truth
        if (tilt <= BOTTLE_LEVEL_DEG && tilt >= -BOTTLE_LEVEL_DEG) {
            b->level = true;
        }
        if (!b->level || way != b->held) {
            b->held = b->level ? way : 0;
            b->held_since = now;
        } else if (way && now - b->held_since >= BOTTLE_GESTURE_MS) {
            deal(b, now, way == 2);
        }
        break;
    }
    default:
        break;
    }
    // A twist on the table spins it, the way it turned, and the harder the
    // twist the further: it's felt for BOTTLE_WIND_MS (or until it slows) for
    // its fastest, since a flick is still speeding up when it first counts.
    if (b->phase == BOTTLE_SPIN) {
        b->wind = 0;
    } else if (reading && b->wind) {
        if (rate > b->wind) {
            b->wind = rate;
        }
        if (rate < BOTTLE_TWIST_DPS || now - b->wind_since >= BOTTLE_WIND_MS) {
            int power = (b->wind - BOTTLE_TWIST_DPS) * 100 / (BOTTLE_HARD_DPS - BOTTLE_TWIST_DPS);
            bottle_spin(b, now, power, b->wind_dir);
        }
    } else if (reading && b->still && rate >= BOTTLE_TWIST_DPS) {
        b->wind = rate;
        b->wind_since = now;
        b->wind_dir = spin_dps > 0 ? -1 : 1;
    }
}

const uint8_t *bottle_prompt(const bottle_t *b, int *len)
{
    const bottle_deck_t *d = b->deck;
    if (b->phase != BOTTLE_TRUTH && b->phase != BOTTLE_DARE) {
        *len = 0;
        return NULL;
    }
    uint16_t at = b->phase == BOTTLE_DARE ? d->dare_at[b->prompt] : d->truth_at[b->prompt];
    *len = d->data[at];
    return d->data + at + 1;
}

int bottle_slice(const bottle_t *b, uint32_t now)
{
    int n = b->deck->slices;
    return n ? ((bottle_angle(b, now) >> 4) * n) >> 8 : -1;
}

int bottle_name(const bottle_t *b, int k, uint8_t *out)
{
    const uint8_t *at = b->deck->data + b->deck->name_at[k];
    if (*at) {
        memcpy(out, at + 1, *at);
        return *at;
    }
    int len = 0;
    if (k + 1 >= 10) {
        out[len++] = (uint8_t)('0' + (k + 1) / 10);
    }
    out[len++] = (uint8_t)('0' + (k + 1) % 10);
    return len;
}

static bool blinking(const bottle_t *b, uint32_t now)
{
    return b->phase == BOTTLE_POINT && ((now - b->since) / BLINK_MS) % 2 == 0;
}

uint32_t bottle_key(const bottle_t *b, uint32_t now)
{
    uint32_t key = (uint32_t)b->phase | (b->gyro ? 8u : 0u);
    if (b->phase == BOTTLE_TRUTH || b->phase == BOTTLE_DARE) {
        return key | (uint32_t)b->prompt << 4;
    }
    return key | (uint32_t)(bottle_angle(b, now) >> 4) << 4 | (blinking(b, now) ? 1u << 12 : 0u);
}

// ---- Drawing ----

#define MAX_ITEMS 24
#define MAX_LINES 10

typedef struct {
    const uint8_t *text;
    int len, x, y, scale;
    uint16_t colour;
} item_t;

typedef struct {
    uint16_t bg;
    bool bottle;
    item_t items[MAX_ITEMS];
    int n;
    item_t names[BOTTLE_MAX_SLICES]; // on the table, under the bottle
    int names_n;
    int lit;                          // the slice lit up, or -1
    uint8_t name_buf[BOTTLE_MAX_SLICES][BOTTLE_MAX_NAME];
    uint8_t shout[BOTTLE_MAX_NAME + 1];
} view_t;

static void add(view_t *v, const uint8_t *text, int len, int x, int y, int scale, uint16_t colour)
{
    if (v->n < MAX_ITEMS && len > 0) {
        v->items[v->n++] = (item_t){text, len, x, y, scale, colour};
    }
}

// Lines of `t` at `per` letters a line, broken at spaces: where each starts and
// how long. A word longer than a line is broken across lines if `hard`, else
// it's -1; and it's -1 if it needs more than `max` lines.
static int wrap(const uint8_t *t, int len, int per, int max, bool hard, int *start, int *count)
{
    int lines = 0;
    int i = 0;
    while (i < len) {
        while (i < len && t[i] == ' ') {
            i++;
        }
        if (i >= len) {
            break;
        }
        int s = i, end = i, j = i;
        while (j < len) {
            int w = j;
            while (w < len && t[w] != ' ') {
                w++;
            }
            if (w - s > per) {
                if (j == s) {
                    if (!hard) {
                        return -1;
                    }
                    end = s + per;
                }
                break;
            }
            end = w;
            j = w;
            while (j < len && t[j] == ' ') {
                j++;
            }
        }
        if (lines == max) {
            return -1;
        }
        start[lines] = s;
        count[lines] = end - s;
        lines++;
        i = end;
    }
    return lines;
}

// `t` as big as it fits in the box (x0, y0, w, h), up to `top` times the font,
// each line centred: whole words if it can, else long ones broken across lines.
static void block(view_t *v, const uint8_t *t, int len, int x0, int y0, int w, int h, int top, uint16_t colour)
{
    int start[MAX_LINES], count[MAX_LINES];
    for (int hard = 0; hard < 2; hard++) {
        for (int s = top; s >= 1; s--) {
            int per = (w + s) / (6 * s);
            int max = (h + 2 * s) / (9 * s);
            max = max > MAX_LINES ? MAX_LINES : max;
            int lines = per > 0 && max > 0 ? wrap(t, len, per, max, hard, start, count) : -1;
            if (lines > 0) {
                int y = y0 + (h - (lines * 9 * s - 2 * s)) / 2;
                for (int k = 0; k < lines; k++) {
                    add(v, t + start[k], count[k], x0 + (w - (count[k] * 6 * s - s)) / 2, y + k * 9 * s, s, colour);
                }
                return;
            }
        }
    }
    int per = (w + 1) / 6; // too long even small: as much as fits on a line
    add(v, t, len < per ? len : per, x0, y0, 1, colour);
}

#define TEXT(s) (const uint8_t *)(s), (int)(sizeof(s) - 1)

// Where a slice's name goes: centred in it, NAME_R out from the middle, as many
// letters as fit across it.
static void place_names(const bottle_t *b, view_t *v)
{
    int n = b->deck->slices;
    int per = 364 / n / 6;
    per = per < 2 ? 2 : per > NAME_FITS ? NAME_FITS : per;
    v->names_n = 0;
    for (int k = 0; k < n; k++) {
        int len = bottle_name(b, k, v->name_buf[k]);
        len = len < per ? len : per;
        int mid = (2 * k + 1) * 256 / (2 * n);
        int x = BOTTLE_W / 2 + ((NAME_R * sin256(mid)) >> 10);
        int y = BOTTLE_H / 2 - ((NAME_R * sin256(mid + 64)) >> 10);
        v->names[v->names_n++] = (item_t){v->name_buf[k], len, x - (len * 6 - 1) / 2, y - 3, 1, k == v->lit ? NAME_LIT : NAME};
    }
}

static void build(const bottle_t *b, uint32_t now, view_t *v)
{
    v->n = 0;
    v->names_n = 0;
    v->bg = BG;
    v->bottle = true;
    int slice = bottle_slice(b, now);
    bool lit = b->phase == BOTTLE_CHOOSE || blinking(b, now);
    v->lit = lit ? slice : -1;
    int name_len = 0;
    if (slice >= 0) {
        name_len = bottle_name(b, slice, v->shout);
        place_names(b, v);
    }
    switch (b->phase) {
    case BOTTLE_READY:
    case BOTTLE_SPIN:
        block(v, TEXT("SPIN THE BOTTLE"), 0, 12, BOTTLE_W, 40, 3, GOLD);
        if (b->phase == BOTTLE_READY) {
            if (b->gyro) {
                block(v, TEXT("TWIST IT TO SPIN"), 0, 268, BOTTLE_W, 40, 2, DIM);
            } else {
                block(v, TEXT("SPIN IT FROM THE WEBSITE"), 0, 268, BOTTLE_W, 40, 2, DIM);
            }
        }
        break;
    case BOTTLE_POINT:
        if (slice >= 0) {
            v->shout[name_len] = '!';
            block(v, v->shout, name_len + 1, 0, 12, BOTTLE_W, 40, 3, GOLD);
        } else {
            block(v, TEXT("THIS WAY!"), 0, 12, BOTTLE_W, 40, 3, GOLD);
        }
        break;
    case BOTTLE_CHOOSE:
        if (slice >= 0) {
            block(v, v->shout, name_len, 0, 6, BOTTLE_W, 22, 3, GOLD);
            block(v, TEXT("TRUTH OR DARE?"), 0, 34, BOTTLE_W, 16, 2, WHITE);
        } else {
            block(v, TEXT("TRUTH OR DARE?"), 0, 12, BOTTLE_W, 40, 3, GOLD);
        }
        if (b->gyro) {
            // Lifted and tilted: towards whoever reads it, or away (its top edge down).
            block(v, TEXT("LIFT IT AND TILT IT"), 0, 250, BOTTLE_W, 8, 1, DIM);
            add(v, TEXT("TRUTH"), 8, 264, 2, MINT);
            add(v, TEXT("TOWARDS YOU"), 72, 268, 1, WHITE);
            add(v, TEXT("DARE"), 8, 288, 2, ORANGE);
            add(v, TEXT("AWAY FROM YOU"), 72, 292, 1, WHITE);
        } else {
            add(v, TEXT("TRUTH"), 10, 280, 2, MINT);
            add(v, TEXT("DARE"), BOTTLE_W - 10 - 46, 280, 2, ORANGE);
            block(v, TEXT("PICK ON THE WEBSITE"), 0, 300, BOTTLE_W, 12, 1, DIM);
        }
        break;
    case BOTTLE_TRUTH:
    case BOTTLE_DARE: {
        bool dare = b->phase == BOTTLE_DARE;
        v->bg = dare ? BG_DARE : BG_TRUTH;
        v->bottle = false;
        if (dare) {
            block(v, TEXT("DARE"), 0, 10, BOTTLE_W, 36, 5, ORANGE);
        } else {
            block(v, TEXT("TRUTH"), 0, 10, BOTTLE_W, 36, 5, MINT);
        }
        if (slice >= 0) {
            block(v, v->shout, name_len, 0, 50, BOTTLE_W, 14, 2, WHITE);
        }
        int len;
        const uint8_t *text = bottle_prompt(b, &len);
        block(v, text, len, 8, 70, BOTTLE_W - 16, 192, 3, WHITE);
        if (b->gyro) {
            block(v, TEXT("TWIST TO SPIN AGAIN"), 0, 276, BOTTLE_W, 36, 2, DIM);
        } else {
            block(v, TEXT("SPIN AGAIN FROM THE WEBSITE"), 0, 276, BOTTLE_W, 36, 2, DIM);
        }
        break;
    }
    }
}

// The bottle's colour at (x2, y2), in half pixels from the middle of the
// screen, pointing `s`/`c` (sin and cos x 1024 of its angle). False if it
// isn't there. It lies with its cap at u = 144 and its base at u = -144, v across.
static bool bottle_at(int x2, int y2, int s, int c, bool lit, uint16_t *out)
{
    int u = (x2 * s - y2 * c) >> 10;
    int v = (x2 * c + y2 * s) >> 10;
    if (u < -144 || u >= 144) {
        return false;
    }
    int hw = u < -136 ? 28 : u < 20 ? 36 : u < 60 ? 36 - (u - 20) * 22 / 40 : u < 124 ? 14 : u < 132 ? 18 : 16;
    int av = v < 0 ? -v : v;
    if (av >= hw) {
        return false;
    }
    if (u >= 132) {
        *out = lit ? CAP_LIT : CAP;
    } else if (u >= 124) {
        *out = LIP;
    } else if ((u < 60 && av >= hw - 10) || u < -134) {
        *out = OUTLINE;
    } else if (u >= -90 && u < -10) {
        *out = u >= -60 && u < -40 ? STRIPE : LABEL;
    } else if (u < 60 ? v < -hw + 20 : v < -4) {
        *out = HIGHLIGHT;
    } else {
        *out = GLASS;
    }
    return true;
}

// One block of the table and the bottle: its middle at (x2, y2) half pixels from the screen's.

// The table under block (cx, cy): its slice's colour, the lit one, the rim, or
// nothing (the background).
static uint16_t table_at(const bottle_t *b, int cx, int cy, int x2, int y2, int lit)
{
    int d2 = x2 * x2 + y2 * y2;
    if (d2 >= TABLE_R * TABLE_R) {
        return BG;
    }
    if (d2 >= RIM_R * RIM_R) {
        return RIM;
    }
    int n = b->deck->slices;
    int k = b->wedge[cy * BOTTLE_CELLS_X + cx];
    if (!n || k == 255) {
        return TABLE;
    }
    if (k == lit) {
        return SLICE_LIT;
    }
    return n % 2 && k == n - 1 ? TABLE_C : k % 2 ? TABLE_B : TABLE;
}

// One block of the table and the bottle; `glass` says if it's the bottle.
static uint16_t cell(const bottle_t *b, int cx, int cy, int s, int c, bool cap_lit, int lit, bool *glass)
{
    int x2 = cx * 2 * CELL + CELL - BOTTLE_W, y2 = cy * 2 * CELL + CELL - BOTTLE_H;
    uint16_t colour = table_at(b, cx, cy, x2, y2, lit);
    uint16_t shade;
    if (colour != BG && bottle_at(x2 - 2 * CELL, y2 - 2 * CELL, s, c, false, &shade)) {
        colour = SHADOW; // the bottle's shadow, a block down and right
    }
    uint16_t bottle;
    *glass = bottle_at(x2, y2, s, c, cap_lit, &bottle);
    return *glass ? bottle : colour;
}

static void draw_text(const item_t *it, int y, uint16_t *line, const bool *under)
{
    if (y < it->y || y >= it->y + 7 * it->scale) {
        return;
    }
    int gy = (y - it->y) / it->scale;
    for (int k = 0; k < it->len; k++) {
        const uint8_t *dots = glyph(it->text[k]);
        if (!dots) {
            continue;
        }
        int x0 = it->x + k * 6 * it->scale;
        for (int col = 0; col < 5; col++) {
            if (!(dots[gy] & (0x10 >> col))) {
                continue;
            }
            for (int p = 0; p < it->scale; p++) {
                int x = x0 + col * it->scale + p;
                if (x >= 0 && x < BOTTLE_W && !(under && under[x / CELL])) {
                    line[x] = it->colour;
                }
            }
        }
    }
}

void bottle_render(const bottle_t *b, uint32_t now, int y0, int rows, uint16_t *out)
{
    static view_t v; // one renderer at a time; too big for a small task's stack
    build(b, now, &v);
    int a = bottle_angle(b, now) >> 4;
    int s = sin256(a), c = sin256(a + 64);
    bool cap_lit = blinking(b, now);
    uint16_t cells[BOTTLE_CELLS_X];
    bool glass[BOTTLE_CELLS_X];
    int cells_row = -1;
    for (int r = 0; r < rows; r++) {
        int y = y0 + r;
        uint16_t *line = out + r * BOTTLE_W;
        if (v.bottle) {
            int cy = y / CELL;
            if (cy != cells_row) {
                cells_row = cy;
                for (int cx = 0; cx < BOTTLE_CELLS_X; cx++) {
                    cells[cx] = cell(b, cx, cy, s, c, cap_lit, v.lit, &glass[cx]);
                }
            }
            for (int x = 0; x < BOTTLE_W; x++) {
                line[x] = cells[x / CELL];
            }
            for (int i = 0; i < v.names_n; i++) {
                draw_text(&v.names[i], y, line, glass); // under the bottle
            }
        } else {
            for (int x = 0; x < BOTTLE_W; x++) {
                line[x] = v.bg;
            }
        }
        for (int i = 0; i < v.n; i++) {
            draw_text(&v.items[i], y, line, NULL);
        }
    }
}
