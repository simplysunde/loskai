"""Settings manager — the priority chain: env var > settings.json > unset.

`config.settings` supplies the env layer; `settings.json` (in the data volume) is the
stored layer. Each value is resolved and tagged with its source so the UI can show
env-set values read-only. Passwords are not settings: accounts live in `users.json`
(`users.py`).
"""

import logging
from collections.abc import Callable
from ipaddress import ip_address
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlparse

from fastapi import APIRouter, Body, HTTPException

from ..config import DEFAULT_RECIPES_REPO
from ..config import settings as env
from . import store

logger = logging.getLogger(__name__)

Source = Literal["env", "stored", "unset"]

# Keys that can come from either env or settings.json (source-tracked, UI-editable).
CONFIGURABLE_KEYS = [
    "caddy_admin_url",
    "adguard_url",
    "adguard_user",
    "adguard_password",
    "wireguard_dashboard_url",
    "base_domain",
    "caddy_host_ip",
    "host_ip",
    "host_tailscale_ip",
    "recipes_repos",
    "git_sites",
    "certificate_tab",
    "ssh_unlock_minutes",
    "ssh_ask_password",
    "session_idle_minutes",
    "ui_look",
    "support_link",
]
# Rendered as password inputs in the UI (value still returned over the auth-gated API).
SECRET_KEYS = {"adguard_password"}

# What first-run setup asks for, in the page's order: the two things Loskai can't find from
# inside its container, then what HTTPS names need. `POST /api/auth/setup` stores these and
# no other key, and `setup_view` says which the compose file or `.env` already set.
SETUP_KEYS = ("base_domain", "host_ip", "caddy_admin_url", "adguard_url", "adguard_user", "adguard_password")

# Configurable keys with **no env layer** — stored or unset, never set from the
# environment. `_resolve` needs no special case (there is simply no attribute of that name
# on `config.Settings`); this names them so the three-places enumeration test can tell a
# deliberately stored-only key from one forgotten in `config.Settings`.
#
# `git_sites` is the other: the git sites added in Git's Keys (`PUT /api/ssh/git-sites`),
# checked by the SSH module, which owns what one is (`tool.parse_git_sites`).
#
# `recipes_repos` is a list of rows managed in Settings > General, and
# nothing about recipe sources is needed before the UI is reachable — unlike a service URL
# or the admin password, which are the reason the env layer exists at all. Giving it one
# would mean two ways to say the same thing, and would let the editor go read-only for a
# value you can always just edit.
STORED_ONLY_KEYS = {"recipes_repos", "git_sites"}

# Where the Certificate page appears in the nav. This is presentation, not a security
# boundary: the root CA it hands out is public material (every LAN device installs it),
# so `GET /api/caddy/root-certificate` stays public in all three modes — see
# docs/guides/certificate-setup.md.
CERTIFICATE_TAB_MODES = ("public", "admin", "hidden")
CERTIFICATE_TAB_DEFAULT = "public"

# How long typing your password unlocks Loskai's SSH key (modules/ssh/unlock.py), in
# minutes — a few fixed choices, from a short sudo-like window to a working day and a whole
# one. Logging out locks it whatever this says.
SSH_UNLOCK_CHOICES = ("15", "60", "180", "480", "1440")
SSH_UNLOCK_DEFAULT = "15"

# Whether using Loskai's SSH key asks for your password at all. "no": any signed-in account
# with the Machines tab uses it as it is — for one person on a LAN or tailnet, over HTTPS;
# a stolen or unattended session then reaches the machines at once (SECURITY.md).
SSH_ASK_PASSWORD_CHOICES = ("yes", "no")
SSH_ASK_PASSWORD_DEFAULT = "yes"

# How long a session lasts without activity, in minutes; each request renews it. 2 hours,
# like Proxmox's ticket, unless chosen otherwise — up to a week.
SESSION_IDLE_CHOICES = ("30", "60", "120", "480", "1440", "10080")
SESSION_IDLE_DEFAULT = "120"

