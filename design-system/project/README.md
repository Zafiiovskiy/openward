# OpenWard

OpenWard is a small open-source tool for one hospital ward. Nurses and doctors see which beds are taken, nurses write off the drugs they give with a click on the bed, and the head nurse gets the month's drug totals without copying journals by hand. It runs on a server inside the hospital and is used mostly from the PC at the nurse station.

This design system is its first version. It was built from conversations with ward staff, not from an existing product, so every value here is a proposal to test with nurses. All names and numbers in the examples are invented.

## Principles

1. **The bed is the button.** The ward asked for "a drawn bed you click, and a small window opens". Beds are drawn as on an architect's floor plan, the same symbol on the board and on the map, and clicking one is how almost everything starts.
2. **The journal stays a journal.** Write-offs keep the paper journal's columns and wording. Nothing is erased: corrections are new lines, as with a pen.
3. **Night shift is a full theme.** The dark theme is called Night shift and is designed for a dim nurse station at 3 a.m., not as an afterthought. The app can switch by the clock (21:00 to 07:00) as well as by the system setting.
4. **Big, plain and Ukrainian.** Controls are 48px, body text 17px, and words are the ones nurses already say.

## Voice and copy

The interface is in Ukrainian, with English beside it for anyone who chooses it (on their account page, opened from their name at the bottom of the menu). Labels and buttons use sentence case, plain verbs and no exclamation marks, in both languages. English follows the same rules: the ward's words (bed, room, stay, history number, write off), British spelling, dates 19/12/2026 and a decimal point.

| Action | Button | After it's done |
|---|---|---|
| Admit a patient to a bed | Прийняти пацієнта | Пацієнта прийнято |
| Move to another bed | Перевести | Переведено в палату 513, ліжко 2 |
| Discharge | Виписати | Виписано |
| Write off a drug | Списати 2 ампули | Списано 2 ампули |
| Record stock received | Отримати на склад | Отримано 40 ампул |
| Fix a journal line | Виправити запис | Запис виправлено |

- **Name things as the ward does:** "історія" (not "ID"), "ліжко", "палата", "бокс", "пост".
- **Quantities agree with their number:** 1 ампулу, 2 ампули, 5 ампул.
- **Errors say what to do:** "Оберіть протокол, щоб зберегти госпіталізацію." They never apologise and are never vague.
- **Empty screens invite the next step:** an empty bed board says "Додайте першу палату" with that button.
- **Formats:** dates 19.12.2026, times 14:20 (24-hour), decimals with a comma (0,9%, 18,4 кг).
- **Patient names:** surname and first initial on beds and in lists ("Коваленко О."); the full name only on the write-off sheet and the patient page. A ward setting switches beds to initials only when the board is visible to visitors.

## Colour

Two themes, Day shift and Night shift, with the same roles.

- **Ballpoint** (`ballpoint`) is the blue of the nurse's pen. It marks what a person did or can do: primary buttons, the blanket on an occupied bed, signatures, focus. Text on it is `on-ballpoint`.
- **Marigold** (`marigold`) is attention that isn't an error: isolation, low stock, a correction. It is always a fill with `on-marigold` text; as text on paper use `marigold-ink`.
- **Danger** (`danger`) is only for errors and impossible values, and stays small.
- **Neutrals:** `paper` is the ground, `sheet` recessed areas, `raised` cards and sheets, `ink` and `ink-muted` text, `line` hairlines, `line-strong` control edges.

Blue and orange were chosen over red and green so states stay distinguishable with common colour blindness, and every state also says itself in words. All text pairs meet 4.5:1 in both themes; control edges and focus meet 3:1.

## Type

One family: **IBM Plex Sans**, in 400, 500, 600 and italic 400. It has complete Ukrainian Cyrillic (ґ, є, і, ї, ʼ), clear figures with a tabular option for journals and stock, and an engineered but humane tone that suits a record people sign.

| Style | Size / line | Use |
|---|---|---|
| `display` | 40 / 44, 600 | Screen titles, one per screen |
| `figure` | 32 / 36, 600 | Key numbers on the dashboard |
| `title` | 26 / 32, 600 | Patient name on the write-off sheet |
| `heading` | 20 / 26, 600 | Room names, sections |
| `body` | 17 / 26 | Default text |
| `body-sm` | 15 / 22 | Journal rows, drug details |
| `label` | 14 / 18, 500 | Field labels, table headers |
| `caption` | 13 / 18 | History numbers, timestamps, help. Nothing smaller. |

