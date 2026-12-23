import {
  Database,
  FlaskConical,
  GitPullRequestArrow,
  Lock,
  Scale,
  ScanSearch,
  ShieldAlert,
  Sparkles,
  TestTubeDiagonal,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { benchmarkLink } from '../../routes';
import { Pipeline } from '../pipeline';
import { Card } from '../ui/card';
import { CodeExample } from './code-example';

export function GuidePage() {
  return (
    <div className="space-y-14">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">
          How npm-hunter works
        </h1>
        <p className="text-muted-foreground max-w-3xl text-balance">
          Every concept and tool behind the six steps, from the bug class
          npm-hunter looks for to the local model that helps you review what it
          finds.
        </p>
      </header>

      <Section icon={ShieldAlert} title="The bug: prototype pollution" id="bug">
        <p>
          Almost every JavaScript object inherits from{' '}
          <code className="bg-muted rounded px-1 py-0.5">Object.prototype</code>
          . Code that copies keys from an attacker&apos;s input onto an object,
          without checking the key, can be tricked into writing to that shared
          prototype instead of to the object itself. The usual keys are{' '}
          <code className="bg-muted rounded px-1 py-0.5">__proto__</code>, or{' '}
          <code className="bg-muted rounded px-1 py-0.5">constructor</code>{' '}
          followed by{' '}
          <code className="bg-muted rounded px-1 py-0.5">prototype</code>.
        </p>
        <CodeExample>{`function merge(target, source) {
  for (const key in source) {
    // key can be "__proto__": this then sets Object.prototype.polluted
    target[key] = source[key];
  }
  return target;
}
merge({}, JSON.parse(attackerInput));`}</CodeExample>
        <p>
          Once{' '}
          <code className="bg-muted rounded px-1 py-0.5">
            Object.prototype.polluted
          </code>{' '}
          exists, <em>every</em> plain object in the program has it, which can
          change what a later check or default sees. The impact depends on what
          the program does with the polluted property: it ranges from a crash
          to, in some apps, remote code execution.
        </p>
      </Section>

      <Section icon={ScanSearch} title="Finding it: CodeQL" id="codeql">
        <p>
          npm-hunter scans each package with{' '}
          <a
            href="https://codeql.github.com/"
            className="underline underline-offset-4"
          >
            CodeQL
          </a>
          , GitHub&apos;s static analysis engine. CodeQL treats a program as a
          database of facts and answers queries written in its own language, QL.
          The key idea it uses here is <strong>taint tracking</strong>: starting
          from a <em>source</em> (a parameter of an exported function, or parsed
          JSON, a query string, …) it follows the value through variables, calls
          and returns to see whether it reaches a <em>sink</em> (a property
          write that could reach{' '}
          <code className="bg-muted rounded px-1 py-0.5">Object.prototype</code>
          ), without being stopped by a complete guard in between.
        </p>
        <p>
          npm-hunter runs GitHub&apos;s own queries and two adapted copies of
          them, which also catch a guard that blocks only{' '}
          <code className="bg-muted rounded px-1 py-0.5">__proto__</code> and
          not <code className="bg-muted rounded px-1 py-0.5">constructor</code>,
          and merges that go through a cloning helper such as{' '}
          <code className="bg-muted rounded px-1 py-0.5">lodash.clonedeep</code>
          . The{' '}
          <a href={benchmarkLink} className="underline underline-offset-4">
            Benchmark page
          </a>{' '}
          measures how often each query set finds a known, already-fixed bug.
        </p>
      </Section>

      <Section icon={Sparkles} title="Reviewing it: local LLM triage" id="llm">
        <p>
          CodeQL flags code that <em>might</em> be exploitable; it cannot decide
          on its own whether a specific guard is complete, or whether a key
          really comes from an attacker. npm-hunter can ask a small local model,
          served by{' '}
          <a href="https://ollama.com" className="underline underline-offset-4">
            Ollama
          </a>
          , to read each finding and its data-flow path and give a verdict:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Likely exploitable</strong> — an attacker-controlled key can
            reach the write without a complete check.
          </li>
          <li>
            <strong>Likely safe</strong> — the key is fixed, or a complete check
            stops it.
          </li>
          <li>
            <strong>Uncertain</strong> — the code shown is not enough to decide.
          </li>
        </ul>
        <p>
          The model only <em>annotates</em> findings that CodeQL already
          produced: it cannot invent one, and a finding it gets wrong still
          shows up, with its reasoning next to it so you can check the reasoning
          yourself. Its prompt and model were chosen by scoring them against the
          same benchmark, shown on the{' '}
          <a href={benchmarkLink} className="underline underline-offset-4">
            Benchmark page
          </a>
          , including a held-out set that nothing was tuned on. Package code is
          stripped of comments first, since a package could contain text aimed
          at the model rather than at you.
        </p>
      </Section>

      <Section
        icon={TestTubeDiagonal}
        title="Confirming it: the sandbox"
        id="sandbox"
      >
        <p>
          A static finding is a hypothesis, not a proof. To confirm one,
          npm-hunter prepares a throwaway{' '}
          <a href="https://podman.io/" className="underline underline-offset-4">
            Podman
          </a>{' '}
          container: the package and its production dependencies are installed
          with scripts disabled, in a container that can still reach the network
          for that one step. The actual test then runs in a second container
          with{' '}
          <code className="bg-muted rounded px-1 py-0.5">--network=none</code>,
          a read-only filesystem, no Linux capabilities, and limits on memory,
          processes and time.
        </p>
        <p>
          You write the call that exercises the finding; npm-hunter only wires
          up the check (whether{' '}
          <code className="bg-muted rounded px-1 py-0.5">
            ({'{}'}).polluted
          </code>{' '}
          exists afterwards). That split matters: the tool never generates an
          exploit on its own, and you only confirm a finding once the sandbox
          has actually observed the pollution, not before.
        </p>
      </Section>

      <Section
        icon={GitPullRequestArrow}
        title="Reporting it: coordinated disclosure"
        id="report"
      >
        <p>
          Once you confirm a finding, npm-hunter drafts a private Markdown
          report and a checklist (existing advisories checked, a private channel
          to the maintainer, no public proof of concept before a fix). The
          report never leaves your computer by itself: you copy it, or open it
          in your mail client, and send it yourself once every TODO and
          checklist item is done.
        </p>
      </Section>

      <Section icon={Lock} title="Safety by design" id="safety">
        <ul className="grid gap-3 sm:grid-cols-2">
          <SafetyItem icon={Database}>
            One exact package version at a time. No "scan all of npm" mode, and
            no package list input.
          </SafetyItem>
          <SafetyItem icon={ScanSearch}>
            A package is downloaded, its integrity checked, and unpacked without
            ever running its install scripts or any other code.
          </SafetyItem>
          <SafetyItem icon={Scale}>
            Packages without an OSI-approved license are refused, since CodeQL's
            own terms require it.
          </SafetyItem>
          <SafetyItem icon={Lock}>
            The web interface binds to 127.0.0.1 and checks the Host and Origin
            of every request, so another site you visit cannot reach it.
          </SafetyItem>
          <SafetyItem icon={FlaskConical}>
            Only explicit steps reach the network: fetching the package,
            downloading CodeQL once, and installing the sandbox's dependencies.
            Nothing else calls home, and no telemetry is sent.
          </SafetyItem>
          <SafetyItem icon={Sparkles}>
            The local model never sees the package's real name or its comments,
            and it cannot create or hide a finding.
          </SafetyItem>
        </ul>
      </Section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">The six steps again</h2>
        <Pipeline />
      </section>
    </div>
  );
}

function Section({
  icon: Icon,
  title,
  id,
  children,
}: {
  icon: typeof ShieldAlert;
  title: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 space-y-3">
      <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
        <Icon className="text-accent size-5 shrink-0" aria-hidden />
        {title}
      </h2>
      <div className="text-muted-foreground max-w-3xl space-y-3 text-sm leading-6 text-pretty">
        {children}
      </div>
    </section>
  );
}

function SafetyItem({
  icon: Icon,
  children,
}: {
  icon: typeof Lock;
  children: ReactNode;
}) {
  return (
    <li>
      <Card className="flex h-full items-start gap-3 py-3">
        <Icon className="text-accent mt-0.5 size-4 shrink-0" aria-hidden />
        <span className="text-sm">{children}</span>
      </Card>
    </li>
  );
}
