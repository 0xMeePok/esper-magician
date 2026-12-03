// See shots_core.h. Everything here is whole numbers, so the website's copy
// (src/shots/shotsCore.ts) gets the same pixels. Right shifts of negative
// numbers round down, as they do in JavaScript.
#include "shots_core.h"
#include <string.h>

#define RGB(r, g, b) ((uint16_t)((((r) >> 3) << 11) | (((g) >> 2) << 5) | ((b) >> 3)))

#define WAVE 120   // how fast waves cross the glass, squared, /256
#define SIM_FOAM 9 // bubbles pop this far under the surface
#define GRAVITY 64 // on drops, per step
#define ROCK_MS 3400 // one gentle rock to and fro, so it's never still
#define RISE_K 6     // how hard the liquid is pulled up or down the glass, /256 per step
#define RISE_DAMP 8  // and how much of its speed it loses each step (1/8)

// sin(2 pi i / 256) * 256, rounded.
static const int16_t SIN[256] = {
    0, 6, 13, 19, 25, 31, 38, 44, 50, 56, 62, 68, 74, 80, 86, 92,
    98, 104, 109, 115, 121, 126, 132, 137, 142, 147, 152, 157, 162, 167, 172, 177,
    181, 185, 190, 194, 198, 202, 206, 209, 213, 216, 220, 223, 226, 229, 231, 234,
    237, 239, 241, 243, 245, 247, 248, 250, 251, 252, 253, 254, 255, 255, 256, 256,
    256, 256, 256, 255, 255, 254, 253, 252, 251, 250, 248, 247, 245, 243, 241, 239,
    237, 234, 231, 229, 226, 223, 220, 216, 213, 209, 206, 202, 198, 194, 190, 185,
    181, 177, 172, 167, 162, 157, 152, 147, 142, 137, 132, 126, 121, 115, 109, 104,
    98, 92, 86, 80, 74, 68, 62, 56, 50, 44, 38, 31, 25, 19, 13, 6,
    0, -6, -13, -19, -25, -31, -38, -44, -50, -56, -62, -68, -74, -80, -86, -92,
    -98, -104, -109, -115, -121, -126, -132, -137, -142, -147, -152, -157, -162, -167, -172, -177,
    -181, -185, -190, -194, -198, -202, -206, -209, -213, -216, -220, -223, -226, -229, -231, -234,
    -237, -239, -241, -243, -245, -247, -248, -250, -251, -252, -253, -254, -255, -255, -256, -256,
    -256, -256, -256, -255, -255, -254, -253, -252, -251, -250, -248, -247, -245, -243, -241, -239,
    -237, -234, -231, -229, -226, -223, -220, -216, -213, -209, -206, -202, -198, -194, -190, -185,
    -181, -177, -172, -167, -162, -157, -152, -147, -142, -137, -132, -126, -121, -115, -109, -104,
    -98, -92, -86, -80, -74, -68, -62, -56, -50, -44, -38, -31, -25, -19, -13, -6,
};

// ---- The glass, upright or sideways ----

typedef struct {
    int w, h;
    int cols;          // surface columns, 2 pixels each
    int rest;          // the surface's row at rest: the drink fills the bottom half
    int slope;         // while tilted the surface leans this much per half column (1/256 px)
    int rock;          // and between tips it rocks gently, up to this much
    int push;          // the shove per half column when the glass tips
    int substeps;      // wave steps per step: a wider glass needs more to slosh as fast
    int32_t h_min, h_max;
    int glass_x, glass_y;
    int num_cx, num_y; // the count's centre column and top row
    int band;          // rows the player draws at a time
    int rise;          // with a gyro: how far (px) the liquid runs up the glass when its top dips a tip's worth
} layout_t;

static const layout_t LAYOUTS[2] = {
    // Upright: the drink above the count, the liquid below.
    {170, 320, 85, 160, 165, 22, 7, 2, -140 * 256, 120 * 256, 49, 14, 85, 93, 80, 110},
    // Sideways: the drink and the count side by side over a wide glass.
    {320, 170, 160, 85, 72, 10, 3, 3, -78 * 256, 72 * 256, 61, 11, 210, 19, 40, 55},
};

