// See guess_core.h. Everything here is whole numbers, so the website's copy
// (src/guess/guessCore.ts) gets the same pixels.
#include "guess_core.h"
#include <string.h>

#define RGB(r, g, b) ((uint16_t)((((r) >> 3) << 11) | (((g) >> 2) << 5) | ((b) >> 3)))

#define BG_DECKS RGB(48, 26, 96)
#define BG_COUNT RGB(24, 64, 150)
#define BG_PLAY RGB(14, 18, 38)
#define BG_GOT RGB(36, 150, 72)
#define BG_PASS RGB(226, 120, 32)
#define BG_TIME RGB(176, 36, 52)
#define WHITE RGB(255, 255, 255)
#define DIM RGB(170, 170, 200)
#define GOLD RGB(255, 210, 63)
#define MINT RGB(130, 232, 160)
#define BAR RGB(60, 200, 100)
#define BAR_LOW RGB(240, 140, 40)
#define BAR_ROWS 6

// ---- Letters: 5 x 7 dots, as on the clock and the proximity screen ----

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

// In the order of GUESS_MARKS: ! ' & ? , . : - + / ( ) "
static const uint8_t MARKS[13][7] = {
    {0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04}, {0x04, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00},
    {0x0C, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0D}, {0x0E, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04},
    {0x00, 0x00, 0x00, 0x00, 0x0C, 0x04, 0x08}, {0x00, 0x00, 0x00, 0x00, 0x00, 0x0C, 0x0C},
    {0x00, 0x0C, 0x0C, 0x00, 0x0C, 0x0C, 0x00}, {0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00},
    {0x00, 0x04, 0x04, 0x1F, 0x04, 0x04, 0x00}, {0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x00},
    {0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02}, {0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08},
    {0x0A, 0x0A, 0x00, 0x00, 0x00, 0x00, 0x00},
};

// The dots for a letter, or NULL for a space (or anything the font hasn't).
static const uint8_t *glyph(uint8_t c)
{
    if (c >= '0' && c <= '9') {
        return DIGITS[c - '0'];
    }
    if (c >= 'A' && c <= 'Z') {
        return LETTERS[c - 'A'];
    }
    const char *mark = c ? strchr(GUESS_MARKS, c) : NULL;
    return mark ? MARKS[mark - GUESS_MARKS] : NULL;
}

// ---- The payload ----

bool guess_parse(const uint8_t *p, size_t len, guess_deck_t *d)
{
    memset(d, 0, sizeof(*d));
    if (len < 9 || len > GUESS_MAX_BYTES || memcmp(p, "GUES", 4) != 0 || (p[4] | p[5] << 8) != 1) {
        return false;
    }
    int decks = p[8];
    if (decks < 1 || decks > GUESS_MAX_DECKS) {
        return false;
    }
    size_t at = 9;
    int total = 0;
    for (int k = 0; k < decks; k++) {
        int n = at < len ? p[at] : 0;
        if (n < 1 || n > GUESS_MAX_NAME || at + 1 + n >= len) {
            return false;
        }
        d->name_at[k] = (uint16_t)(at + 1);
        d->name_len[k] = (uint8_t)n;
        at += 1 + n;
        int words = p[at++];
        if (words < 1 || words > GUESS_MAX_WORDS || total + words > GUESS_MAX_TOTAL) {
            return false;
        }
        d->first[k] = (uint16_t)total;
        d->count[k] = (uint16_t)words;
        for (int w = 0; w < words; w++) {
            int m = at < len ? p[at] : 0;
            if (m < 1 || m > GUESS_MAX_WORD || at + 1 + m > len) {
                return false;
            }
            d->word_at[total++] = (uint16_t)at;
            at += 1 + m;
        }
    }
    d->data = p;
    d->turn = p[6] == 3 ? 3 : 1;
    int seconds = p[7];
    d->seconds = seconds < GUESS_MIN_SECONDS ? GUESS_MIN_SECONDS : seconds > GUESS_MAX_SECONDS ? GUESS_MAX_SECONDS : seconds;
    d->decks = decks;
    return true;
}

// ---- The game ----

static uint32_t rnd(guess_t *g, uint32_t n)
{
    uint32_t x = g->rng;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    g->rng = x;
    return x % n;
}

void guess_init(guess_t *g, const guess_deck_t *deck, uint32_t seed)
{
    memset(g, 0, sizeof(*g));
    g->deck = deck;
    g->rng = seed ? seed : 0x9E3779B9u;
    g->phase = GUESS_MENU;
}