# The look every page wears: the Simply Sunde brand's (the frontend's `html.brand`), or the
# legacy one under it. Presentation only; light or dark is each browser's own choice.
UI_LOOK_CHOICES = ("simplysunde", "legacy")
UI_LOOK_DEFAULT = "simplysunde"

# Whether the account menu has the Support Loskai link — to Ko-fi, the project's only
# donation link — for every account. An admin's choice; shown until hidden.
SUPPORT_LINK_CHOICES = ("shown", "hidden")
SUPPORT_LINK_DEFAULT = "shown"

# The settings that are one of a few choices: the choices, the default, and what a value
# outside them is told (`_validate`). The env layer isn't validated, so `choice` reads a
# value outside them as the default.
_CHOICES = {
    "certificate_tab": (CERTIFICATE_TAB_MODES, CERTIFICATE_TAB_DEFAULT, "Certificate tab must be one of {}"),
    "ssh_unlock_minutes": (
        SSH_UNLOCK_CHOICES, SSH_UNLOCK_DEFAULT, "How long the SSH key stays unlocked must be one of {} minutes",
    ),
    "ssh_ask_password": (
        SSH_ASK_PASSWORD_CHOICES, SSH_ASK_PASSWORD_DEFAULT, "Whether the SSH key asks for your password must be one of {}",
    ),
    "session_idle_minutes": (
        SESSION_IDLE_CHOICES, SESSION_IDLE_DEFAULT, "How long a session lasts idle must be one of {} minutes",
    ),
    "ui_look": (UI_LOOK_CHOICES, UI_LOOK_DEFAULT, "The look must be one of {}"),
    "support_link": (SUPPORT_LINK_CHOICES, SUPPORT_LINK_DEFAULT, "The support link must be one of {}"),
}

# Recipe sources are the one configurable value that is a list rather than a string: a
# git repo per entry, each independently enabled. Capped only to keep one bad PUT from
# turning "Refresh recipes" into an unbounded pile of git clones.
MAX_RECIPE_SOURCES = 20


def _path() -> Path:
    return Path(env.data_dir) / "settings.json"