static const layout_t *layout(const shots_t *s)
{
    return &LAYOUTS[s->turn & 1];
}

// ---- The drinks ----

typedef struct {
    uint8_t bg_top[3], bg_bottom[3]; // the room behind
    uint8_t top[3], bottom[3];       // the liquid just under the surface, and at the bottom
    uint8_t see_through;             // 32ths of the room showing through a clear drink
    uint8_t foam;                    // rows of foam on top; else just a bright surface line
    uint16_t surface, foam_mid, foam_dark;
    uint16_t bubble;                 // 0: none
    uint16_t drop, drop_shine;
    const char *glass[16];           // 18 x 16 pixels, each drawn 4 x 4
    uint16_t colours[8];
} drink_t;

static const drink_t DRINKS[SHOTS_DRINKS] = {
    { // Beer
        {18, 12, 32}, {52, 26, 48}, {252, 178, 38}, {196, 104, 8}, 0, 9,
        RGB(255, 252, 242), RGB(255, 239, 204), RGB(236, 212, 165), RGB(255, 220, 130),
        RGB(252, 190, 60), RGB(255, 244, 210),
        {
            "....33...333......", "..333333333333....", ".33333333333333...", ".13333333333331...",
            ".14434444344341...", ".15555555555551...", ".1525555555551111.", ".1525575555551..1.",
            ".1525555557551..1.", ".1525755555551..1.", ".1525555575551..1.", ".1525555555551111.",
            ".1555555555551....", ".1566666666661....", ".1666666666661....", ".1111111111111....",
        },
        {0, RGB(58, 29, 10), RGB(255, 244, 208), RGB(255, 248, 234), RGB(233, 211, 166), RGB(246, 166, 35),
         RGB(208, 124, 16), RGB(255, 211, 107)},
    },
    { // Tequila: clear, so the room shows through
        {10, 22, 24}, {24, 52, 46}, {236, 242, 222}, {206, 218, 186}, 17, 0,
        RGB(245, 250, 255), 0, 0, RGB(235, 242, 245),
        RGB(226, 238, 242), RGB(255, 255, 255),
        {
            ".............66...", "............6776..", "...........677776.", ".3333333333667776.",
            ".12.........1666..", ".12.........1.....", "..12........1.....", "..12........1.....",
            "..12555555551.....", "..12555555551.....", "...125555551......", "...144444441......",
            "...144444441......", "...11111111.......", "...11111111.......", "..................",
        },
        {0, RGB(190, 214, 224), RGB(255, 255, 255), RGB(250, 250, 250), RGB(222, 208, 150), RGB(246, 238, 200),
         RGB(120, 190, 60), RGB(206, 240, 130)},
    },
    { // Cognac: still, no bubbles
        {24, 12, 8}, {58, 30, 18}, {205, 110, 30}, {120, 48, 10}, 0, 0,
        RGB(255, 196, 96), 0, 0, 0,
        RGB(210, 120, 40), RGB(255, 210, 140),
        {
            ".....1111111......", "....1.......1.....", "...1.........1....", "..12..........1...",
            ".12............1..", ".125555555555551..", ".155555555555561..", ".155555555555661..",
            "..1666666666661...", "..1666666666661...", "...16666666661....", "....111111111.....",
            "........1.........", "........1.........", ".....1111111......", "..................",
        },
        {0, RGB(196, 214, 224), RGB(255, 230, 180), 0, 0, RGB(214, 118, 34), RGB(150, 62, 14), 0},
    },
    { // Blue cocktail: fizzy
        {8, 10, 36}, {26, 20, 70}, {70, 195, 255}, {16, 70, 200}, 0, 0,
        RGB(210, 245, 255), 0, 0, RGB(190, 240, 255),
        RGB(90, 200, 255), RGB(230, 250, 255),
        {
            "..............44..", ".............4774.", "............344...", "111111111113111...",
            ".12555555553551...", "..125555555551....", "...1255555551.....", "....15555551......",
            ".....155551.......", "......1551........", ".......11.........", ".......11.........",
            ".......11.........", ".......11.........", "....11111111......", "..................",
        },
        {0, RGB(196, 214, 224), RGB(255, 255, 255), RGB(120, 80, 40), RGB(230, 30, 60), RGB(70, 195, 255), 0,
         RGB(255, 170, 180)},
    },
};

