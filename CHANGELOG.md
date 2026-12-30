# Changelog

What changed for someone running Loskai, newest first. The reasons behind each change are
in [`HISTORY.md`](docs/project/HISTORY.md).

## Unreleased

What changed:

- **The terminal has arrow keys on a phone**, with **Esc**, **Tab** and **Ctrl**, in a row
  above it: a phone's keyboard has none of them, so a menu or tmux couldn't be used. Hold an
  arrow to repeat it; tap **Ctrl**, then a letter, to stop a command with Ctrl+C.

## 0.2.1 — 2026-12-28

After updating:

- **Install again**, once on each machine with SSH set up, in the machine's dialog: its cog
  is amber until then.

What changed:

- **A route can be renamed**: click its name on **Routing**, as you click its icon. Until now
  the name it was made with stayed, so two could be called the same on the Dashboard.
- **A machine's log no longer fills with refused `sudo` lines**: where your user's sudo asks
  for a password, Loskai's check of what runs there left `a password is required` in the
  log every 30 seconds. It now asks sudo once a day at most, and again when you press
  **Test** or Loskai restarts.

## 0.2.0 — 2026-12-25

After updating:

- **Install again**, once on each machine with SSH set up, in the machine's dialog: its cog
  is amber until then. Several changes below reach a machine only after it.
- **A route you set by hand to a container on Caddy's network** (`loskai-edge`): change its
  address to the container's name on that network, like `grafana.loskai-edge:3000`.
- **An AdGuard or Caddy LXC made before this version:** `pct set <ID> --cmode shell` on the
  Proxmox host, so its **Console** opens a shell.

What changed:

- **Enter and Esc both close a terminal that is done**: a finished action took Enter only,
  a shell that had ended Esc only. Each now says **Enter or Esc closes this.**
- **Confirm dialogs say what the action means for you**: Turn off SSH, Remove route, a
  Routing row's Delete and Docker's Remove said which keys, rewrites and entries go.
- **Picking Proxmox in Add route ticks Backend speaks HTTPS**: its web UI answers nothing
  else, so the route made from that pick didn't open.
- **A tmux session of your own named `claude-…` is listed**: tmux's card hid every session
  with that name, though only a project's is Claude Code's. One left from a deleted project
  shows there too, to attach to or end.
- **What a removed container left is called that**: Routing's banner said "orphaned routes"
  over rows that were links, or had no route at all.
- **Routing's DNS warnings are the routes' only**: a machine's warning showed there too,
  besides its own row on **Machines**.
- **A project can be read only**: its cog's **Make it read only** keeps it for pulling. Its
  **Push** is greyed, **Push all** leaves it out, and git refuses a push from it on the
  machine too, Claude's included. **Make it read and write** undoes it.
- **Menus open upward near the bottom of the screen**: what runs on a machine, a row's ⋯
  menu, a hint and the host list ran off the screen there, on the last machine of the
  Machines tab most of all.
- **A dialog taller than a phone's screen scrolls**, so its buttons can be reached: Add route,
  with the keyboard up, ran off the screen and wouldn't move.
- **Support Loskai**, in the sidebar above your name, opens the project's Ko-fi page in a new tab,
  and the README has its badge. An admin hides the link for everyone in **Settings** ›
  **General** › **Support link** (`SUPPORT_LINK=hidden`).
- **Updates without a password is called No sudo password**, beside a machine's Updates and
  in **Update all** alike — one name, where it had two.
- **A machine's SSH is one row and one dialog**: the last row of its overview says the user
  and port, and **SSH setup** opens the dialog with its switch, the login and the setup
  — where a whole SSH section sat between the overview and the tools.
- **Updates without a password is under Updates**, in a machine's General section — beside
  the Update it is about, where it was among the SSH settings.
- **A machine with Tailscale installed but not running answers in a fraction of the time**:
  its overview took 8 s on Bazzite, which ships Tailscale switched off. Each machine says
  its status line is older than this Loskai; **Install again** brings the change.
- **Loskai's log times each SSH command**: how long getting in took, and running it, per
  machine — to tell which half is slow on a machine that is.
