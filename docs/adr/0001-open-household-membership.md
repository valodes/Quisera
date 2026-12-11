# Open household membership with owner and member roles

Quisera serves one private household, but the household's size was deliberately not fixed: a **Household** can include any number of **Household members**, each holding an `owner` or `member` role, and a user belongs to at most one household. We chose this over a fixed two-person model so the app does not hard-code its household size, and because the schema already models invitations and roles. What each role is allowed to do remains undecided.

## Considered Options

- **Fixed two-person household** — simpler permissions and copy, but artificially restricts who may join, and would need migration plus feature removal if membership ever grows. Rejected.
- **Open membership with owner/member roles** — matches the already-built `household`, `household_member`, and `household_invitation` schema, keeps household size open, and leaves role permissions to be decided later. Chosen.