#define GLASS_SCALE 4
#define GLASS_COLS 18
#define GLASS_ROWS 16

#define WHITE RGB(255, 255, 255)
#define FLASH RGB(255, 214, 64)
#define SHADOW RGB(20, 10, 20)

// From one colour to another as t goes 0..n.
static uint16_t mix(const uint8_t *a, const uint8_t *b, int t, int n)
{
    return RGB((a[0] * (n - t) + b[0] * t) / n, (a[1] * (n - t) + b[1] * t) / n, (a[2] * (n - t) + b[2] * t) / n);
}

// fg over bg, `a` of 32 parts fg.
static uint16_t blend(uint16_t bg, uint16_t fg, uint32_t a)
{
    uint32_t b = (bg | ((uint32_t)bg << 16)) & 0x07E0F81Fu;
    uint32_t f = (fg | ((uint32_t)fg << 16)) & 0x07E0F81Fu;
    uint32_t m = ((f * a + b * (32 - a)) >> 5) & 0x07E0F81Fu;
    return (uint16_t)(m | (m >> 16));
}

// ---- The count: 5 x 7 digits, each pixel 7 x 7 ----

#define NUM_SCALE 7
#define DIGIT_STEP 42 // 35 wide, then 7 apart

static const uint8_t FONT[10][7] = {
    {0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E}, {0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E},
    {0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F}, {0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E},
    {0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02}, {0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E},
    {0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E}, {0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08},
    {0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E}, {0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C},
};

// ---- Groggy: per level (0 none .. 3 the most) ----

static const int SWAY_PX[4] = {0, 4, 7, 10};      // rows slide sideways this far
static const int SWAY_K[4] = {0, 252, 298, 364};  // 65536 / the wave's height in rows
static const uint32_t SWAY_MS[4] = {1, 2600, 2000, 1500};
static const int BOB_PX[4] = {0, 0, 3, 6};        // the whole picture bobs up and down
#define BOB_MS 2900
static const int GHOST_ALPHA[4] = {0, 11, 13, 15}; // double vision, of 32
static const int GHOST_PX[4] = {0, 5, 7, 10};
static const uint32_t GHOST_MS[4] = {1, 3100, 2300, 1700};
static const int SPLIT_PX[4] = {0, 0, 2, 3};      // red and blue drift apart
static const int VIGNETTE[4] = {0, 0, 12, 22};    // darker towards the edges, of 32

static int phase(uint32_t t, uint32_t period)
{
    return (int)(((t % period) * 256) / period);
}

// ---- The payload ----

static int clamp_to(int v, int lo, int hi)
{
    return v < lo ? lo : v > hi ? hi : v;
}

int shots_parse(const uint8_t *p, size_t len, int *drink, int *turn, int *place)
{
    if (len < 12 || memcmp(p, "SHOT", 4) != 0 || (p[4] | p[5] << 8) != 1) {
        return -1;
    }
    *drink = len >= 14 ? clamp_to(p[12], 0, SHOTS_DRINKS - 1) : 0;
    *turn = len >= 14 ? p[13] & 3 : 0;
    *place = len >= 15 ? clamp_to(p[14], 0, SHOTS_PLACES - 1) : 0;
    return clamp_to(p[6] | p[7] << 8, 0, SHOTS_MAX);
}

void shots_pack(int count, int drink, int turn, int place, uint8_t out[SHOTS_PAYLOAD_BYTES])
{
    memset(out, 0, SHOTS_PAYLOAD_BYTES);
    memcpy(out, "SHOT", 4);
    out[4] = 1;
    out[6] = (uint8_t)(count & 0xFF);
    out[7] = (uint8_t)(count >> 8);
    out[12] = (uint8_t)drink;
    out[13] = (uint8_t)turn;
    out[14] = (uint8_t)place;
}

// ---- The liquid ----

static uint32_t rnd(shots_t *s, uint32_t n)
{
    uint32_t x = s->rng;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    s->rng = x;
    return x % n;
}

