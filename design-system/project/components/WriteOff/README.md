# WriteOff

The sheet that opens when a nurse clicks an occupied bed: pick the drug, set the quantity, sign. It replaces one line of the paper journal.

## Order on the sheet
1. **Who:** patient name (`title`), history number and bed. Already filled in; the nurse never types them.
2. **What:** a search field, and under it the drugs most recently written off for this patient as large picks. Most write-offs are one tap here.
3. **How much and when:** a stepper with 48px buttons, the ward's current stock under it, and the time the drug was given (defaults to now, editable). The time it was recorded is added automatically.
4. **Sign:** the logged-in nurse's name in `ballpoint` italic. The primary button asks for the PIN, then saves.

## Copy
- The primary button names exactly what will happen, with the number and the right Ukrainian form: "Списати 1 ампулу", "Списати 2 ампули", "Списати 5 ампул". After saving, the toast says "Списано 2 ампули".
- Help text answers the question a nurse would ask, such as how much is left.
- No "Submit", "OK" or "Зберегти" on this sheet.

## Rules
- One primary button. Cancel is a plain button beside it; Close is quiet, top right.
- If the quantity is more than the stock, the stepper's help line turns `danger` and says how many are left. Saving is still allowed: real stock sometimes runs ahead of the system, and the month-end report shows the difference.
- Custom fields for the administration (batch, drug source) appear between quantity and signature, following their own visibility rules.

The consumer provides the patient, recent drugs with units, stock, the signer and the save action.