static void shuffle(guess_t *g)
{
    int n = g->deck->count[g->pick];
    for (int i = 0; i < n; i++) {
        g->order[i] = (uint8_t)i;
    }
    for (int i = n - 1; i > 0; i--) {
        int j = (int)rnd(g, (uint32_t)(i + 1));
        uint8_t t = g->order[i];
        g->order[i] = g->order[j];
        g->order[j] = t;
    }
    g->dealt = 0;
}

// The next word, shuffling the deck again once every word has been shown.
static void deal(guess_t *g)
{
    if (g->dealt >= g->deck->count[g->pick]) {
        shuffle(g);
    }
    g->word = g->order[g->dealt++];
}

static void start_round(guess_t *g, uint32_t now)
{
    shuffle(g);
    g->got_n = g->passed_n = 0;
    deal(g);
    g->phase = GUESS_PLAY;
    g->since = now;
    g->ends = now + (uint32_t)g->deck->seconds * 1000;
}

static void answer(guess_t *g, uint32_t now, bool got)
{
    if (got) {
        if (g->got_n < GUESS_MAX_KEPT) {
            g->got[g->got_n] = (uint8_t)g->word;
        }
        g->got_n++;
    } else {
        if (g->passed_n < GUESS_MAX_KEPT) {
            g->passed[g->passed_n] = (uint8_t)g->word;
        }
        g->passed_n++;
    }
    g->phase = got ? GUESS_GOT : GUESS_PASSED;
    g->since = now;
    g->ready = false;
}

// How it's held: 0 between, 1 level and steady (upright on a forehead), 2 face
// down, 3 face up, 4 tilted right, 5 tilted left.
static int how_held(int facing, int tilt)
{
    if (facing == GUESS_NO_FACING) {
        return 0;
    }
    if (facing <= -GUESS_TIP_DEG) {
        return 2;
    }
    if (facing >= GUESS_TIP_DEG) {
        return 3;
    }
    if (tilt >= GUESS_TILT_DEG) {
        return 4;
    }
    if (tilt <= -GUESS_TILT_DEG) {
        return 5;
    }
    bool level = facing >= -GUESS_LEVEL_DEG && facing <= GUESS_LEVEL_DEG;
    return level && tilt >= -GUESS_LEVEL_DEG && tilt <= GUESS_LEVEL_DEG ? 1 : 0;
}

void guess_tick(guess_t *g, uint32_t now, int facing, int tilt)
{
    if (facing != GUESS_NO_FACING) {
        g->gyro = true;
    }
    int held = how_held(facing, tilt);
    if (held != g->held) {
        g->held = held;
        g->held_since = now;
    }
    uint32_t held_ms = now - g->held_since;
    if (held == 1) {
        g->ready = true;
    }
    switch (g->phase) {
    case GUESS_MENU:
        if (g->ready && held >= 4 && held_ms >= GUESS_GESTURE_MS) {
            g->pick = (g->pick + (held == 4 ? 1 : g->deck->decks - 1)) % g->deck->decks;
            g->since = now;
            g->ready = false;
        } else if (held == 1 && held_ms >= GUESS_START_MS) {
            g->phase = GUESS_COUNTDOWN;
            g->since = now;
        }
        break;
    case GUESS_COUNTDOWN:
        if (now - g->since >= GUESS_COUNT_MS) {
            start_round(g, now);
        }
        break;
    case GUESS_PLAY:
        if (now >= g->ends) {
            g->phase = GUESS_TIME;
            g->since = now;
        } else if (g->ready && held >= 2 && held_ms >= GUESS_GESTURE_MS) {
            answer(g, now, held == 2);
        }
        break;
    case GUESS_GOT:
    case GUESS_PASSED:
        if (now - g->since >= GUESS_FLASH_MS) {
            if (now >= g->ends) {
                g->phase = GUESS_TIME;
            } else {
                deal(g);
                g->phase = GUESS_PLAY;
            }
            g->since = now;
        }
        break;
    case GUESS_TIME:
        if (now - g->since >= GUESS_TIME_MS) {
            g->phase = GUESS_SCORE;
            g->since = now;
        }
        break;
    case GUESS_SCORE:
        if ((g->ready && held >= 4 && held_ms >= GUESS_GESTURE_MS) || now - g->since >= GUESS_IDLE_MS) {
            g->phase = GUESS_MENU;
            g->since = now;
            g->ready = false;
        }
        break;
    }
}