int shots_width(const shots_t *s)
{
    return layout(s)->w;
}

int shots_height(const shots_t *s)
{
    return layout(s)->h;
}

int shots_band_rows(const shots_t *s)
{
    return layout(s)->band;
}

// The surface's row above column x of the picture.
static int surface(const shots_t *s, int x)
{
    return layout(s)->rest - (s->h[x >> 1] >> 8) - (s->shift >> 8);
}

// Where the surface settles: rocking gently, and leaning hard while tipped or,
// with a gyro, level with the world however the screen leans.
static int32_t target(const shots_t *s, const layout_t *l, int i)
{
    int32_t lean = s->gyro ? s->lean : s->tilt * l->slope;
    return (lean + s->rock) * (2 * i - (l->cols - 1));
}

static void spawn_drop(shots_t *s, int col)
{
    for (int k = 0; k < SHOTS_DROPS; k++) {
        shots_drop_t *d = &s->drops[k];
        if (d->alive) {
            continue;
        }
        // Off a wall it flies into the glass; off the middle, either way.
        int32_t inward = col == 0 ? 1 : col == layout(s)->cols - 1 ? -1 : rnd(s, 2) ? 1 : -1;
        d->x = (col * 2 + 1) * 256;
        d->y = (surface(s, col * 2) - 2) * 256;
        d->vx = inward * (int32_t)(128 + rnd(s, 256));
        d->vy = -(int32_t)(512 + rnd(s, 768));
        d->alive = true;
        return;
    }
}

static void new_bubble(shots_t *s, shots_bubble_t *b, int top)
{
    const layout_t *l = layout(s);
    b->x = (2 + (int32_t)rnd(s, l->w - 4)) * 256;
    b->y = (top + (int32_t)rnd(s, l->h - 2 - top)) * 256;
    b->vy = -(40 + (int32_t)rnd(s, 80));
}

// A still glass of it, as poured.
static void pour(shots_t *s)
{
    memset(s->h, 0, sizeof(s->h));
    memset(s->v, 0, sizeof(s->v));
    memset(s->drops, 0, sizeof(s->drops));
    for (int k = 0; k < SHOTS_BUBBLES; k++) {
        new_bubble(s, &s->bubbles[k], layout(s)->rest + 10);
    }
}

void shots_init(shots_t *s, int count, uint32_t seed, int drink, int turn)
{
    memset(s, 0, sizeof(*s));
    s->rng = seed ? seed : 0x9E3779B9u;
    s->count = clamp_to(count, 0, SHOTS_MAX);
    s->drink = clamp_to(drink, 0, SHOTS_DRINKS - 1);
    s->turn = turn & 3;
    pour(s);
}

void shots_set_look(shots_t *s, int drink, int turn)
{
    bool reshaped = ((turn ^ s->turn) & 1) != 0;
    s->drink = clamp_to(drink, 0, SHOTS_DRINKS - 1);
    s->turn = turn & 3;
    if (reshaped) {
        s->tilt = 0;
        pour(s);
    }
}

int shots_level(int count)
{
    return count >= 8 ? 3 : count >= 6 ? 2 : count >= 3 ? 1 : 0;
}

// Waves: each column is pulled toward its neighbours (the surface wants to be
// flat, or to lean while tilted). The walls reflect them.
static void substep(shots_t *s, const layout_t *l)
{
    int n = l->cols;
    int32_t e[SHOTS_MAX_COLS], v[SHOTS_MAX_COLS];
    for (int i = 0; i < n; i++) {
        e[i] = s->h[i] - target(s, l, i);
    }
    for (int i = 0; i < n; i++) {
        int32_t left = i > 0 ? e[i - 1] : e[i];
        int32_t right = i < n - 1 ? e[i + 1] : e[i];
        s->v[i] += ((left + right - 2 * e[i]) * WAVE) >> 8;
    }
    // A little stickiness smooths out ripples too fine to look like liquid.
    for (int i = 0; i < n; i++) {
        int32_t left = i > 0 ? s->v[i - 1] : s->v[i];
        int32_t right = i < n - 1 ? s->v[i + 1] : s->v[i];
        v[i] = s->v[i] + ((left + right - 2 * s->v[i]) >> 3);
    }
    for (int i = 0; i < n; i++) {
        s->v[i] = v[i] - v[i] / 100;
        s->h[i] += s->v[i];
    }
}

