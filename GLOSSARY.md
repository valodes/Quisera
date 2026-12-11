# Glossary

- **Household**: The private group of Quisera users who share a recipe library and meal planning. A user belongs to at most one **Household**.
  _Avoid_: household user (for one person — use **Household member**)
- **Household member**: A user's membership in a **Household**. Each **Household member** holds a household role: `owner` or `member`.
- **Recipe**: A household-shared preparation record in Quisera, whether created at home or copied from an identified external source.
- **House recipe**: A recipe created and maintained in Quisera. It is editable by **Household members**.
- **Imported recipe**: A read-only copy linked to its verified source identifier and synchronization metadata.
- **Recipe metric**: A nutrition or environmental value with optional unit, provenance, and calculation method. Missing values remain unavailable; they are never inferred.
- **Favorite**: A recipe bookmark belonging to one authenticated user, not shared with other **Household members**.
- **Garde-manger**: The food and products a **Household** keeps at home for cooking, across all **Storage zones**.
  _Avoid_: fridge, pantry (as umbrella terms — each names a specific **Storage zone**)
- **Storage zone**: A named place within the **Garde-manger** where **Storage items** are kept — `fridge`, `pantry`, or `freezer` today; the set of zones can grow.
- **Storage item**: A food or product held in the **Garde-manger**, kept in exactly one **Storage zone**.
  _Avoid_: fridge item (legacy code term)
- **Household staple**: A basic ingredient presumed always available to the **Household** and never tracked as a **Storage item**; recipe matching treats it as present by default.
  _Avoid_: pantry staple (legacy code term)
- **Delivery cycle**: The 14 chronological meal slots from dinner on a verified Quitoque delivery date through lunch seven civil days later.
- **Meal slot**: One civil date and one meal period (`lunch` or `dinner`); an unplanned slot is represented by no planned meal.
- **Planned meal**: A household-shared slot assignment for a selected Quitoque recipe, house recipe, or restaurant entry.
- **Quitoque selection**: A recipe occurrence returned by a specific order's items, retained as a delivery snapshot and never imported as a house recipe.
- **Fresh product**: A **Quitoque selection** whose food spoils quickly and must be planned soon after delivery. Quisera infers freshness from the selection's name and ingredients; Quitoque does not declare it.
- **Freshness window**: A **Household** preference fixing the maximum number of civil days after delivery within which a **Fresh product** should be planned; it can be disabled. Outside the window, the **Fresh product** is still planned, only deprioritised.
- **Meal origin**: Whether a slot was assigned by the automatic chronological distribution or chosen manually. Manual assignments are preserved by redistribution.