static int seconds_left(const guess_t *g, uint32_t now)
{
    return now >= g->ends ? 0 : (int)((g->ends - now + 999) / 1000);
}

#define PER_PAGE 12 // words on a page of the score: two columns of six

static int score_entries(const guess_t *g)
{
    return (g->got_n < GUESS_MAX_KEPT ? g->got_n : GUESS_MAX_KEPT) +
           (g->passed_n < GUESS_MAX_KEPT ? g->passed_n : GUESS_MAX_KEPT);
}

static int score_page(const guess_t *g, uint32_t now)
{
    int pages = (score_entries(g) + PER_PAGE - 1) / PER_PAGE;
    return pages > 1 ? (int)((now - g->since) / GUESS_PAGE_MS) % pages : 0;
}

uint32_t guess_key(const guess_t *g, uint32_t now)
{
    int clock = 0;
    if (g->phase == GUESS_COUNTDOWN) {
        clock = (int)((now - g->since) / 1000);
    } else if (g->phase == GUESS_PLAY) {
        clock = seconds_left(g, now);
    } else if (g->phase == GUESS_SCORE) {
        clock = score_page(g, now);
    }
    int parts[7] = {(int)g->phase, g->pick, g->word, g->got_n, g->passed_n, g->gyro ? 1 : 0, clock};
    uint32_t h = 2166136261u;
    for (int k = 0; k < 7; k++) {
        h = (h ^ (uint32_t)parts[k]) * 16777619u;
    }
    return h;
}

// ---- Drawing ----

typedef struct {
    const uint8_t *text;
    int len, x, y, scale;
    uint16_t colour;
} item_t;

#define MAX_ITEMS 24

