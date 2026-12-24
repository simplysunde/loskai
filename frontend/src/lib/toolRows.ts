import { formatAgo } from "./format";
import { projectAccess, tailscaleState, tailscaleStatus, type Facts, type SshStatus } from "./ssh";
import { applies, isOnCard, withPrograms, type Tool, type ToolAction, type ToolRun, type TargetKind } from "./tools";

// What a tool's card and page list, from a machine's overview — the rows of each kind of
// target, and a tool in a few words.

// `onResult`, for an automatic run: how it ended — done, or failed.
export type ToolStart = (run: ToolRun, action?: ToolAction, onResult?: (ok: boolean) => void) => void;

// A row a tool's card lists, for its actions on that kind of target: `detail` on a card,
// under its name; `cells` in a table, under COLUMNS (an empty one says nothing); `tag`
// beside its name in either; `refused` the buttons greyed on it, by `tool.action`, and why.
interface Row {
  name: string;
  detail: string;
  title?: string;
  cells: string[];
  tag?: string;
  refused?: Record<string, string>;
}

// Why a read-only project's Push is greyed.
export const READ_ONLY_REASON = "Read only: it pulls, and pushes nothing. Its cog changes that.";

// A table's columns for each kind of row, after its name — Projects' tables. A kind with
// none here has cells that say what they are.
export const COLUMNS: Partial<Record<TargetKind, string[]>> = {
  project: ["Branch", "Changes", "Last commit", "Claude"],
};

