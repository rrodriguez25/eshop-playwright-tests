/**
 * The module a test is filed under in the reports: the module of the row it claims, so a test
 * tagged with every module it touches still counts once, under its owner (conventions §9).
 */

/**
 * The module id of the first claimed row whose prefix is a known module, else the first area tag
 * (without `@`), else null. `tags` and `areas` carry `@`; `moduleByPrefix` maps `CAT` to `catalog`.
 */
export function testArea(
  tags: readonly string[],
  claims: readonly string[],
  areas: ReadonlySet<string>,
  moduleByPrefix: ReadonlyMap<string, string>,
): string | null {
  for (const id of claims) {
    const module = moduleByPrefix.get(id.split('-')[0] ?? '');
    if (module !== undefined && areas.has(`@${module}`)) return module;
  }
  return tags.find((tag) => areas.has(tag))?.slice(1) ?? null;
}