static void step(shots_t *s)
{
    const layout_t *l = layout(s);
    int n = l->cols;
    s->rock = (l->rock * SIN[phase(s->t_ms, ROCK_MS)]) >> 8;
    // With a gyro the level rises up the glass as its top dips, and falls back,
    // overshooting a little like a real one.
    int32_t goal = s->gyro && s->rise > 0 ? l->rise * (s->rise > 256 ? 256 : s->rise) : 0;
    s->shift_v += ((goal - s->shift) * RISE_K) >> 8;
    s->shift_v -= s->shift_v / RISE_DAMP;
    s->shift += s->shift_v;
    if (s->shift < 0) { // the bottom of the glass
        s->shift = 0;
        s->shift_v = 0;
    } else if (s->shift > l->rest * 256) { // the rim
        s->shift = l->rest * 256;
        s->shift_v = 0;
    }
    for (int k = 0; k < l->substeps; k++) {
        substep(s, l);
    }
    // The same amount of liquid throughout: rounding mustn't let it creep.
    int32_t sum = 0;
    for (int i = 0; i < n; i++) {
        sum += s->h[i] - target(s, l, i);
    }
    int32_t mean = sum / n;
    for (int i = 0; i < n; i++) {
        int32_t h = s->h[i] - mean;
        s->h[i] = h < l->h_min ? l->h_min : h > l->h_max ? l->h_max : h;
    }
    s->steps++;

    // Never quite still: ripples run across it too.
    if (s->steps % 6 == 0) {
        int i = 2 + (int)rnd(s, (uint32_t)(n - 4));
        int32_t k = (int32_t)rnd(s, 161) - 80;
        s->v[i] += 2 * k;
        s->v[i - 1] -= k;
        s->v[i + 1] -= k;
    }
    // Liquid racing up a wall throws drops.
    for (int side = 0; side < 2; side++) {
        int col = side ? n - 1 : 0;
        if (s->v[col] > 260 && s->h[col] > 20 * 256 && rnd(s, 4) == 0) {
            spawn_drop(s, col);
        }
    }
    for (int k = 0; k < SHOTS_DROPS; k++) {
        shots_drop_t *d = &s->drops[k];
        if (!d->alive) {
            continue;
        }
        d->vy += GRAVITY;
        d->x += d->vx;
        d->y += d->vy;
        int px = d->x >> 8;
        int py = d->y >> 8;
        if (px < 0 || px >= l->w || py >= l->h || (d->vy > 0 && py >= surface(s, px))) {
            d->alive = false;
        }
    }
    for (int k = 0; k < SHOTS_BUBBLES; k++) {
        shots_bubble_t *b = &s->bubbles[k];
        b->y += b->vy;
        b->x += SIN[(s->steps * 4 + (uint32_t)k * 37) & 255] >> 2;
        if (b->x < 2 * 256) {
            b->x = 2 * 256;
        }
        if (b->x > (l->w - 3) * 256) {
            b->x = (l->w - 3) * 256;
        }
        if ((b->y >> 8) <= surface(s, b->x >> 8) + SIM_FOAM) {
            new_bubble(s, b, l->h - 62);
        }
    }
    s->t_ms += SHOTS_STEP_MS;
}

void shots_advance(shots_t *s, uint32_t t_ms)
{
    // Far behind (the page was hidden): skip ahead rather than catch up.
    if (t_ms > s->t_ms + 2000) {
        s->t_ms = t_ms - 2000;
    }
    while (s->t_ms + SHOTS_STEP_MS <= t_ms) {
        step(s);
    }
}

