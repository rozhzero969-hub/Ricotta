# Rico on the Mac

Rico uses a browser on the Mac to enter Ricotta Orders receipts and transfers in Ricotta Restaurant.

## Once

```bash
node helper/setup.mjs
```

It asks for the Ricotta Restaurant username, password and PIN (not shown while typed) and keeps them in
this Mac's Keychain only. It also makes Rico's own token for the Ricotta Orders API and sends it to
Supabase as the `RICO_HELPER_TOKEN` secret (the Supabase command line must already be signed in).

## Receipt research in Rico Live

For a historical date, Rico selects the matching month in Invoices and verifies the exact
date, invoice and supplier before opening each receipt. If he cannot verify the native row,
Rico Live shows a clearly labeled read-only preview of the verified receipt instead. He
will not count a failed or incomplete invoice read as checked.

This uses the helper on the Mac as well as the Orders app and API. Updating only the web
app will not update the helper. Update the checkout and restart the launcher/helper when
it is idle, not while a receipt or transfer is being filled or saved.

## Every day

```bash
node helper/rico-helper.mjs
```

Open **Watch Rico** from Receipts or Transfers on the Mac running the helper to see its live browser
view. Allow local network access if the browser asks. To use a separate full-screen browser window,
turn off **Show Rico inside Orders** in Settings before the next start.

Rico reads suppliers, zones and purchased items every 5 minutes and when someone presses **Check now**.
For each receipt, he first checks that Ricotta Restaurant doesn't have the invoice yet, fills in the
form, checks the fields and totals, takes a photo and waits until a person approves it. There is no
automatic approval for receipts. Just before saving he checks the form, the approval and the invoice
list once more, presses Save once, then checks the stock record and finds the receipt in Invoices.

Transfers wait for approval the same way, unless the sender has **Move without asking again** on in
Settings; that setting is checked again right before moving.

If anything is unexpected, Rico stops that job, leaves Ricotta Restaurant as it is where he can, and
says what happened in the app and on Telegram. After Save or Move it was pressed, a retry first looks
in Ricotta Restaurant (invoice list and stock record) for the earlier attempt, so nothing is entered
twice.

Use **Stop Rico** in the app or Ctrl+C in the terminal where you started him. An interrupted receipt
is shown as stopped and requires review before another attempt.

`node helper/rico-helper.mjs --practice` does everything except save: each receipt is filled in,
photographed and discarded, and shows as stopped with "Practice run" in the app.

**Retry** keeps the existing receipt in Orders. Rico clears the matching unsaved Restaurant draft,
fills it again, and sends a new photo for approval. Forms that belong to another receipt stay in place.