- **A running project has a green dot before its name**, in place of **running** after it,
  which a long name pushed out of sight.
- **Delete project**, at the foot of a project's **Project settings**, deletes its folder
  on the machine. Its confirm says first what would go with it — commits not pushed,
  uncommitted changes, or no remote — and asks for the project's name typed before it goes.
  While Claude or its session runs there, it waits, with that session's **Attach** and
  **Stop** beside it.
- **Search in Projects narrows to the projects found**: type a project's name and each
  machine that has it shows only that one, so one project can be followed across machines.
  A machine's name still shows all of its.
- **Projects on every machine** has each project's cog, **Project settings**, as a
  machine's own Projects does, and **Machine** is a button there too.
- **A project's first Push sets where it goes**: a branch with no upstream yet follows
  origin's, so **New project**, a **Remote**, then **Push** works without the terminal. A
  project with no remote says where to set one.
- **A project's remote is in its settings**: **Remote**, under its cog, sets where **Pull**
  and **Push** go, adding one where it has none. The cog is now **Project settings**, and
  turns teal only for what replaces the machine's (a name, an email, its own key) — not for
  its remote.
- **Clone refuses an `https://` address with a user or token in it**: git asks for the login
  in the terminal instead, since the address is written to the SSH log.
- **One Projects button on a machine's row** in place of Git's, Claude Code's and tmux's.
  It opens that machine's projects with every button they have, its tmux sessions, and
  **Pull all**, **Push all**, **Clone**, **New project** and **New session** at the foot —
  whichever of those tools the machine has. Its count and amber are all three's.
- **A project gets its own tmux session** on a machine with tmux and no Claude Code:
  **Session** on its row opens it in the project's folder, starting it when it isn't
  running, and **End** ends it. The project says **running** while it is.
- **Every terminal has a copy icon**, the drop-down one too: it copies everything the
  terminal shows, a long line whole.
- **Pull** and **Push** drop down from the top of the page, as an update does, and say
  **Done** or **Failed** with git's last lines; a failure stays until you close it. So do
  **Pull all** and **Push all**.
- **Running an action again runs it again.** A run whose window was closed before Enter
  stayed on the machine, waiting, and the next **Push** (or any action) showed that old
  result and ran nothing. Now a run that has finished is closed and a new one starts; one
  still running is shown, as before.
- **Reboot** and **Shut down** are in a machine's ⋮ menu too, beside **Update system**, each
  asking first as in its dialog. **Delete machine** sits below a line, apart from them.
- **Installing Loskai's keys on a Proxmox host keeps its `authorized_keys` link.** Root's
  `~/.ssh/authorized_keys` there links to the cluster's `/etc/pve/priv/authorized_keys`;
  an install, or removing SSH, now writes that file and leaves the link, where before it put
  an ordinary file in the link's place.
- **Install again uses Loskai's own key** on a machine it already gets into: no machine
  password, and no hand edit. **I'll add it myself** now says to replace Loskai's old lines,
  since a new line added below an old one is never used.
- **A machine's cog turns amber when Loskai can't read its status**, or reads it from an
  older status line; its tooltip says what happened and to **Install again**. In the
  machine's dialog, **Keys** under **SSH** says **out of date** or **can't be read**, with
  **Install again** beside it.
- **Add SSH key**, in Git's **Keys**: pick the site, name the key, copy it, and open the
  site's SSH keys page to paste it. GitHub, GitLab and Codeberg are there; **Add a site…**
  keeps your own Forgejo or Gitea for every machine, its SSH address filled in from the web
  one. It replaces **New account key** and **New key for a host**; a key made for one host
  keeps working where `~/.ssh/config` names it. Each key there has **Delete** too.
- **Test key** and **Try every key**, under the list in Git's **Keys**, are gone: test a key
  with **Test** on its own row. Its host field lists the git sites again, filled in or not,
  with **Add a site…** at the bottom.
- Git's **Keys** shows each key under its name, its file beside it, and what uses it; its
  tag names only a site something uses it on, so an unused key no longer looks like the one
  in use.
