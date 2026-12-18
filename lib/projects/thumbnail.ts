// Pure: no server-only import.

/** The approved version's image when there is one, else the original. */
export function thumbnailPublicId(
  p: { originalPublicId: string; approvedVersionId: string | null },
  approvedPublicId: string | null,
): string {
  return p.approvedVersionId && approvedPublicId ? approvedPublicId : p.originalPublicId
}
