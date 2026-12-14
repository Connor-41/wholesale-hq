# Lead assignment

Incoming REsimpli leads posted in #newleads get exactly one acquisition manager: Jack Foley (`<@U09T8Q7649H>`) or Dylan Orcutt (`<@U0BE3323V7F>`).

The person mentioned in the lead post is the acquisition manager. Mention one of them and nobody else. Do not assign both, and do not add a second manager when one is already on the seller.

Use `assignLead` in `src/leadRouting.js` with `data/lead-assignments.json` before posting:

- If the REsimpli lead id or the seller phone is already in the ledger (or listed under `corrections`), keep that manager. Phones are stored as hashes, so pass the raw phone to `assignLead` and do not write it into the ledger.
- Otherwise alternate. The next new seller goes to whoever `nextManager` returns. After the latest lead in the ledger (Jack), the next new seller is Dylan, then Jack, then Dylan.
- Write the assignment back to the ledger with `commitAssignment` so the same seller cannot be given to the other person later. Store `phoneHash` only, never the seller's name, phone, or address.

Lead `6b1c5c19c3c2b6dd1af6339a` belongs to Dylan only. The original post mentioned Jack; that mention does not make Jack a second manager.
