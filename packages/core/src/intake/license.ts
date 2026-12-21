import parseExpression from 'spdx-expression-parse';
import licenses from 'spdx-license-list';
import { z } from 'zod';

const legacyLicense = z
  .object({ type: z.string() })
  .transform(({ type }) => type);
const licenseField = z.union([
  z.string(),
  legacyLicense,
  // Old packages list several licenses to choose from.
  z.array(z.union([z.string(), legacyLicense])).nonempty(),
]);

/**
 * Returns the license as an SPDX expression. Throws unless the package can be
 * used under an OSI-approved license, because CodeQL's terms only cover those.
 */
export function requireApprovedLicense(manifest: {
  license?: unknown;
  licenses?: unknown;
}): string {
  const field = licenseField.safeParse(manifest.license ?? manifest.licenses);
  if (!field.success) throw refusal('it does not state a license');

  const expression = Array.isArray(field.data)
    ? field.data.join(' OR ')
    : field.data;
  let parsed: parseExpression.Info;
  try {
    parsed = parseExpression(expression);
  } catch {
    throw refusal(`"${expression}" is not a valid SPDX license`);
  }
  if (!isApproved(parsed)) throw refusal(`"${expression}" is not OSI-approved`);
  return expression;
}

function isApproved(info: parseExpression.Info): boolean {
  if ('conjunction' in info) {
    const { left, right } = info;
    return info.conjunction === 'or'
      ? isApproved(left) || isApproved(right)
      : isApproved(left) && isApproved(right);
  }
  return licenses[info.license]?.osiApproved ?? false;
}

function refusal(reason: string): Error {
  return new Error(
    `This package cannot be analysed: ${reason}. CodeQL may only be used on code under an OSI-approved license.`,
  );
}