bool shots_set_tilt(shots_t *s, bool tilted)
{
    if (!tilted) {
        s->tilt = 0; // it rushes back level
        return false;
    }
    if (s->tilt) {
        return false;
    }
    const layout_t *l = layout(s);
    int32_t across = s->lean < 0 ? -s->lean : s->lean;
    int32_t along = s->rise < 0 ? -s->rise : s->rise;
    if (s->gyro && along > across) {
        // Tipped towards the top, as if drinking it: the liquid surges up the
        // glass and splashes over. Towards the bottom: it slams down, the
        // middle dropping and the sides leaping up.
        s->tilt = s->rise > 0 ? 2 : -2;
        if (s->rise > 0) {
            s->shift_v += l->rise * 256 / 12;
        } else {
            for (int i = 0; i < l->cols; i++) {
                int32_t off = 2 * i - (l->cols - 1);
                s->v[i] += l->push * ((off < 0 ? -off : off) - l->cols / 2);
            }
        }
        for (int k = 0; k < 8; k++) {
            spawn_drop(s, (int)rnd(s, (uint32_t)l->cols));
        }
    } else {
        // Without a gyro (the website's preview) there's no telling which way: pick a side.
        int dir = s->lean > 0 ? 1 : s->lean < 0 ? -1 : rnd(s, 2) ? 1 : -1;
        s->tilt = dir;
        for (int i = 0; i < l->cols; i++) {
            s->v[i] += dir * l->push * (2 * i - (l->cols - 1));
        }
        for (int k = 0; k < 8; k++) {
            spawn_drop(s, dir > 0 ? l->cols - 1 : 0);
        }
    }
    if (s->count < SHOTS_MAX) {
        s->count++;
    }
    s->flash_until = s->t_ms + SHOTS_FLASH_MS;
    return true;
}

void shots_set_lean(shots_t *s, int lean, int rise)
{
    s->lean = clamp_to(lean, -512, 512);
    s->rise = clamp_to(rise, -512, 512);
    s->gyro = true;
}

void shots_set_count(shots_t *s, int count)
{
    s->count = clamp_to(count, 0, SHOTS_MAX);
    s->flash_until = s->t_ms + SHOTS_FLASH_MS;
}

// ---- Drawing ----

static void draw_digits(const shots_t *s, const layout_t *l, int y, uint16_t *row, int ox, int oy,
                        uint16_t colour, int bold)
{
    int n = s->count >= 100 ? 3 : s->count >= 10 ? 2 : 1;
    int digits[3];
    for (int k = 0, v = s->count; k < n; k++, v /= 10) {
        digits[n - 1 - k] = v % 10;
    }
    int x0 = l->num_cx - (n * DIGIT_STEP - (DIGIT_STEP - 5 * NUM_SCALE)) / 2 + ox;
    for (int r = 0; r < 7; r++) {
        int ry = l->num_y + oy + r * NUM_SCALE;
        if (y < ry - bold || y >= ry + NUM_SCALE + bold) {
            continue;
        }
        for (int k = 0; k < n; k++) {
            uint8_t bits = FONT[digits[k]][r];
            for (int c = 0; c < 5; c++) {
                if (!(bits & (0x10 >> c))) {
                    continue;
                }
                int from = x0 + k * DIGIT_STEP + c * NUM_SCALE - bold;
                int to = from + NUM_SCALE + 2 * bold;
                for (int x = from < 0 ? 0 : from; x < to && x < l->w; x++) {
                    row[x] = colour;
                }
            }
        }
    }
}

