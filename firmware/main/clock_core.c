// See clock_core.h. Whole numbers only, so the website's copy
// (src/clock/clockCore.ts) gets the same pixels.
#include "clock_core.h"
#include <string.h>

#define RGB(r, g, b) ((uint16_t)((((r) >> 3) << 11) | (((g) >> 2) << 5) | ((b) >> 3)))

#define DIGITS RGB(255, 255, 255)
#define ACCENT RGB(45, 212, 191)
#define DATE RGB(150, 162, 188)

// 5 x 7 letters: digits, A to Z, '-', and ' '.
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

static const uint8_t *glyph(char c)
{
    if (c >= '0' && c <= '9') {
        return DIGIT_FONT[c - '0'];
    }
    if (c >= 'A' && c <= 'Z') {
        return LETTER_FONT[c - 'A'];
    }
    return c == '-' ? DASH : NULL;
}

static const char *const WEEKDAYS[7] = {"SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"};
static const char *const MONTHS[12] = {"JAN", "FEB", "MAR", "APR", "MAY", "JUN",
                                       "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"};

// ---- Layout: where each part sits, and how big its letters are ----

typedef struct {
    int top, scale, step; // letters are 5 x 7 dots of `scale` pixels, `step` apart
    int middle;           // the x the line is centred on
} line_t;

#define DOTS_SIZE 10

typedef struct {
    int w, h;
    line_t hours, minutes, detail, date_1, date_2;
    bool one_date_line; // the day and the date on one line, in date_1
    int dots_x[2], dots_y[2];
} layout_t;

// Upright: hours over minutes, the separator's dots side by side between them.
static const layout_t TALL = {
    .w = CLOCK_W,
    .h = CLOCK_H,
    .hours = {24, 10, 60, 85},
    .minutes = {124, 10, 60, 85},
    .detail = {214, 5, 30, 85},
    .date_1 = {264, 3, 18, 85},
    .date_2 = {292, 3, 18, 85},
    .dots_x = {70, 90},
    .dots_y = {104, 104},
};

// Sideways: hours and minutes side by side with the dots one over the other
// between them, the seconds (or AM/PM) under, then the day and date on a line.
static const layout_t WIDE = {
    .w = CLOCK_H,
    .h = CLOCK_W,
    .hours = {16, 10, 60, 80},
    .minutes = {16, 10, 60, 240},
    .detail = {100, 4, 24, 160},
    .date_1 = {138, 3, 18, 160},
    .date_2 = {138, 3, 18, 160},
    .one_date_line = true,
    .dots_x = {155, 155},
    .dots_y = {30, 62},
};

static const layout_t *layout(int turn)
{
    return turn & 1 ? &WIDE : &TALL;
}

int clock_width(int turn)
{
    return layout(turn)->w;
}

int clock_height(int turn)
{
    return layout(turn)->h;
}

static void line_rows(const line_t *line, int *top, int *bottom)
{
    *top = line->top;
    *bottom = line->top + 7 * line->scale;
}

void clock_part_rows(int turn, clock_part_t part, int *top, int *bottom)
{
    const layout_t *l = layout(turn);
    switch (part) {
    case CLOCK_HOURS:
        line_rows(&l->hours, top, bottom);
        break;
    case CLOCK_DOTS:
        *top = l->dots_y[0] < l->dots_y[1] ? l->dots_y[0] : l->dots_y[1];
        *bottom = (l->dots_y[0] > l->dots_y[1] ? l->dots_y[0] : l->dots_y[1]) + DOTS_SIZE;
        break;
    case CLOCK_MINUTES:
        line_rows(&l->minutes, top, bottom);
        break;
    case CLOCK_DETAIL:
        line_rows(&l->detail, top, bottom);
        break;
    default:
        *top = l->date_1.top;
        *bottom = l->date_2.top + 7 * l->date_2.scale;
        break;
    }
}

clock_place_t clock_place(int turn, int y0, int rows)
{
    const int W = CLOCK_W, H = CLOCK_H;
    switch (turn & 3) {
    case 1: // sideways, pins on the right: the clock's top-left is the screen's top-right
        return (clock_place_t){W - y0 - rows, 0, rows, H, rows - 1, -1, rows};
    case 2: // upside down
        return (clock_place_t){0, H - y0 - rows, W, rows, rows * W - 1, -W, -1};
    case 3: // sideways, pins on the left: the clock's top-left is the screen's bottom-left
        return (clock_place_t){y0, 0, rows, H, (H - 1) * rows, 1, -rows};
    default:
        return (clock_place_t){0, y0, W, rows, 0, W, 1};
    }
}

// ---- The payload ----

int clock_parse(const uint8_t *p, size_t len, int *offset_min, int *turn)
{
    if (len < CLOCK_PAYLOAD_BYTES || memcmp(p, "CLOK", 4) != 0 || (p[4] | p[5] << 8) != 1) {
        return -1;
    }
    *offset_min = (int16_t)(p[8] | p[9] << 8);
    *turn = p[7] & 3;
    return p[6] ? 1 : 0;
}

