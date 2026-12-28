import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, test, vi } from "vitest";

import { Routing } from "./Routing";
import { renderWithQuery, json } from "../test/render";

const ADGUARD_ROUTE = {
  id: "adguard", name: "AdGuard", type: "external", kind: "service", subdomain: "adguard",
  fqdn: "adguard.example.no", upstream: "192.168.10.230:3000", origin: "adguard",
  url: "http://adguard.example.no", private: false, routed: true, synced: true,
};

let calls: { path: string; method: string; body: unknown }[] = [];

function stubApi(routes: unknown[], caddy: unknown = undefined) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      calls.push({
        path,
        method: init?.method ?? "GET",
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      const data =
        path === "/api/caddy/routes"
          ? routes
          : path === "/api/health"
            ? { adguard: { status: "healthy", url: "http://192.168.10.230:3000", answer_ip: "192.168.10.216" }, caddy }
            : path === "/api/settings"
              ? { base_domain: { value: "example.no", source: "settings" } }
              : path === "/api/adguard/status"
                ? { answer_ip: null, instances: [] }
                : path === "/api/routes"
                  ? { caddy: "ok", adguard: "ok", url: "https://adguard.example.no", warning: null }
                  : [];
      return json(data);
    }),
  );
}


function renderPage() {
  renderWithQuery(
    <MemoryRouter>
      <Routing />
    </MemoryRouter>,
  );
}

test("an unrouted AdGuard is routed from its pill, as the picker's Network source would", async () => {
  stubApi([]);
  renderPage();

  expect(await screen.findByRole("link", { name: "Open AdGuard" })).toHaveAttribute(
    "href",
    "http://192.168.10.230:3000",
  );
  // Each pill names its own address: AdGuard where it is reached, Caddy where rewrites point.
  expect(screen.getByText("192.168.10.230:3000")).toBeInTheDocument();
  expect(screen.getByText("192.168.10.216")).toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: "Route AdGuard" }));

  await waitFor(() => expect(calls.some((c) => c.path === "/api/routes")).toBe(true));
  expect(calls.find((c) => c.path === "/api/routes")).toMatchObject({
    method: "POST",
    body: { prefix: "adguard", upstream: "192.168.10.230:3000", origin: "adguard", name: "AdGuard" },
  });
});

test("a routed AdGuard opens at its name, and offers no second route", async () => {
  stubApi([ADGUARD_ROUTE]);
  renderPage();

  // Where it opens is the server's url — an http route here — never put together in the page.
  expect(
    await screen.findByRole("link", { name: "Open AdGuard at adguard.example.no" }),
  ).toHaveAttribute("href", "http://adguard.example.no");
  expect(screen.queryByRole("button", { name: "Route AdGuard" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "adguard.example.no" }));
  expect(screen.getByRole("tooltip")).toHaveTextContent("AdGuard's route");
});

function failing(method: string, path: string, detail: string) {
  const ok = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (p, init) =>
    (init?.method ?? "GET") === method && String(p) === path
      ? json({ detail }, 502)
      : ok(p, init),
  );
}

test("a delete that fails says why in its dialog, which stays open", async () => {
  stubApi([ADGUARD_ROUTE]);
  failing("DELETE", "/api/instances/adguard", "Caddy is unreachable");
  renderPage();

  fireEvent.click(await screen.findByTitle("Delete"));
  const dialog = screen.getByRole("dialog");
  // What it means for the reader: the name stops answering — not which route or rewrite goes.
  expect(dialog).toHaveTextContent("It goes from Loskai, and adguard.example.no stops answering. The service itself isn't affected.");
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

  expect(await screen.findByText("Caddy is unreachable")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Delete AdGuard?" })).toBeInTheDocument();
});

test("a row action that fails says so above the table", async () => {
  stubApi([ADGUARD_ROUTE]);
  failing("PATCH", "/api/instances/adguard", "instance 'adguard' not found");
  renderPage();

  fireEvent.click(await screen.findByTitle("Public on dashboard"));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Couldn't change who sees it");
  expect(alert).toHaveTextContent("instance 'adguard' not found");
});


test("a new name is sent on its own: the route isn't touched", async () => {
  stubApi([ADGUARD_ROUTE]);
  renderPage();

  fireEvent.click(await screen.findByRole("button", { name: "AdGuard" }));
  const field = screen.getByRole("textbox", { name: "Name of AdGuard" });
  fireEvent.change(field, { target: { value: "DNS" } });
  fireEvent.keyDown(field, { key: "Enter" });

  await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
  expect(calls.filter((c) => c.method !== "GET")).toEqual([
    { path: "/api/instances/adguard", method: "PATCH", body: { name: "DNS" } },
  ]);
});

test("without Caddy nothing offers a route — not AdGuard's pill either — and links are added", async () => {
  stubApi([], { status: "unconfigured" });
  renderPage();

  expect(await screen.findByRole("link", { name: "Open AdGuard" })).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("button", { name: /Add link/ })).toBeInTheDocument());
  expect(screen.queryByRole("button", { name: "Route AdGuard" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Sync/ })).not.toBeInTheDocument();
});

