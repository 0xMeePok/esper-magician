// Runs the proximity core (near_core.c) on a computer for the website's tests.
//
//   near_host draw OUT.raw VIEW...   draws each view's whole screen into OUT.raw
//                                    (little-endian RGB565, one after another)
//   near_host calc                   reads lines from stdin and answers each:
//                                      dist REF RSSI  -> centimetres
//                                      zone CM ZONE   -> the next zone (a number)
//                                      smooth Q RSSI  -> the new smoothed value
//                                      shared Q THEIRS -> dBm
//                                      dbm Q 0        -> whole dBm
//                                      label ZONE CM  -> the row's label
//
// A VIEW is "OWN|PAIRING|NAME:ZONE:CM|NAME:ZONE:CM...", zones as numbers
// (near_zone_t).
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "near_core.h"

static void parse_view(char *text, near_view_t *v)
{
    memset(v, 0, sizeof(*v));
    char *part = strtok(text, "|");
    if (part) {
        strncpy(v->own, part, NEAR_NAME_LEN - 1);
    }
    part = strtok(NULL, "|");
    v->pairing = part && atoi(part) != 0;
    while ((part = strtok(NULL, "|")) && v->count < NEAR_MAX) {
        near_item_t *item = &v->items[v->count++];
        char *zone = strchr(part, ':');
        char *cm = zone ? strchr(zone + 1, ':') : NULL;
        if (!zone || !cm) {
            continue;
        }
        *zone++ = '\0';
        *cm++ = '\0';
        strncpy(item->name, part, NEAR_NAME_LEN - 1);
        item->zone = (uint8_t)atoi(zone);
        item->cm = (uint16_t)atoi(cm);
    }
}

int main(int argc, char **argv)
{
    if (argc >= 3 && strcmp(argv[1], "draw") == 0) {
        FILE *out = fopen(argv[2], "wb");
        if (!out) {
            return 1;
        }
        static uint16_t band[40 * NEAR_W];
        for (int i = 3; i < argc; i++) {
            near_view_t v;
            parse_view(argv[i], &v);
            for (int y = 0; y < NEAR_H; y += 40) {
                near_render(&v, y, 40, band);
                fwrite(band, sizeof(uint16_t), 40 * NEAR_W, out);
            }
        }
        fclose(out);
        return 0;
    }
    if (argc == 2 && strcmp(argv[1], "calc") == 0) {
        char line[128], word[16];
        int a, b;
        while (fgets(line, sizeof(line), stdin)) {
            if (sscanf(line, "%15s %d %d", word, &a, &b) != 3) {
                continue;
            }
            if (strcmp(word, "dist") == 0) {
                printf("%d\n", near_distance_cm(a, b));
            } else if (strcmp(word, "ref") == 0) {
                printf("%d\n", near_default_ref(a, b));
            } else if (strcmp(word, "zone") == 0) {
                printf("%d\n", near_zone_for(a, (near_zone_t)b));
            } else if (strcmp(word, "smooth") == 0) {
                printf("%d\n", near_smooth(a, b));
            } else if (strcmp(word, "dbm") == 0) {
                printf("%d\n", near_dbm(a));
            } else if (strcmp(word, "shared") == 0) {
                printf("%d\n", near_shared(a, b));
            } else if (strcmp(word, "label") == 0) {
                near_item_t item = {.zone = (uint8_t)a, .cm = (uint16_t)b};
                char label[8];
                near_label(&item, label);
                printf("%s\n", label);
            }
        }
        return 0;
    }
    fprintf(stderr, "usage: near_host draw OUT.raw VIEW... | near_host calc\n");
    return 2;
}
