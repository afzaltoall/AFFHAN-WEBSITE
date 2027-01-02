/**
 * Home, Garden & Furniture > Smoking Accessories (the owner, 2027-01-02): lighters, ashtrays, pipes, grinders, cigar
 * cases and hookahs, moved out of Home Office Storage and the other categories they were filed in.
 *
 * Shown on the website only. The app (client=app) never lists it: not in the category tree (/api/categories), not as a
 * search chip, and its products are never in a showcase, the website's included (lib/showcase.ts). Its products still
 * come up in search, in the app too, as any product does (the app-hidden ids aside).
 *
 * It has no picture, and is created locked (thumbnailLocked) so scripts/assign_category_thumbnails.mjs never gives it
 * one: every photo it could take shows smoking goods.
 */
export const SMOKING_CATEGORY = "AFFHAN-L2-SMOKING-ACCESSORIES";