def _as_object(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise store.CorruptStoreError(f"{_path()} must contain a JSON object")
    return raw


def _read_stored() -> dict[str, Any]:
    return _as_object(store.read_json(_path(), {}))


def verify_readable() -> None:
    """Fail fast at startup when settings.json exists but doesn't parse.

    Deliberately *not* a fall back to an empty dict: an install from before accounts
    keeps its admin password here until `users.ensure_seeded` moves it, and the first
    write would clobber every other stored key.
    Raises `store.CorruptStoreError` (naming the path) — startup then aborts.
    """
    _read_stored()


def _update_stored(mutate: Callable[[dict[str, Any]], dict[str, Any]]) -> None:
    """The one write path for settings.json — read-modify-write under the store lock, so
    two saves in flight can't each write back a dict missing the other's key."""
    store.update_json(_path(), {}, lambda raw: mutate(_as_object(raw)))


def _resolve(key: str, stored: dict[str, Any]) -> tuple[Any, Source]:
    """Resolve one key against an already-read stored dict (avoids re-reading the file)."""
    env_val = getattr(env, key, None)
    if env_val not in (None, ""):
        return env_val, "env"
    stored_val = stored.get(key)
    if stored_val not in (None, ""):
        return stored_val, "stored"
    return None, "unset"


def resolve(key: str) -> tuple[Any, Source]:
    """Return (value, source) for a configurable key following the priority chain."""
    return _resolve(key, _read_stored())


def value(key: str) -> Any:
    return resolve(key)[0]


def choice(key: str) -> str:
    """A choice setting's value — the default when unset or not one of its choices (a typo
    in `CERTIFICATE_TAB` falls back rather than hiding the page by accident)."""
    choices, default, _ = _CHOICES[key]
    val = str(value(key) or "")
    return val if val in choices else default


def certificate_tab() -> str:
    """The Certificate page's nav visibility. Hidden while Caddy isn't set up, whatever the
    setting says: Loskai then runs on links, and there is no certificate to hand out."""
    return choice("certificate_tab") if value("caddy_admin_url") else "hidden"


def ssh_unlock_seconds() -> int:
    """How long an unlock of the SSH key lasts."""
    return int(choice("ssh_unlock_minutes")) * 60


def ssh_asks_password() -> bool:
    """Whether using the SSH key needs an unlock — your password typed again."""
    return choice("ssh_ask_password") == "yes"


def session_idle_seconds() -> int:
    """How long a session lives without a request."""
    return int(choice("session_idle_minutes")) * 60


def _source_view(entry: Any) -> dict[str, Any]:
    """One stored source entry, normalised for both the scanner and the UI.

    `builtin` is derived from the URL rather than stored, so the flag can never disagree
    with what `DEFAULT_RECIPES_REPO` currently is — including after that constant moves
    to the public repo, when the old URL simply stops being the built-in one.
    """
    entry = entry if isinstance(entry, dict) else {"url": str(entry)}
    url = str(entry.get("url") or "").strip()
    return {
        "url": url,
        "enabled": bool(entry.get("enabled", True)),
        "name": entry.get("name") or None,
        "builtin": url == DEFAULT_RECIPES_REPO,
    }


def recipe_sources() -> tuple[list[dict[str, Any]], Source]:
    """The install wizard's git sources, in priority order, with their source tag.

    Unset means *nothing configured yet*, not *no sources*: the list is seeded with the
    built-in default so a fresh install has somewhere to sync from. Which is why a stored
    empty list is a real value here and never an unset marker — deleting every source is
    how you say "none", and it has to survive a restart rather than re-seeding itself.

    The local `recipes/` dir is not in this list. It is always scanned, needs no URL, and
    cannot be disabled — see `recipes.py`, which appends it last.
    """
    val, source = _resolve("recipes_repos", _read_stored())
    if source != "unset":
        entries = val if isinstance(val, list) else []
        return [_source_view(e) for e in entries if _source_view(e)["url"]], source
    return [_source_view({"url": DEFAULT_RECIPES_REPO})], "unset"


def get_view() -> dict[str, Any]:
    """Source-tagged settings for GET /api/settings."""
    stored = _read_stored()  # read once, resolve every key against it
    view: dict[str, Any] = {}
    for key in CONFIGURABLE_KEYS:
        val, source = _resolve(key, stored)
        view[key] = {"value": val, "source": source, "secret": key in SECRET_KEYS}
    # The one structured value: the generic resolve above reports it unset on a fresh
    # install, but the editor has to render the seeded built-in default (and its toggle),
    # so the effective list replaces it. `builtin` on the entry is what labels the default.
    sources, sources_source = recipe_sources()
    view["recipes_repos"] = {"value": sources, "source": sources_source, "secret": False}
    # stacks_dir is env-only (drives the compose mount) — always shown read-only.
    view["stacks_dir"] = {"value": env.stacks_dir, "source": "env", "secret": False}
    return view


# The settings that must be a bare IP — no scheme or port — and how a refusal names each.
# Each is written where only an address works: every AdGuard rewrite's answer, the host
# before a published port in a container's upstream, each machine's `from=`.
_BARE_IPS = {
    "caddy_host_ip": ("Caddy LAN IP", "192.168.10.100"),
    "host_ip": ("Host IP", "192.168.10.50"),
    "host_tailscale_ip": ("Tailscale IP", "100.101.102.103"),
}


def setup_view() -> dict[str, Any]:
    """The setup page's fields as `get_view` shows them, for `GET /api/auth/status` while no
    account exists. That answer is public, so a secret's value is never in it."""
    view = get_view()
    return {key: {**view[key], "value": None if view[key]["secret"] else view[key]["value"]} for key in SETUP_KEYS}


def _validate(key: str, val: Any) -> None:
    """Reject values that would corrupt downstream use. Raises ValueError (→ 422)."""
    if key in _BARE_IPS:
        label, example = _BARE_IPS[key]
        try:
            parsed = ip_address(str(val).strip())
        except ValueError:
            raise ValueError(f"{label} must be a bare IP address (e.g. {example}) — no scheme or port")
    if key == "caddy_host_ip":
        # AdGuard hands this answer to every LAN client (`_unreachable`). Both fail as a
        # refused connection, never as a DNS error, which is why they are caught here.
        reason = _unreachable(parsed)
        if reason == "loopback":
            raise ValueError(
                "Caddy LAN IP must be an address other machines can reach — a loopback "
                "address (e.g. 127.0.0.1) makes every client resolve the service to "
                "itself. Use the host's LAN IP (e.g. 192.168.10.100)"
            )
        if reason == "unspecified":
            raise ValueError(
                "Caddy LAN IP must be a specific address — 0.0.0.0 (and ::) means 'any "
                "interface', which is something to listen on, not something to connect "
                "to. Use the host's LAN IP (e.g. 192.168.10.100)"
            )
    if key in _CHOICES and val not in _CHOICES[key][0]:
        choices, _, refusal = _CHOICES[key]
        raise ValueError(refusal.format(", ".join(choices)))
    if key == "git_sites":
        # Imported here: the SSH module is above this one, and imports it.
        from ..modules.ssh.tool import parse_git_sites

        if parse_git_sites(val) != val:  # a refusal is a ToolError, a ValueError
            raise ValueError("Git sites are stored as PUT /api/ssh/git-sites keeps them")
    if key == "recipes_repos":
        if not isinstance(val, list):
            raise ValueError("Recipe sources must be a list")
        if len(val) > MAX_RECIPE_SOURCES:
            raise ValueError(f"At most {MAX_RECIPE_SOURCES} recipe sources")
        seen: set[str] = set()
        for entry in val:
            if not isinstance(entry, dict):
                raise ValueError("Each recipe source must be an object with a 'url'")
            url = str(entry.get("url") or "").strip()
            if not url:
                raise ValueError("A recipe source needs a 'url'")
            # http(s) only. `git clone` would also take ssh:// or a local path, but the
            # sync is deliberately anonymous (public repos, no key material in Loskai),
            # and a bare path would point the wizard at the container's own filesystem.
            if not url.startswith(("http://", "https://")):
                raise ValueError(
                    f"Recipe source must be an http:// or https:// git URL — got '{url}'"
                )
            if url in seen:
                raise ValueError(f"Duplicate recipe source: {url}")
            seen.add(url)


def _apply(payload: dict[str, Any], stored: dict[str, Any]) -> dict[str, Any]:
    """`stored` with `payload` put into it — what `update` writes and `check` only tries.
    Env-sourced and non-configurable keys are ignored."""
    for key, val in payload.items():
        if key not in CONFIGURABLE_KEYS:
            continue
        if _resolve(key, stored)[1] == "env":
            continue  # env wins — never override from the UI
        # A field's spaces are never meant: an address pasted with a newline would be
        # written into every machine's `from=` with it. A password's may be.
        if isinstance(val, str) and key not in SECRET_KEYS:
            val = val.strip()
        if val in (None, ""):
            stored.pop(key, None)
        else:
            # An empty *list* is not an unset value: `recipes_repos: []` is how "no
            # git sources at all" is stored, and it has to persist rather than let
            # the built-in default re-seed itself on the next read.
            _validate(key, val)  # raises before anything is written
            stored[key] = val
    return stored


def update(payload: dict[str, Any]) -> dict[str, Any]:
    """Persist stored settings. Env-sourced and non-configurable keys are ignored."""
    _update_stored(lambda stored: _apply(payload, stored))
    return get_view()


def check(payload: dict[str, Any]) -> None:
    """Raise the `ValueError` `update(payload)` would, writing nothing — for first-run setup,
    which must refuse a wrong answer before it makes the account."""
    _apply(payload, _read_stored())


# --- Admin password hash (stored, never returned) ---



# --- Answer-IP derivation (used by the AdGuard rewrite / assign flow) ---


def _unreachable(ip) -> str | None:
    """Why no LAN client can connect to this IP, if none can: two parse as valid IPs but
    are not destinations — loopback (every client resolves the service to itself) and the
    unspecified address `0.0.0.0` / `::` (a bind wildcard, a thing to listen on)."""
    return "loopback" if ip.is_loopback else "unspecified" if ip.is_unspecified else None


def _usable_answer_ip(candidate: str, source: str) -> str | None:
    """Drop an answer IP no LAN client can connect to, else pass it through.

    Whether the value is a well-formed IP at all is `_validate`'s job; one that doesn't
    parse is passed through so this stays a single-purpose guard.
    """
    try:
        parsed = ip_address(str(candidate).strip())
    except ValueError:
        return candidate
    reason = _unreachable(parsed)
    if reason:
        logger.warning(
            "ignoring %s answer IP %s from %s — set CADDY_HOST_IP to the host's LAN IP, "
            "or routed services resolve to nothing a client can reach",
            reason,
            candidate,
            source,
        )
        return None
    return candidate


def caddy_admin_host() -> str | None:
    """CADDY_ADMIN_URL's hostname — how Caddy's own container is found among Docker's, to
    decide how it dials each container (`docker/logic.upstream_mode`). An IP host matches
    no container, which is right: Caddy is then off-box."""
    return urlparse(value("caddy_admin_url") or "").hostname


def dns_context() -> tuple[str | None, str | None]:
    """The base domain and the address every DNS rewrite answers with — read together by
    everything that writes, checks or lists a route's rewrite."""
    return value("base_domain"), derive_caddy_host_ip()


def derive_caddy_host_ip() -> str | None:
    """The IP DNS rewrites resolve to: explicit CADDY_HOST_IP, else the host of
    CADDY_ADMIN_URL when that host is an IP. A hostname (Docker mode) returns None —
    CADDY_HOST_IP must be set explicitly there.

    **Never returns a loopback or unspecified address**, from either source. AdGuard hands
    the answer to every LAN client, so `127.0.0.1` makes each one resolve the routed service
    to itself and `0.0.0.0` names no host at all.
    `_validate` blocks that on the way in, but only for the UI: `CADDY_HOST_IP` can also
    arrive from the environment, which never passes through validation, and the derived
    path picks it up silently from a loopback `CADDY_ADMIN_URL`.

    Dropping to None rather than raising is deliberate — it is the same state as an unset
    answer IP, which every caller already handles (the rewrite is skipped, the UI reports
    it unconfigured). Raising would fail an /api/health poll and an assign for what is a
    configuration problem, not a runtime one.
    """
    explicit = value("caddy_host_ip")
    if explicit:
        return _usable_answer_ip(explicit, "CADDY_HOST_IP")
    host = caddy_admin_host()
    if not host:
        return None
    try:
        ip_address(host)
    except ValueError:
        return None
    return _usable_answer_ip(host, "CADDY_ADMIN_URL")


router = APIRouter(prefix="/api", tags=["settings"])


@router.get("/settings")
def get_settings() -> dict[str, Any]:
    """Every tab reads a setting or two (the base domain); only an admin sees the secrets."""
    from .auth import current_user  # auth imports this module

    view = get_view()
    me = current_user()
    if me is None or not me.admin:
        for entry in view.values():
            if entry["secret"]:
                entry["value"] = None
    return view


@router.put("/settings")
def put_settings(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    try:
        return update(payload)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
