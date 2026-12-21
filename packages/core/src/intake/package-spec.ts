import semver from 'semver';

export type PackageSpec = { name: string; version: string };

// Uppercase is allowed because legacy packages such as JSONStream still use it.
const PACKAGE_NAME =
  /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i;

/**
 * Parses `name@version`. Ranges and tags are rejected so that every analysis
 * refers to exactly one published artifact.
 */
export function parsePackageSpec(input: string): PackageSpec {
  const separator = input.lastIndexOf('@');
  if (separator <= 0) {
    throw new Error(
      `Expected name@version, for example minimist@1.2.5: "${input}"`,
    );
  }

  const name = input.slice(0, separator);
  const version = input.slice(separator + 1);

  if (!PACKAGE_NAME.test(name)) {
    throw new Error(`Invalid npm package name: "${name}"`);
  }
  if (semver.valid(version) !== version) {
    throw new Error(
      `Expected an exact version, not a range or tag: "${version}"`,
    );
  }
  return { name, version };
}