// Row y of the picture before any wobble.
static void scene_row(const shots_t *s, int y, uint16_t *row, const int16_t *surf)
{
    const layout_t *l = layout(s);
    const drink_t *d = &DRINKS[s->drink];
    uint16_t bg = mix(d->bg_top, d->bg_bottom, y, l->h - 1);
    // The liquid darkens with depth, in steps like pixel art. Risen up the
    // glass (with a gyro) it takes its colours with it, still full to the bottom.
    int shift = s->shift >> 8;
    int span = l->h - 1 - (l->rest - 60);
    int top = l->rest - 60 - shift;
    int band = y < top ? 0 : ((y - top) >> 3) << 3;
    uint16_t liquid = mix(d->top, d->bottom, band > span ? span : band, span);
    if (d->see_through) {
        liquid = blend(bg, liquid, 32u - d->see_through);
    }
    for (int x = 0; x < l->w; x++) {
        int depth = y - surf[x];
        uint16_t c = bg;
        if (depth >= 0) {
            if (depth < 2) {
                c = d->surface;
            } else if (depth < d->foam) {
                c = depth >= 5 && (((x >> 1) + (y >> 1)) & 1) ? d->foam_dark : d->foam_mid;
            } else {
                c = liquid;
            }
        }
        row[x] = c;
    }
    if (d->bubble) {
        int below = d->foam > 2 ? d->foam : 2;
        for (int k = 0; k < SHOTS_BUBBLES; k++) {
            int bx = s->bubbles[k].x >> 8;
            int by = s->bubbles[k].y >> 8;
            if ((y == by || y == by + 1) && by >= surf[bx] + below) {
                row[bx] = d->bubble;
                row[bx + 1] = d->bubble;
            }
        }
    }
    for (int k = 0; k < SHOTS_DROPS; k++) {
        const shots_drop_t *p = &s->drops[k];
        if (!p->alive) {
            continue;
        }
        int dx = (p->x >> 8) - 1;
        int dy = (p->y >> 8) - 1;
        if (y < dy || y >= dy + 3) {
            continue;
        }
        for (int x = dx; x < dx + 3; x++) {
            if (x >= 0 && x < l->w) {
                row[x] = y == dy && x == dx ? d->drop_shine : d->drop;
            }
        }
    }
    if (y >= l->glass_y && y < l->glass_y + GLASS_ROWS * GLASS_SCALE) {
        const char *line = d->glass[(y - l->glass_y) / GLASS_SCALE];
        for (int c = 0; c < GLASS_COLS; c++) {
            if (line[c] == '.') {
                continue;
            }
            uint16_t colour = d->colours[line[c] - '0'];
            for (int x = l->glass_x + c * GLASS_SCALE; x < l->glass_x + (c + 1) * GLASS_SCALE; x++) {
                row[x] = colour;
            }
        }
    }
    // A new count flashes, bold.
    int bold = s->t_ms < s->flash_until ? 1 : 0;
    uint16_t colour = WHITE;
    if (bold) {
        uint32_t since = s->t_ms + SHOTS_FLASH_MS - s->flash_until;
        colour = (since / 120) & 1 ? WHITE : FLASH;
    }
    draw_digits(s, l, y, row, 3, 3, SHADOW, bold);
    draw_digits(s, l, y, row, 0, 0, colour, bold);
}

static inline uint16_t at(const uint16_t *line, int x, int w)
{
    return line[x < 0 ? 0 : x >= w ? w - 1 : x];
}

// The pixel at x, with red taken from `split` to the right and blue from as
// far to the left.
static inline uint16_t at_split(const uint16_t *line, int x, int split, int w)
{
    uint16_t c = at(line, x, w);
    if (!split) {
        return c;
    }
    return (at(line, x + split, w) & 0xF800) | (c & 0x07E0) | (at(line, x - split, w) & 0x001F);
}

static inline int clamp_row(int y, int rows)
{
    return y < 0 ? 0 : y >= rows ? rows - 1 : y;
}

// How far from the middle, squared: 0 there, 64 halfway along an edge.
static int edge(int v, int n)
{
    int d = 2 * v - (n - 1);
    return d * d * 64 / ((n - 1) * (n - 1));
}