typedef struct {
    uint16_t bg;
    int bar_w;
    uint16_t bar_colour;
    item_t items[MAX_ITEMS];
    int n;
    uint8_t buf[4][16]; // numbers written out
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
    int start[6], count[6];
    for (int hard = 0; hard < 2; hard++) {
        for (int s = top; s >= 2; s--) {
            int per = (w + s) / (6 * s);
            int max = (h + 2 * s) / (9 * s);
            max = max > 6 ? 6 : max;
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

static int number(uint8_t *out, const char *before, int n)
{
    int len = 0;
    while (*before) {
        out[len++] = (uint8_t)*before++;
    }
    uint8_t digits[10];
    int k = 0;
    do {
        digits[k++] = (uint8_t)('0' + n % 10);
        n /= 10;
    } while (n > 0);
    while (k > 0) {
        out[len++] = digits[--k];
    }
    return len;
}

#define TEXT(s) (const uint8_t *)(s), (int)(sizeof(s) - 1)

static void build(const guess_t *g, uint32_t now, view_t *v)
{
    const guess_deck_t *d = g->deck;
    v->n = 0;
    v->bar_w = 0;
    v->bar_colour = BAR;
    switch (g->phase) {
    case GUESS_MENU: {
        v->bg = BG_DECKS;
        int n = number(v->buf[0], "DECK ", g->pick + 1);
        v->buf[0][n] = '/';
        n = n + 1 + number(v->buf[0] + n + 1, "", d->decks);
        block(v, v->buf[0], n, 0, 8, GUESS_W, 16, 2, DIM);
        block(v, d->data + d->name_at[g->pick], d->name_len[g->pick], 10, 30, GUESS_W - 20, 90, 6, WHITE);
        if (!g->gyro) {
            block(v, TEXT("NO GYRO BOARD"), 0, 126, GUESS_W, 16, 2, GOLD);
        } else if (d->decks > 1) {
            block(v, TEXT("TILT LEFT/RIGHT: DECKS"), 0, 126, GUESS_W, 16, 2, DIM);
        }
        block(v, TEXT("HOLD STEADY TO START"), 0, 148, GUESS_W, 16, 2, GOLD);
        break;
    }
    case GUESS_COUNTDOWN: {
        v->bg = BG_COUNT;
        int left = 3 - (int)((now - g->since) / 1000);
        int n = number(v->buf[0], "", left < 1 ? 1 : left);
        block(v, TEXT("GET READY"), 0, 12, GUESS_W, 16, 2, DIM);
        block(v, v->buf[0], n, 0, 40, GUESS_W, 110, 12, WHITE);
        break;
    }
    case GUESS_PLAY: {
        v->bg = BG_PLAY;
        uint32_t left = now >= g->ends ? 0 : g->ends - now;
        uint32_t total = (uint32_t)d->seconds * 1000;
        v->bar_w = (int)(GUESS_W * left / total);
        v->bar_colour = left > 10000 ? BAR : BAR_LOW;
        int n = number(v->buf[0], "+", g->got_n);
        add(v, v->buf[0], n, 8, 14, 2, MINT);
        n = number(v->buf[1], "", seconds_left(g, now));
        add(v, v->buf[1], n, GUESS_W - 8 - (n * 12 - 2), 14, 2, WHITE);
        uint16_t at = d->word_at[d->first[g->pick] + g->word];
        block(v, d->data + at + 1, d->data[at], 10, 36, GUESS_W - 20, 126, 7, WHITE);
        break;
    }
    case GUESS_GOT:
        v->bg = BG_GOT;
        block(v, TEXT("GOT IT!"), 0, 0, GUESS_W, GUESS_H, 7, WHITE);
        break;
    case GUESS_PASSED:
        v->bg = BG_PASS;
        block(v, TEXT("PASS"), 0, 0, GUESS_W, GUESS_H, 7, WHITE);
        break;
    case GUESS_TIME:
        v->bg = BG_TIME;
        block(v, TEXT("TIME'S UP!"), 0, 0, GUESS_W, GUESS_H, 7, WHITE);
        break;
    case GUESS_SCORE: {
        v->bg = BG_DECKS;
        int n = number(v->buf[0], "SCORE ", g->got_n);
        add(v, v->buf[0], n, 8, 10, 3, GOLD);
        add(v, TEXT("TILT: DECKS"), GUESS_W - 8 - (11 * 12 - 2), 14, 2, DIM);
        int got = g->got_n < GUESS_MAX_KEPT ? g->got_n : GUESS_MAX_KEPT;
        int entries = score_entries(g);
        if (!entries) {
            block(v, TEXT("NO WORDS"), 0, 60, GUESS_W, 60, 3, DIM);
            break;
        }
        int from = score_page(g, now) * PER_PAGE;
        for (int k = from; k < entries && k < from + PER_PAGE; k++) {
            bool won = k < got;
            int word = won ? g->got[k] : g->passed[k - got];
            uint16_t at = d->word_at[d->first[g->pick] + word];
            int len = d->data[at] < 12 ? d->data[at] : 12;
            int slot = k - from;
            add(v, d->data + at + 1, len, 8 + (slot / 6) * 160, 48 + (slot % 6) * 20, 2, won ? MINT : DIM);
        }
        break;
    }
    }
}

void guess_render(const guess_t *g, uint32_t now, int y0, int rows, uint16_t *out, int row_step, int x_step)
{
    static view_t v; // one renderer at a time; too big for a small task's stack
    build(g, now, &v);
    uint16_t line[GUESS_W];
    for (int r = 0; r < rows; r++) {
        int y = y0 + r;
        for (int x = 0; x < GUESS_W; x++) {
            line[x] = x < v.bar_w && y < BAR_ROWS ? v.bar_colour : v.bg;
        }
        for (int i = 0; i < v.n; i++) {
            const item_t *it = &v.items[i];
            if (y < it->y || y >= it->y + 7 * it->scale) {
                continue;
            }
            int gy = (y - it->y) / it->scale;
            for (int k = 0; k < it->len; k++) {
                const uint8_t *dots = glyph(it->text[k]);
                if (!dots) {
                    continue;
                }
                int x0 = it->x + k * 6 * it->scale;
                for (int c = 0; c < 5; c++) {
                    if (!(dots[gy] & (0x10 >> c))) {
                        continue;
                    }
                    for (int p = 0; p < it->scale; p++) {
                        int x = x0 + c * it->scale + p;
                        if (x >= 0 && x < GUESS_W) {
                            line[x] = it->colour;
                        }
                    }
                }
            }
        }
        uint16_t *o = out + r * row_step;
        for (int x = 0; x < GUESS_W; x++, o += x_step) {
            *o = line[x];
        }
    }
}

guess_place_t guess_place(int turn, int y0, int rows)
{
    const int W = 170, H = 320;
    if (turn == 3) { // pins on the left: the picture's top-left is the screen's bottom-left
        return (guess_place_t){y0, 0, rows, H, (H - 1) * rows, 1, -rows};
    }
    // pins on the right: the picture's top-left is the screen's top-right
    return (guess_place_t){W - y0 - rows, 0, rows, H, rows - 1, -1, rows};
}