function answering(method: string, path: string, body: unknown) {
  const ok = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (p, init) =>
    (init?.method ?? "GET") === method && String(p) === path ? json(body) : ok(p, init),
  );
}

test("Sync says which routes Caddy didn't take, rather than Synced.", async () => {
  stubApi([ADGUARD_ROUTE]);
  answering("POST", "/api/caddy/push", {
    pushed: [{ id: "adguard", status: "error", detail: "connection refused" }],
  });
  answering("POST", "/api/adguard/reconcile", { added: [], deleted: [], swept: [], conflicts: [], errors: [] });
  renderPage();

  fireEvent.click(await screen.findByRole("button", { name: /Sync/ }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Sync didn't finish");
  expect(alert).toHaveTextContent("Caddy: connection refused (adguard)");
  expect(screen.queryByText("Synced.")).not.toBeInTheDocument();
});

test("Sync says when Caddy can't be reached at all", async () => {
  stubApi([ADGUARD_ROUTE]);
  failing("POST", "/api/caddy/push", "Caddy is unreachable");
  answering("POST", "/api/adguard/reconcile", { added: [], deleted: [], swept: [], conflicts: [], errors: [] });
  renderPage();

  fireEvent.click(await screen.findByRole("button", { name: /Sync/ }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Caddy is unreachable");
  expect(alert).not.toHaveTextContent("Caddy: Caddy");
});

test("Sync with everything taken says Synced.", async () => {
  stubApi([ADGUARD_ROUTE]);
  answering("POST", "/api/caddy/push", { pushed: [{ id: "adguard", status: "ok" }] });
  answering("POST", "/api/adguard/reconcile", { added: [], deleted: [], swept: [], conflicts: [], errors: [] });
  renderPage();

  fireEvent.click(await screen.findByRole("button", { name: /Sync/ }));

  expect(await screen.findByText("Synced.")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("Sync doesn't ask an AdGuard that isn't set up", async () => {
  stubApi([ADGUARD_ROUTE]);
  const ok = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (p, init) =>
    String(p) === "/api/health"
      ? json({ adguard: { status: "unconfigured" } })
      : String(p) === "/api/caddy/push"
        ? json({ pushed: [{ id: "adguard", status: "ok" }] })
        : ok(p, init),
  );
  renderPage();

  await screen.findAllByText("not configured");
  fireEvent.click(await screen.findByRole("button", { name: /Sync/ }));

  expect(await screen.findByText("Synced.")).toBeInTheDocument();
  expect(calls.some((c) => c.path === "/api/adguard/reconcile")).toBe(false);
});

test("the route dialog is titled by what opened it", async () => {
  stubApi([ADGUARD_ROUTE]);
  renderPage();

  fireEvent.click(await screen.findByTitle("Change URL"));
  expect(screen.getByRole("heading", { name: "Change URL" })).toBeInTheDocument();
});

test("Caddy gone fails every route alike: Sync says it once, naming them", async () => {
  stubApi([ADGUARD_ROUTE]);
  const gone = "Caddy can't be reached — [Errno -2] Name or service not known";
  answering("POST", "/api/caddy/push", {
    pushed: [
      { id: "adguard", status: "error", detail: gone },
      { id: "jellyfin", status: "error", detail: gone },
    ],
  });
  answering("POST", "/api/adguard/reconcile", { added: [], deleted: [], swept: [], conflicts: [], errors: [] });
  renderPage();

  fireEvent.click(await screen.findByRole("button", { name: /Sync/ }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(`${gone} (adguard, jellyfin)`);
  expect(alert.textContent!.split("Caddy can't be reached").length - 1).toBe(1);
});

test("the DNS warnings are the routes': a machine's is in its own row on Machines", async () => {
  stubApi([ADGUARD_ROUTE]);
  const warn = (id: string, machine: boolean) => ({
    id, domain: `${id}.example.no`, machine, kind: "dns_missing",
    detail: `${id}.example.no has a route but no AdGuard rewrite`,
  });
  answering("GET", "/api/health", {
    adguard: { status: "healthy" },
    consistency: [warn("plex", false), warn("nas", true)],
  });
  renderPage();

  expect(await screen.findByText("1 DNS warning")).toBeInTheDocument();
  expect(screen.getByText(/^plex\.example\.no has a route/)).toBeInTheDocument();
  expect(screen.queryByText(/^nas\.example\.no has a route/)).not.toBeInTheDocument();
});

test("what a removed container left isn't called a route: a link is listed too", async () => {
  stubApi([ADGUARD_ROUTE]);
  answering("GET", "/api/docker/orphans", [{ id: "notes", name: "Notes", container: "notes-app", subdomain: null }]);
  renderPage();

  expect(await screen.findByText("1 left from a removed container")).toBeInTheDocument();
  const left = screen.getByText("Notes").closest("li")!;
  expect(within(left).getByRole("button", { name: "Delete" })).toBeInTheDocument();
});