void shots_render(const shots_t *s, int y0, int rows, uint16_t *out, int row_step, int x_step,
                  uint16_t *scratch)
{
    const layout_t *l = layout(s);
    int w = l->w;
    int16_t surf[SHOTS_SCREEN_H]; // the wider way round; small, as this runs on task stacks
    for (int x = 0; x < w; x++) {
        surf[x] = (int16_t)surface(s, x);
    }
    int level = shots_level(s->count);
    if (level == 0) {
        uint16_t row[SHOTS_SCREEN_H];
        for (int r = 0; r < rows; r++) {
            scene_row(s, y0 + r, row, surf);
            uint16_t *o = out + r * row_step;
            for (int x = 0; x < w; x++, o += x_step) {
                *o = row[x];
            }
        }
        return;
    }

    // The picture with room above and below, then each row read back wobbled.
    int span = rows + 2 * SHOTS_MARGIN;
    for (int r = 0; r < span; r++) {
        int y = y0 - SHOTS_MARGIN + r;
        scene_row(s, y < 0 ? 0 : y >= l->h ? l->h - 1 : y, scratch + r * w, surf);
    }
    uint32_t t = s->t_ms;
    int sway = phase(t, SWAY_MS[level]);
    int bob = (BOB_PX[level] * SIN[phase(t, BOB_MS)]) >> 8;
    int ghost = phase(t, GHOST_MS[level]);
    int gx = (GHOST_PX[level] * SIN[(ghost + 64) & 255]) >> 8;
    int gy = (GHOST_PX[level] * SIN[ghost]) >> 8;
    int alpha = GHOST_ALPHA[level];
    int split = SPLIT_PX[level];
    int vignette = VIGNETTE[level];
    // Darker towards the edges and most in the corners: worked out once here,
    // not for every pixel.
    int16_t ex[SHOTS_SCREEN_H];
    uint8_t shade[105];
    if (vignette) {
        for (int x = 0; x < w; x++) {
            ex[x] = (int16_t)edge(x, w);
        }
        for (int e = 0; e < 105; e++) {
            int dark = vignette * e / 104;
            shade[e] = (uint8_t)(32 - (dark > vignette ? vignette : dark));
        }
    }
    // Where every sample a pixel reads lies on the row, no clamping is needed:
    // most of each row. Same pixels either way.
    int reach_left = split + (alpha && gx < 0 ? -gx : 0);
    int reach_right = split + (alpha && gx > 0 ? gx : 0);
    for (int r = 0; r < rows; r++) {
        int y = y0 + r;
        int shift = (SWAY_PX[level] * SIN[(sway + ((y * SWAY_K[level]) >> 8)) & 255]) >> 8;
        int sy = r + SHOTS_MARGIN + bob;
        const uint16_t *src = scratch + clamp_row(sy, span) * w;
        const uint16_t *twin = scratch + clamp_row(sy + gy, span) * w;
        int ey = edge(y, l->h) - 24;
        int inner_from = shift + reach_left;
        int inner_to = w - 1 + shift - reach_right; // inclusive
        if (inner_from < 0) {
            inner_from = 0;
        }
        if (inner_to > w - 1) {
            inner_to = w - 1;
        }
        uint16_t *o = out + r * row_step;
        for (int x = 0; x < w; x++, o += x_step) {
            int sx = x - shift;
            uint16_t c;
            if (x >= inner_from && x <= inner_to) {
                c = src[sx];
                if (split) {
                    c = (src[sx + split] & 0xF800) | (c & 0x07E0) | (src[sx - split] & 0x001F);
                }
                if (alpha) {
                    int tx = sx + gx;
                    uint16_t g = twin[tx];
                    if (split) {
                        g = (twin[tx + split] & 0xF800) | (g & 0x07E0) | (twin[tx - split] & 0x001F);
                    }
                    if (g != c) { // the same colour blends to itself
                        c = blend(c, g, (uint32_t)alpha);
                    }
                }
            } else {
                c = at_split(src, sx, split, w);
                if (alpha) {
                    uint16_t g = at_split(twin, sx + gx, split, w);
                    if (g != c) {
                        c = blend(c, g, (uint32_t)alpha);
                    }
                }
            }
            if (vignette) {
                int e = ex[x] + ey;
                if (e > 0) {
                    c = blend(0, c, shade[e]);
                }
            }
            *o = c;
        }
    }
}

shots_place_t shots_place(const shots_t *s, int y0, int rows)
{
    const int W = SHOTS_SCREEN_W, H = SHOTS_SCREEN_H;
    switch (s->turn) {
    case 1: // sideways, pins on the right: the picture's top-left is the screen's top-right
        return (shots_place_t){W - y0 - rows, 0, rows, H, rows - 1, -1, rows};
    case 2: // upside down
        return (shots_place_t){0, H - y0 - rows, W, rows, rows * W - 1, -W, -1};
    case 3: // sideways, pins on the left: the picture's top-left is the screen's bottom-left
        return (shots_place_t){y0, 0, rows, H, (H - 1) * rows, 1, -rows};
    default:
        return (shots_place_t){0, y0, W, rows, 0, W, 1};
    }
}
