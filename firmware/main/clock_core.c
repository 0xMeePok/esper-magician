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
} line_t;

static const line_t HOURS = {24, 10, 60};
static const line_t MINUTES = {124, 10, 60};
static const line_t DETAIL = {214, 5, 30};
static const line_t DATE_1 = {264, 3, 18};
static const line_t DATE_2 = {292, 3, 18};
#define DOTS_TOP 104
#define DOTS_SIZE 10

void clock_part_rows(clock_part_t part, int *top, int *bottom)
{
    switch (part) {
    case CLOCK_HOURS:
        *top = HOURS.top;
        *bottom = HOURS.top + 7 * HOURS.scale;
        break;
    case CLOCK_DOTS:
        *top = DOTS_TOP;
        *bottom = DOTS_TOP + DOTS_SIZE;
        break;
    case CLOCK_MINUTES:
        *top = MINUTES.top;
        *bottom = MINUTES.top + 7 * MINUTES.scale;
        break;
    case CLOCK_DETAIL:
        *top = DETAIL.top;
        *bottom = DETAIL.top + 7 * DETAIL.scale;
        break;
    default:
        *top = DATE_1.top;
        *bottom = DATE_2.top + 7 * DATE_2.scale;
        break;
    }
}

// ---- The payload ----

int clock_parse(const uint8_t *p, size_t len, int *offset_min)
{
    if (len < CLOCK_PAYLOAD_BYTES || memcmp(p, "CLOK", 4) != 0 || (p[4] | p[5] << 8) != 1) {
        return -1;
    }
    *offset_min = (int16_t)(p[8] | p[9] << 8);
    return p[6] ? 1 : 0;
}

void clock_pack(bool twelve, int offset_min, uint32_t sent, uint8_t out[CLOCK_PAYLOAD_BYTES])
{
    memset(out, 0, CLOCK_PAYLOAD_BYTES);
    memcpy(out, "CLOK", 4);
    out[4] = 1;
    out[6] = twelve ? 1 : 0;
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

static void draw_text(const char *text, const line_t *line, uint16_t colour, int y, uint16_t *row)
{
    int r = y - line->top;
    if (r < 0 || r >= 7 * line->scale) {
        return;
    }
    r /= line->scale;
    int n = (int)strlen(text);
    int width = n * line->step - (line->step - 5 * line->scale);
    int x0 = (CLOCK_W - width) / 2;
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
                if (x >= 0 && x < CLOCK_W) {
                    row[x] = colour;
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

void clock_render(const clock_face_t *f, bool dots, int y0, int rows, uint16_t *out)
{
    char hours[3] = "--", minutes[3] = "--", detail[3] = "";
    char date1[12] = "SET TIME", date2[12] = "OVER USB";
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
    for (int r = 0; r < rows; r++) {
        int y = y0 + r;
        uint16_t *row = out + r * CLOCK_W;
        uint16_t bg = RGB((10 * (CLOCK_H - 1 - y) + 18 * y) / (CLOCK_H - 1), (14 * (CLOCK_H - 1 - y) + 24 * y) / (CLOCK_H - 1),
                          (28 * (CLOCK_H - 1 - y) + 44 * y) / (CLOCK_H - 1));
        for (int x = 0; x < CLOCK_W; x++) {
            row[x] = bg;
        }
        draw_text(hours, &HOURS, DIGITS, y, row);
        draw_text(minutes, &MINUTES, DIGITS, y, row);
        draw_text(detail, &DETAIL, ACCENT, y, row);
        draw_text(date1, &DATE_1, DATE, y, row);
        draw_text(date2, &DATE_2, DATE, y, row);
        // The separator: two dots side by side, on for the first half of each second.
        if (dots && f->known && y >= DOTS_TOP && y < DOTS_TOP + DOTS_SIZE) {
            for (int x = 70; x < 80; x++) {
                row[x] = ACCENT;
            }
            for (int x = 90; x < 100; x++) {
                row[x] = ACCENT;
            }
        }
    }
}