- **A machine's row has a button for each tool it has**, in place of the Tools menu; its
  tooltip says how the tool stands, a small number counts its running sessions, and it turns
  amber when something there waits on you (a Claude session at a question, Tailscale logged
  out or waiting for approval). The terminal, the cog and ⋮ end every row, in the same
  place. **Add a route** and **Update system** moved into the ⋮ menu, beside **Delete
  machine**.
- **A machine's SSH keys are in one place, Git's Keys.** The **Keys (n)** button in the
  machine's SSH settings is gone. Git's **Keys** now has **Label** on every key, and lists a
  key nothing claims yet, such as a new machine's own, under **Not used by git yet**; a key
  labelled for logging in to other computers isn't listed.
- Claude's **Start** says when Claude isn't logged in on the machine, instead of starting a
  session whose Remote Control never connects.
- **On Fedora and Bazzite, Keys says which remotes use each key**, where it said Loskai
  didn't ask: the system's own ssh config nests its includes deeper than Loskai followed.
  Each machine asks you to click **Install again** once.
- **An image-based system, such as Bazzite, says it updates itself**: its **Update** is
  greyed and it offers no password rule, since its own updater handles it. Its overview
  also loads in a second instead of about 8.
- **A tmux session or project name typed with spaces gets dashes** as you type
  (`lima vm wrapper` → `lima-vm-wrapper`), instead of being refused when you click.
- When a Claude session is stopped at a question, such as whether to trust the folder, that
  project's **Attach** and the row's Claude button turn amber until it is answered, for
  everyone and on every device. Each machine asks you to click **Install again** once.
- A run Loskai refuses before its terminal opens, such as a tool missing on the machine, is
  in the machine's **Log** with why, and in the server's log.
- Git's **Keys** says when `~/.ssh/config` names a key it can't find on the machine — a host
  it is for may refuse every key while it does.
- **An update that finished shows its last lines** in the panel that drops down, where it
  was blank once tmux closed.
- **A dialog stays open when you drag out of it**, or into it: selecting a terminal's text
  past its edge closed it. A click outside still closes it.
- **Copy a port's address** from a machine's **n running** list: each port beside a
  container or a service copies the machine's address with it, like `192.168.10.50:8096`.
- **The AdGuard and Caddy LXCs' Console** in Proxmox opens a root shell, with no login. It
  relied on logging root in automatically, which could leave a login prompt no password
  answers. For an LXC made before: `pct set <ID> --cmode shell` on the Proxmox host.
- **Caddy's own certificate page**, at Caddy's address on port 80, is gone, and with it the
  Caddy row's link and **Copy cert page link** on **Routing**. Loskai's **Certificate** page
  is the one place to trust the certificate. Caddy at its address now answers "nothing is
  routed here"; a name typed there is still sent on to HTTPS.
- **A container on Caddy's network** (`loskai-edge`, in the Loskai + Caddy setup) is routed by its name on that
  network, like `grafana.loskai-edge:3000`, where it was `grafana:3000`. While the container
  was down, a machine on your network called `grafana` could get the route's traffic. A
  route that follows its container changes by itself; one set by hand, change its address.

## 0.1.1 — 2026-11-19

- **Sync** says what didn't sync — "Caddy can't be reached", then the error, once for the
  routes it hit; a route Caddy refused; AdGuard unreachable — where it said **Synced.**
  whatever Caddy answered. An AdGuard that isn't set up isn't asked. Loskai's log has each
  failure too.
- **Route AdGuard** works when AdGuard's URL names no port (it takes the one the scheme
  implies), and reaches an `https://` AdGuard over HTTPS. It failed with "upstream must
  include a port".
- **Make a link** is on every row without a route, with Caddy set up too: a route removed
  becomes a link on the same row. Adding the link by hand made a second row for the service.
- Dialogs say what an action does: **Delete stack** that the stack goes and its data stays,
  **Delete machine** that Loskai's access is taken off it. The route dialog is titled by what
  opened it (**Change URL**, **Assign a URL**, **Give it an HTTPS name**), and Routing's and
  the Dashboard's empty pages point at **Add route**.
