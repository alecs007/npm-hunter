const GITHUB =
  /^(?:github:|(?:git\+)?(?:https?|git|ssh):\/\/(?:git@)?github\.com\/|git@github\.com:)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?(?:#.*)?$/;

/** Turns the ways package.json can name a GitHub repository into one link. */
export function toRepositoryUrl(repository: string): string {
  const [, owner, name] = GITHUB.exec(repository) ?? [];
  return owner && name ? `https://github.com/${owner}/${name}` : repository;
}