// The projects in the machine's projects folder (`~/projects`, `~`), as the overview lists
// every git repo one and two folders into the home folder.
export function projectsIn(facts: Facts, folder: string) {
  const relative = folder === "~" ? "" : folder.replace(/^~\//, "");
  return (facts.projects ?? []).filter((p) => p.folder === relative);
}

// What deleting a project takes with it, as the overview last read it — no remote, commits
// not pushed, changes not committed — for its confirm; null when that is nothing.
export function lostWith(ctx: ToolContext, name: string): string | null {
  const project = projectsIn(ctx.facts, ctx.folder).find((p) => p.name === name);
  if (!project) return null;
  const remotes = ctx.facts.remotes;
  if (remotes && !remotes.some((r) => r.path === project.path && r.module === "")) {
    return `${name} has no remote: nothing of it is kept anywhere else.`;
  }
  const ahead = project.ahead ? `${project.ahead} ${project.ahead === 1 ? "commit" : "commits"} not pushed` : null;
  const lost = [ahead, project.dirty ? "uncommitted changes" : null].filter(Boolean);
  return lost.length ? `${name} has ${lost.join(" and ")}: they go with it.` : null;
}

// The rows of each kind a card lists, from the overview: the sessions no tool claims — a
// session `claude-site` is the Claude Code tool's while it has a project `site`, as the
// server says — and
// the projects in the machine's projects folder (`~/projects`, `~`). The Running list's
// kinds (service, container, lxc, vm) are on its own rows instead.
function rowsOf(kind: TargetKind, facts: Facts, folder: string): Row[] | null {
  if (kind === "session") {
    return (facts.tmux ?? [])
      .filter((s) => !s.tool)
      .map((s) => {
        const windows = `${s.windows} ${s.windows === 1 ? "window" : "windows"}`;
        const since = new Date(s.created * 1000).toLocaleString();
        return {
          name: s.name,
          detail: `${windows}${s.attached ? " · attached" : ""} · since ${since}`,
          title: `Since ${since}`,
          cells: [windows, `started ${formatAgo(s.created)}`],
          tag: s.attached ? "attached" : undefined,
        };
      });
  }
  if (kind === "project") {
    return projectsIn(facts, folder).map((p) => {
      const branch = p.branch ?? "no branch";
      const changes = [p.ahead ? `${p.ahead} to push` : null, p.dirty ? "uncommitted changes" : null].filter(Boolean);
      const committed = p.committed ? formatAgo(p.committed) : null;
      const claude = p.claude ? formatAgo(p.claude) : null;
      const readOnly = projectAccess(facts, p.path) === "read";
      return {
        name: p.name,
        detail: [branch, readOnly ? "read only" : null, ...changes, committed ? `committed ${committed}` : "no commits", claude && `Claude ${claude}`]
          .filter(Boolean)
          .join(" · "),
        title: p.subject ? `Last commit: ${p.subject}` : undefined,
        cells: [branch, changes.join(", "), committed ?? "no commits", claude ?? ""],
        tag: readOnly ? "read only" : undefined,
        refused: readOnly ? { "git.push": READ_ONLY_REASON } : undefined,
      };
    });
  }
  return null;
}

// Where a tool's card shows, and what goes in it, from the overview and the machine's
// projects folder.
export interface ToolContext {
  machineId: string;
  tools: Tool[]; // every tool in the image, as this machine offers it (`withPrograms`)
  facts: Facts;
  folder: string;
  onRun: ToolStart;
}

// What a machine's tools are worked out from, once its overview has been read — null
// before then. `onRun` starts a run; a summary that starts nothing leaves it out.
export function toolContext(
  machineId: string,
  tools: Tool[] | undefined,
  facts: Facts | undefined,
  ssh: SshStatus | undefined,
  onRun: ToolStart = () => {},
): ToolContext | null {
  if (!facts?.ok || !tools || !ssh) return null;
  return { machineId, tools: withPrograms(tools, facts.programs ?? []), facts, folder: ssh.projects[machineId] ?? "", onRun };
}

export function listsOf(t: Tool, { facts, folder }: ToolContext) {
  const kinds = [...new Set(t.actions.map((a) => a.target).filter((k) => k !== null))];
  return kinds.flatMap((k) => {
    const rows = rowsOf(k, facts, folder);
    return rows ? [{ kind: k, rows }] : [];
  });
}

// A tool in a few words, for its card and its page: what its lists hold, how many of
// them run — or, for Tailscale, the machine's address and what it shares.
export function toolSummary(t: Tool, ctx: ToolContext): string {
  if (t.requires.includes("tailscale")) {
    const status = tailscaleStatus(ctx.facts);
    if (status !== ctx.facts.tailscale) return status;
    const shared = ctx.facts.tailscale_self?.shared ?? [];
    return shared.length ? `${ctx.facts.tailscale} · sharing ${shared.join(", ")}` : ctx.facts.tailscale;
  }
  return listsOf(t, ctx)
    .map(({ kind, rows }) => {
      const live = rows.filter((r) => isLive(t, kind, r.name, ctx.facts)).length;
      const noun = kind === "project" ? "project" : "session";
      return `${rows.length} ${noun}${rows.length === 1 ? "" : "s"}${live ? `, ${live} running` : ""}`;
    })
    .join(" · ");
}

// What an action asks for when it makes a project, in the order they are offered: a name
// (Claude Code's New project), then a repository (Git's Clone).
const MAKES = ["project", "repo"];

// A machine's rows of a kind as its cards list them — the same on every tool that lists
// them, so one is read.
function rowsHere(here: Tool[], kind: TargetKind, ctx: ToolContext) {
  const lister = here.find((t) => t.actions.some((a) => a.target === kind));
  return (lister && listsOf(lister, ctx).find((l) => l.kind === kind)?.rows) ?? [];
}

// A machine's projects, and its tmux sessions of your own (Claude's are on their
// projects), with the tools that apply there.
export function projectsOf(ctx: ToolContext) {
  const here = ctx.tools.filter((t) => applies(t, ctx.facts.programs ?? []));
  const rows = rowsHere(here, "project", ctx);
  const sessions = rowsHere(here, "session", ctx);
  const makers = here
    .flatMap((t) => t.actions.filter((a) => a.ask && MAKES.includes(a.ask)).map((a) => ({ tool: t, action: a })))
    .sort((a, b) => MAKES.indexOf(a.action.ask!) - MAKES.indexOf(b.action.ask!));
  return { here, rows, sessions, makers };
}

// A machine's Projects in a few words, for its row button: its projects, how many of them
// run (any tool's session — Claude's, tmux's own), and its tmux sessions of your own.
export function projectsSummary(here: Tool[], ctx: ToolContext): string {
  const projects = rowsHere(here, "project", ctx);
  const live = projects.filter((r) => here.some((t) => isLive(t, "project", r.name, ctx.facts))).length;
  const sessions = rowsHere(here, "session", ctx).length;
  return [
    here.some((t) => t.actions.some((a) => a.target === "project"))
      ? `${projects.length} ${projects.length === 1 ? "project" : "projects"}${live ? `, ${live} running` : ""}`
      : null,
    sessions ? `${sessions} tmux ${sessions === 1 ? "session" : "sessions"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

// How many of a tool's sessions run, for the count on its row button: a list of sessions is
// what runs (tmux's), else the rows whose shared session runs (Claude's projects).
export function runningCount(t: Tool, ctx: ToolContext): number {
  return listsOf(t, ctx).reduce(
    (n, { kind, rows }) => n + (kind === "session" ? rows.length : rows.filter((r) => isLive(t, kind, r.name, ctx.facts)).length),
    0,
  );
}

// What on a tool waits on you, in a few words, or null — its row button turns amber. A row
// whose session is stopped at a question, as the machine says (`isAsking`); Tailscale logged
// out, or waiting for approval — not off, which is a choice.
export function waitsOnYou(t: Tool, ctx: ToolContext): string | null {
  if (t.requires.includes("tailscale")) {
    return ["login", "approval"].includes(tailscaleState(ctx.facts)) ? tailscaleStatus(ctx.facts) : null;
  }
  const asking = listsOf(t, ctx).flatMap(({ kind, rows }) =>
    rows.filter((r) => isAsking(t, kind, r.name, ctx.facts)).map((r) => r.name),
  );
  if (asking.length === 0) return null;
  return `${asking.length === 1 ? `${asking[0]} asks` : `${asking.length} ask`} something first: open it and Attach`;
}

// A row whose shared session is stopped at a question, as the machine's screen shows it:
// opening it answers. The same for everyone who looks, until someone does.
export function isAsking(t: Tool, kind: TargetKind, name: string, facts: Facts): boolean {
  return facts.asks?.[t.id]?.[kind]?.includes(name) ?? false;
}

// A row whose shared session is running, as the server says: opening it attaches.
// What runs in a project — Claude's session, tmux's own — with the buttons its row has
// while it does (Attach and Stop; Session and End). Delete project waits until it ends.
export function runningIn(ctx: ToolContext, name: string): { tool: Tool; actions: ToolAction[] }[] {
  return ctx.tools
    .filter((t) => isLive(t, "project", name, ctx.facts))
    .map((t) => ({ tool: t, actions: t.actions.filter((a) => a.target === "project" && isOnCard(a) && a.when !== "stopped") }));
}

export function isLive(t: Tool, kind: TargetKind, name: string, facts: Facts): boolean {
  return facts.live?.[t.id]?.[kind]?.includes(name) ?? false;
}