- The launcher icon's remove **×** is there on a phone too; it showed only on hover.
- The Tailscale card's **Approve** and **Split DNS** links go to Tailscale's console at its
  current address, `console.tailscale.com`, with hints that match its menus.
- The Certificate page has an **Android** tab, picked on an Android phone, which was shown
  Linux's commands; the iPhone steps install the profile before trusting it. Caddy's own
  page says the same.
- A new route named like a link says to use **Give it an HTTPS name** on the link's row,
  the button that is there; it said **Assign a URL**.
- **With Caddy beside Loskai, or all three on one machine:** Loskai reaches Caddy and AdGuard
  as `caddy.loskai.internal` and `adguard.loskai.internal`. As `caddy` and `adguard`, while
  their container was down, a machine on your network with that name could answer — and get
  Loskai's routes, or AdGuard's password. Download your compose file again to get it.

## 0.1.0 — 2026-11-17 — first public release

Everything so far:

- **Routing** — give any service an HTTPS name in one step: Caddy route and AdGuard DNS
  entry together. Sources: a container, a service running on one of your machines (listed
  over SSH, by the port it listens on) or any IP and port; AdGuard in one click. Per route: HTTPS, HTTP or both, and whether the backend speaks HTTPS.
- **Machines** — name the computers on your network; every route on a machine's address is
  listed under it (its row opens like a stack's) and moves with it when the address changes.
  The machine Loskai runs on is listed before it is named, ready to name, and always first,
  tinted and tagged **Host**. A machine's name
  is its hostname. A Docker route can follow its
  container the same way. Loskai makes
  its own SSH key, used only after you type your password again, and keeps an SSH config of your
  machines — set a machine's SSH user and port in its form, download the file from
  Settings › SSH. Saving a machine with an SSH user sets SSH up: trust its host key, then type its
  password once and Loskai installs its key. Each machine then shows how much runs on it —
  containers, services, Proxmox guests — listed on a click, where a port adds a route and a
  guest is named as a machine (its address read from Proxmox) — and opens a terminal in the
  browser. Every terminal session is logged, in Settings › Logs. Loskai's key and the config
  download are in Settings › SSH; the cog on a machine's row opens its dialog, laid out like a
  settings window — one scroll, a side menu to jump around, a search — General (with its
  overview: system, memory, disks, updates waiting) and SSH, each field saving as you edit
  it, then its tools, what runs there, its log. **Tools** — found from what the machine has, nothing to
  enable: System (update, reboot, shut down — on General, by the overview; **Update all**,
  above the Machines tab's table, updates every machine one after another), Services (restart or stop a service or
  container), Proxmox (reboot or shut down a guest); a tool the machine lacks is offered to
  add, installing what it needs. Each runs in the machine's terminal, inside tmux when it
  has it. **tmux**: the machine's sessions — attach, end, start a new one. **Tailscale**:
  installed with its own installer; its card is two switches — **Connected** (the login
  link shows in the terminal; logged out and waiting for approval are said) and **Share
  this network**, which makes the machine a subnet router and says whether Tailscale has
  approved it yet — with the rest of the tailnet folded under them; the machine's Tailscale
  address in its overview. **Claude Code**: the
  git projects in the machine's projects folder (`~/projects`, changeable per machine in the
  Git card's Settings), each
  with its branch, commits not pushed, uncommitted changes, last commit and last Claude
  conversation; one Claude session per project, its buttons following it — **Start** (in
  the background, continuing the last conversation, in tmux with Remote Control, so it
  carries on in the Claude app; it says when Claude waits to be told to trust the folder),
  then **Attach** and **Stop**; **Update Claude** and **Stop all** on the card;
  **New project** makes the folder, `git init`, and starts Claude in it. **Projects**, above
  the Machines tab's table, shows every machine's projects in one place — each one's git and Claude
  session together, with their buttons, each machine's own tmux sessions under them, a strip of the machines to jump between, and New project and
  Clone on any of them. Tool cards come Git, Claude Code, Tailscale, tmux. The **Tools** button on a machine's row lists
  each added tool with how it stands there and opens it in a dialog — what it needs, and
  the tool itself; tmux's sessions are your own, Claude's are on their projects.
- **Deleting a machine**, or removing its SSH connection, takes Loskai's sudo rule and key
  off it first, with your password if the key is locked; one that can't be reached
  goes anyway, with a warning that they are still there. Changing a machine's SSH user
  takes them off the old user the same way.
- **How long the SSH key stays unlocked** is a setting in Settings › SSH: 15 minutes, 1, 3,
  8 or 24 hours (`SSH_UNLOCK_MINUTES` too) — and restarting Loskai doesn't lock it. It asks
  for your password in one dialog, only when you do something that needs it. An admin can
  switch the asking off (**Ask for your password**, `SSH_ASK_PASSWORD`), for one person on a
  LAN or tailnet.
- **Updates without a password** — a machine's SSH section can allow System's Update to run
  without sudo asking: a sudo rule for exactly its update commands, switched on (with the
  password once) and off in its SSH section, and taken off with the machine.
- **Git** — a tool for a machine's git: its commit name and email (`git config --global`),
  read and set in a dialog from **Settings** in its card's header — and, in a project's
  **Project overrides** (its cog), that project's own — and the projects folder Claude Code finds its projects in.
  Its projects have **Pull** (fast-forward only), **Push** and **Terminal**; **Pull all**
  pulls every project with a remote, **Push all** pushes every one with commits to push,
  and **Clone** takes a repository's address
  (`https://…`, `ssh://…` or `git@host:path`) into the projects folder. They run in the
  terminal as the machine's SSH user: over SSH with that user's own keys — **Keys** lists
  them, where each is used (every remote of every project and submodule, through
  `~/.ssh/config` aliases too) and their fingerprints, each with Copy (ready to paste) and Add it (where it goes), Test on a
  host you name (where it came from), Label (what it is for, written on the key) and Delete (never one `~/.ssh/config` names); Test key on a host tries the keys meant for it,
  each alone, and says which get in and as whom — Try every key tries them all, at most
  10 — and New key for a host makes one per platform, and makes an account key; a project can have its own deploy key in place
  of the machine's (**Own key**) — over HTTPS asking for a login there when the remote needs
  one.
- **Actions that run by themselves** — System's, Services, Proxmox, ending a tmux session,
  Tailscale's switches, adding a tool — ask for sudo's password in a dialog first, only
  when sudo would, check it on the machine, and run in a small terminal that drops down from
  the top of the page rather than a dialog: done, it stays three seconds (hover holds it,
  Keep open keeps it) and slides away; failed, it stays with its exit code.
- **Escape closes a dialog**, the top one only, as clicking outside it does. In a field being
  edited it first puts the value back; in a terminal it goes to the program there, until
  the session has ended. A tool's run closes its window on the Enter its prompt asks for.
- **Terminals** — Tab completes, Ctrl+Shift+C copies, Ctrl+V pastes. What a program in the
  terminal copies — tmux, Claude Code's `c`, an editor — reaches your clipboard (OSC 52);
  Shift+drag selects even where a program uses the mouse. The container terminal
  now shows bash's prompt and error messages (it hid them before), and opens a shell in
  images without bash.
- **Docker** — containers grouped by stack, with start/stop, update, logs, a terminal,
  stack editing — a form for settings and folders, or the files as text — and unused-volume
  cleanup. Containers you already run are listed from the start, with a guide to bringing
  them in — installing the recipe over your existing data, where there is one.
- **Install wizard** — apps from recipe repos, with their own icons, routed on install.
  **Check for updates** shows which installed recipes have a newer version and what
  changes; Update replaces the recipe's `compose.yml` and keeps your settings and folders.
  Optional features a recipe offers — Jellyfin's hardware transcoding — are checkboxes, at
  install or later under Edit. An app that logs a link to open after install — Tailscale's
  login — shows it on the wizard's last step. Without Caddy set up, the last step offers a
  link instead of a route — Loskai can run alone, for Docker and Machines (install guide,
  "Loskai alone").
- **The status line, version 10** — reading what runs on a machine no longer fills its auth
  log: sudo is used only where it needs no password, where every poll was logged as a
  refused sudo — for a user without sudo, and for one with Loskai's rule for updates, whose
  ports and Proxmox guests then read as none. On Proxmox it lists the guests once, not twice. It says
  Tailscale's state and which networks the machine shares, for the Tailscale card. A
  machine shows "install again" until its line is reinstalled.
- **Links** — a name and an address (`http://<ip>:<port>`) the Dashboard opens directly, with
  no Caddy or AdGuard: Add route offers Route or Link, and only Link while Caddy isn't set
  up. A container's link uses the port it's published on and follows it. A link becomes a
  route with Assign a URL. The desktop launcher list (`GET /api/launcher`) includes them.
- **Dashboard** — every service as a launcher card, usable without logging in.
- **Certificate page** — installs Caddy's root certificate on each device, once.
- **From outside, with Tailscale** — a subnet router shares your LAN with your tailnet, so
  your routed names work away from home: **Share this network** on any machine's Tailscale
  tool, or the Tailscale recipe on the Docker host. With the Docker host's
  Tailscale address in Settings › General (`HOST_TAILSCALE_IP`), the Machines tab manages
  machines on your tailnet too — from any browser, Tailscale or not. See the Tailscale guide.
- **Its own icon**, in the browser tab and on a phone's home screen.
- **The sidebar collapses** to its icons, and the browser remembers it.
- **Help you can tap** — a word underlined with dots has more to say: point at it, or tap it
  on a phone, for a small box. A button that can't be used says why the same way.
- **The Simply Sunde look** — the brand's palette, fonts, square corners and the bar its
  buttons fill with on hover. The original look stays as **Legacy**: Settings › General,
  for every account and the Dashboard (`UI_LOOK`). Light or dark stays each browser's.
- **On a phone** — the sidebar is a drawer behind a Menu button, so each page gets the whole
  width; a page's buttons sit under its title, Settings' categories are a strip across the
  top, and the larger dialogs fill the screen. Tables become a list of cards — each row's
  name, then its status and buttons — instead of columns too narrow to read.
- **First run** — a new Loskai opens on a welcome page: your account, the domain your names
  end in and the Docker host's address (filled in from the address you opened). Tick **I want
  secure HTTPS connections** to give it Caddy's and AdGuard's too; without them Loskai runs
  on links, and shows no Certificate tab. What the compose file or `.env` set is shown, not
  asked, and everything on the page is in Settings afterwards.
- **Accounts** — the welcome page creates the admin account; Settings › Users adds more, each with
  a level that adds to the ones below: 1 Routing, 2 Docker, 3 Machines, 4 Settings (an
  admin). An open
  Loskai page keeps you signed in, even in a background tab, as Proxmox's does; you are
  signed out 2 hours after the last one closes (Settings › Security). Logging out ends your
  sessions on every device, and an open terminal with them, as lowering an account's level below a terminal's tab does. Your
  name in the sidebar opens a menu: your level, Change password and Log out. Each account unlocks Loskai's SSH key with its own password.
  An existing install's password becomes the account `admin`. An account saved with tabs,
  before levels, gets the level of its highest tab — and with it the lower tabs it may not
  have had (Docker, for one with Machines): check Settings › Users after upgrading.
- **Logs** — Settings › Logs, an admin's: each sign-in and wrong password (when, the
  username typed, from where — and which prompt, when it was asked again to unlock the SSH
  key or change a password), and the SSH log. A machine's dialog shows its own to an admin.
- **Installs from published images** — download one compose file and `docker compose up -d`;
  nothing is built on your server. `docker compose pull` updates, `LOSKAI_VERSION` pins a
  release. Images for `amd64` and `arm64` (a Raspberry Pi). A `.env` is optional.
- **Security** — accounts with levels, enforced by the API; only Loskai's own pages can act
  with its session, not your other apps under the same domain; the app runs as the owner of
  its data folder, not root; secrets on disk are owner-only ([SECURITY.md](SECURITY.md)).
