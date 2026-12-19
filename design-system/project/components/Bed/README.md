# Bed

A bed drawn the way an architect draws one on a floor plan, and the main button of the whole system: a nurse clicks an occupied bed to write off a drug, or a free bed to admit a patient.

## Anatomy
- **Frame:** 90 × 200, one pixel per centimetre of a real bed, `ink` outline, `radius-sm` corners.
- **Pillow** at the head, outlined in `ink`.
- **Blanket line** across the bed, with a diagonal fold for the turned-down corner. Free beds show only these lines.
- **Blanket** filled in `ballpoint` when someone lies there; the turned-down corner shows `ballpoint-soft`.
- **Text** under the frame: bed number and short name, history number, and the state in words when it isn't a plain occupied bed.

## States
| State | Markup | Drawing | Words |
|---|---|---|---|
| Occupied | `data-state="occupied"` | Ballpoint blanket | 1. Коваленко О. |
| Selected | `aria-pressed="true"` | Ballpoint ring around the bed | вибране |
| Isolation | `data-state="isolation"` | Marigold curtain rail with rings, open at the head wall | ізоляція |
| Discharge today | `data-state="leaving"` | Hatched blanket | виписка сьогодні |
| Free | `data-state="free"` | Lines only | Вільне |
| Out of use | `data-state="closed"`, `disabled` | Grey frame crossed through | не використовується |

Every state also says itself in words, so nothing depends on colour alone.

## Markup
The SVG is the same for every state; CSS shows the parts each state needs. The hatch for "discharge today" is a pattern with the id `ow-hatch`, defined once per page (see the preview).

## Rules
- The whole bed is one `<button>` with an `aria-label` that reads like a sentence: room, bed, patient, history number, state.
- Names are surname and first initial. If the board is visible to visitors, switch the ward to initials only.
- The ward map uses the very same symbol at real size. Don't invent a second bed shape.

The consumer provides the bed number, the patient's short name and history number, and the state.
