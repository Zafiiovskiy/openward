# Field

A labelled input for core and custom fields alike. Validation and visibility come from the field definition, so the same rules run in the browser and on the server.

## Parts
- **Label** (`label` style) above the control. A required field adds "обовʼязкове" in `ink-muted`, never a lone asterisk.
- **Control**: input or select at `control-h`, `line-strong` edge.
- **Help** (`caption`, `ink-muted`): the allowed range or why the field exists.
- **Error** (`danger`, 14px, medium): what is wrong and how to fix it, replacing nothing else.
- **Why it's here** (`marigold-ink`, caption): shown only on conditional fields, naming the rule, such as "Показується, коли діагноз ГЛЛ або ГМЛ".

## Rules
- Errors say what to do: "Оберіть протокол, щоб зберегти госпіталізацію", not "Невірне значення".
- A field hidden by its condition disappears completely, isn't required, and its value is cleared on save.
- Numbers use the Ukrainian decimal comma ("18,4") and tabular figures.
- Inputs are 17px, so phones don't zoom when a field gets focus.

The consumer provides the field definition (label, type, rules, `visibleWhen`, `requiredWhen`) and the current value.