Italic is used for one thing only: signatures, in `ballpoint`. Numbers in tables use tabular figures (`font-variant-numeric: tabular-nums`).

**Self-host the font in the app.** The hospital network may have no internet, so the woff2 files ship inside the container (the font's OFL licence allows it). This design system loads it from Google Fonts only for previews.

## Layout and spacing

- **Spacing** steps of 4: `space-1` 4, `space-2` 8, `space-3` 12, `space-4` 16, `space-6` 24, `space-8` 32, `space-12` 48.
- **Radius:** `radius-sm` 4 for tags, `radius-md` 8 for controls, `radius-bed` 12 for the selection ring around a bed, `radius-lg` 16 for cards and sheets.
- **Targets:** at least `control-h-compact` (40px), normally `control-h` (48px). Nurses may wear gloves.
- **Screens:** designed first for the nurse station PC (1366 × 768 and 1920 × 1080), then tablets for doctors on rounds, then phones. Below about 700px the map gives way to the rooms view.
- **Surfaces are flat.** Cards have a `line` edge and rooms have square `ink` walls, with no shadow. Only floating layers (the write-off sheet, dialogs) get `shadow-sheet`.
- **Content is left-aligned.** Numbers align right in tables.

## Motion

Almost none. The write-off sheet slides in from the right over 150 ms, and a saved journal line flashes `ballpoint-soft` once. Picking one of several (a card, a segmented button) fades the selected look in over 150 ms, the same everywhere, and never changes the element's size: the heavier selected edge is drawn inside the box. Anything pressed answers with a ripple: a soft circle in the control's own text colour that grows from the point of the press and fades within 450 ms. The main menu folds and opens over 300 ms as one motion: its width glides, the words fade and the icons stay where they are; in Settings the second menu opens beside it at the same pace. A new page fades up 6px over 200 ms inside the page card, and the old one leaves at once. Switching to the night shift crossfades the whole screen over 400 ms; the switch's knob glides across as its sun turns into a moon. Sorting a table turns the arrow beside the column's name: unsorted it is two chevrons apart, shown faintly only while pointed at; descending, the top chevron flips down onto the bottom one as a shaft draws in, and ascending flips it back up, over 320 ms; the rows that stay glide to their new places over 340 ms and the others fade in. A table's next page shows skeleton rows for 220 ms, then its rows fade up 6px one after another; the table keeps its height so the pager stays put. Things that move share one curve, `ease-glide` (`cubic-bezier(0.2, 0, 0, 1)`). All of it is off under reduced motion. Nothing moves by itself.

## Iconography

No icon set yet, on purpose: words first. The bed drawing is the system's only pictogram. If icons become necessary, pick one outline set with 2px strokes and always pair icons with a label.

## Logo

The mark is the architect's door symbol: two wall stubs and the door's swing drawn as a solid quarter circle in `ballpoint`, with the walls in `ink`. It reads as "open ward" in the same floor-plan language as the beds and rooms.

- **Files** are in the Logos asset group: day, night, all-white for ballpoint fills, and an app icon (the white mark on a ballpoint rounded square).
- **Wordmark:** "OpenWard" in IBM Plex Sans 600 at -0.02em tracking, set as live text to the right of the mark. In the sidebar the mark is 32px and the wordmark 22px.
- **Don't** recolour the swing, outline, rotate or mirror the mark, or add effects. Clear space equals the width of the left wall stub; the smallest size is 16px.

## Components

- **Bed:** the floor-plan bed symbol in its six states.
- **Room:** a room drawn as a small plan with its beds (the rooms view).
- **WardMap:** the floor plan in centimetres, with beds at real size.
- **WriteOff:** the sheet that opens from a bed.
- **Journal:** write-offs in the paper journal's columns, with corrections.
- **Button** and **Field:** controls, including custom fields with conditions.

All component styles are in `components/bundle.css`, prefixed `ow-`, and read every value from the tokens.
