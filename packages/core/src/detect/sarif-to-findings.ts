import { z } from 'zod';
import type { CodeLocation, Finding, RuleMatch } from '../contract/index.js';

// Only the parts of SARIF that we read. CodeQL must run with --sarif-add-snippets.
const locationSchema = z.object({
  physicalLocation: z.object({
    artifactLocation: z.object({ uri: z.string() }),
    region: z.object({
      startLine: z.int(),
      startColumn: z.int().default(1),
      endLine: z.int().optional(),
      endColumn: z.int(),
    }),
    contextRegion: z.object({
      startLine: z.int(),
      snippet: z.object({ text: z.string() }),
    }),
  }),
});

const threadFlowSchema = z.object({
  locations: z.array(z.object({ location: locationSchema })).min(1),
});

const resultSchema = z.object({
  ruleId: z.string(),
  message: z.object({ text: z.string() }),
  locations: z.tuple([locationSchema]),
  codeFlows: z
    .array(z.object({ threadFlows: z.tuple([threadFlowSchema]) }))
    .default([]),
});

const sarifSchema = z.object({
  runs: z.array(z.object({ results: z.array(resultSchema) })),
});

type Sink = { location: CodeLocation; matches: RuleMatch[] };

/**
 * Converts CodeQL output into findings. Results for the same write become one
 * finding, and so does identical code in different files, so that review counts
 * reflect distinct problems.
 */
export function sarifToFindings(sarif: unknown): Finding[] {
  const results = sarifSchema.parse(sarif).runs.flatMap((run) => run.results);
  return mergeCopies(groupBySink(results));
}

function groupBySink(
  results: z.infer<typeof resultSchema>[],
): Map<string, Sink> {
  const sinks = new Map<string, Sink>();
  for (const result of results) {
    const location = toCodeLocation(result.locations[0]);
    const id = locationId(location);
    const sink = sinks.get(id) ?? { location, matches: [] };
    sink.matches.push({
      ruleId: result.ruleId,
      message: withoutLinks(result.message.text),
      path: shortestPath(result.codeFlows) ?? [location],
    });
    sinks.set(id, sink);
  }
  return sinks;
}

function mergeCopies(sinks: Map<string, Sink>): Finding[] {
  // The shortest file name comes first, so `index.js` is preferred over `index.min.js`.
  const ordered = [...sinks].sort(([, a], [, b]) =>
    compareLocations(a.location, b.location),
  );

  const findings: Finding[] = [];
  const findingsByCode = new Map<string, Finding[]>();
  for (const [id, sink] of ordered) {
    const { location } = sink;
    const matches = sortByRule(sink.matches);
    const code = codeKey(location, matches);
    const candidates = findingsByCode.get(code) ?? [];
    const original = candidates.find((finding) =>
      [finding.sink, ...finding.copies].every(
        ({ file }) => file !== location.file,
      ),
    );
    if (original) {
      original.copies.push(location);
      continue;
    }
    const finding = {
      id,
      sink: location,
      matches,
      copies: [],
    };
    findings.push(finding);
    findingsByCode.set(code, [...candidates, finding]);
  }
  return findings;
}

function sortByRule(matches: RuleMatch[]): RuleMatch[] {
  return matches.toSorted((a, b) =>
    a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0,
  );
}

/** Equal only when the surrounding code, the position in it and the rules all match. */
function codeKey(
  { snippet, ...location }: CodeLocation,
  matches: RuleMatch[],
): string {
  return JSON.stringify([
    snippet.text,
    location.startLine - snippet.startLine,
    location.startColumn,
    location.endLine - snippet.startLine,
    location.endColumn,
    matches.map((match) => match.ruleId),
  ]);
}

function locationId({
  file,
  startLine,
  startColumn,
  endLine,
  endColumn,
}: CodeLocation): string {
  return [file, startLine, startColumn, endLine, endColumn].join(':');
}

function compareLocations(a: CodeLocation, b: CodeLocation): number {
  return (
    a.file.length - b.file.length ||
    (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) ||
    a.startLine - b.startLine ||
    a.startColumn - b.startColumn
  );
}

function shortestPath(
  codeFlows: z.infer<typeof resultSchema>['codeFlows'],
): CodeLocation[] | undefined {
  return codeFlows
    .map((flow) =>
      flow.threadFlows[0].locations.map((step) =>
        toCodeLocation(step.location),
      ),
    )
    .sort((a, b) => a.length - b.length)[0];
}

function toCodeLocation({
  physicalLocation,
}: z.infer<typeof locationSchema>): CodeLocation {
  const { artifactLocation, region, contextRegion } = physicalLocation;
  return {
    file: decodeURIComponent(artifactLocation.uri),
    startLine: region.startLine,
    startColumn: region.startColumn,
    endLine: region.endLine ?? region.startLine,
    endColumn: region.endColumn,
    snippet: {
      startLine: contextRegion.startLine,
      text: contextRegion.snippet.text,
    },
  };
}

/** Turns SARIF links such as `[library input](1)` into plain text. */
function withoutLinks(message: string): string {
  return message.replace(/\[([^\]]*)\]\(\d+\)/g, '$1');
}
