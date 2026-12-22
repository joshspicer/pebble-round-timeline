#include "digits.h"

// The system's LECO number fonts, largest first (pebble_fonts.h). `top`: how far the digits sit below the top
// of their text box, and `height`: how tall they are, both measured from emulator screenshots.
static const DigitFont kFonts[] = {
  { FONT_KEY_LECO_60_NUMBERS_AM_PM, 18, 42 },
  { FONT_KEY_LECO_42_NUMBERS, 13, 29 },
  { FONT_KEY_LECO_36_BOLD_NUMBERS, 11, 25 },
};

int digits_w(const char *text, const DigitFont *font) {
  return graphics_text_layout_get_content_size(text, fonts_get_system_font(font->key), GRect(0, 0, 400, 100),
                                               GTextOverflowModeFill, GTextAlignmentLeft).w;
}

const DigitFont *digits_fit(GSize room) {
  const DigitFont *f = kFonts, *last = &kFonts[ARRAY_LENGTH(kFonts) - 1];
  while (f < last && (digits_w("00:00", f) > room.w || f->height > room.h)) f++;
  return f;
}

void digits_draw(GContext *ctx, const char *text, const DigitFont *font, GPoint p, GColor color) {
  graphics_context_set_text_color(ctx, color);
  graphics_draw_text(ctx, text, fonts_get_system_font(font->key), GRect(p.x, p.y - font->top, 260, 100),
                     GTextOverflowModeFill, GTextAlignmentLeft, NULL);
}