void clock_pack(bool twelve, int turn, int offset_min, uint32_t sent, uint8_t out[CLOCK_PAYLOAD_BYTES])
{
    memset(out, 0, CLOCK_PAYLOAD_BYTES);
    memcpy(out, "CLOK", 4);
    out[4] = 1;
    out[6] = twelve ? 1 : 0;
    out[7] = (uint8_t)(turn & 3);
    out[8] = (uint8_t)(offset_min & 0xFF);
    out[9] = (uint8_t)((offset_min >> 8) & 0xFF);
    for (int i = 0; i < 4; i++) {
        out[12 + i] = (uint8_t)(sent >> (8 * i));
    }
}

// ---- Time ----

void clock_face_at(int64_t local_s, bool twelve, clock_face_t *f)
{
    memset(f, 0, sizeof(*f));
    f->known = true;
    f->twelve = twelve;
    if (local_s < 0) {
        local_s = 0;
    }
    int64_t days = local_s / 86400;
    int32_t secs = (int32_t)(local_s % 86400);
    f->hour = secs / 3600;
    f->minute = secs / 60 % 60;
    f->second = secs % 60;
    f->weekday = (int)((days + 4) % 7); // 1 January 1970 was a Thursday
    // Day and month from the day count (Howard Hinnant's civil_from_days).
    int64_t z = days + 719468;
    int64_t era = z / 146097;
    int64_t doe = z - era * 146097;
    int64_t yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    int64_t doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    int64_t mp = (5 * doy + 2) / 153;
    f->day = (int)(doy - (153 * mp + 2) / 5 + 1);
    f->month = (int)(mp < 10 ? mp + 2 : mp - 10);
}

// ---- Drawing ----

static void draw_text(const char *text, const line_t *line, uint16_t colour, int y, int w, uint16_t *row, int x_step)
{
    int r = y - line->top;
    if (r < 0 || r >= 7 * line->scale) {
        return;
    }
    r /= line->scale;
    int n = (int)strlen(text);
    int width = n * line->step - (line->step - 5 * line->scale);
    int x0 = (2 * line->middle - width) / 2;
    for (int k = 0; k < n; k++) {
        const uint8_t *g = glyph(text[k]);
        if (!g) {
            continue;
        }
        for (int c = 0; c < 5; c++) {
            if (!(g[r] & (0x10 >> c))) {
                continue;
            }
            int from = x0 + k * line->step + c * line->scale;
            for (int x = from; x < from + line->scale; x++) {
                if (x >= 0 && x < w) {
                    row[x * x_step] = colour;
                }
            }
        }
    }
}

static void two_digits(int v, bool leading_zero, char out[3])
{
    if (v < 10 && !leading_zero) {
        out[0] = (char)('0' + v);
        out[1] = '\0';
        return;
    }
    out[0] = (char)('0' + v / 10);
    out[1] = (char)('0' + v % 10);
    out[2] = '\0';
}

void clock_render(const clock_face_t *f, bool dots, int turn, int y0, int rows, uint16_t *out, int row_step, int x_step)
{
    const layout_t *l = layout(turn);
    char hours[3] = "--", minutes[3] = "--", detail[3] = "";
    char date1[24] = "SET TIME", date2[12] = "OVER USB";
    if (f->known) {
        int h = f->hour;
        if (f->twelve) {
            h = h % 12 == 0 ? 12 : h % 12;
        }
        two_digits(h, !f->twelve, hours);
        two_digits(f->minute, true, minutes);
        if (f->twelve) {
            strcpy(detail, f->hour < 12 ? "AM" : "PM");
        } else {
            two_digits(f->second, true, detail);
        }
        strcpy(date1, WEEKDAYS[f->weekday]);
        char day[3];
        two_digits(f->day, false, day);
        strcpy(date2, day);
        strcat(date2, " ");
        strcat(date2, MONTHS[f->month]);
    }
    if (l->one_date_line) {
        strcat(date1, " ");
        strcat(date1, date2);
    }
    const int n = l->h - 1;
    for (int r = 0; r < rows; r++) {
        int y = y0 + r;
        uint16_t *row = out + r * row_step;
        uint16_t bg = RGB((10 * (n - y) + 18 * y) / n, (14 * (n - y) + 24 * y) / n, (28 * (n - y) + 44 * y) / n);
        for (int x = 0; x < l->w; x++) {
            row[x * x_step] = bg;
        }
        draw_text(hours, &l->hours, DIGITS, y, l->w, row, x_step);
        draw_text(minutes, &l->minutes, DIGITS, y, l->w, row, x_step);
        draw_text(detail, &l->detail, ACCENT, y, l->w, row, x_step);
        draw_text(date1, &l->date_1, DATE, y, l->w, row, x_step);
        if (!l->one_date_line) {
            draw_text(date2, &l->date_2, DATE, y, l->w, row, x_step);
        }
        // The separator: two dots, on for the first half of each second.
        if (dots && f->known) {
            for (int k = 0; k < 2; k++) {
                if (y < l->dots_y[k] || y >= l->dots_y[k] + DOTS_SIZE) {
                    continue;
                }
                for (int x = l->dots_x[k]; x < l->dots_x[k] + DOTS_SIZE; x++) {
                    row[x * x_step] = ACCENT;
                }
            }
        }
    }
}
