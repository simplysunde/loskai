"""The instance list — Loskai's one persistent domain object.

A Docker container and an external LAN service are the same struct with a different
`type`. A *route* is not stored separately: it is simply an instance that has a
`subdomain`. Runtime container state (status/CPU/RAM) is never stored here — it is
read live from the Docker socket and joined at display time via `container`.
"""

import logging
from collections.abc import Callable
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, ValidationError, model_validator

from ..config import settings as env
from . import access, auth, icons, store
from .errors import LoskaiError

logger = logging.getLogger(__name__)


class Instance(BaseModel):
    id: str  # stable slug — also the Caddy @id
    name: str  # display name
    type: Literal["docker", "external"]
    kind: Literal["service", "machine"] = "service"  # what it *is*: a published service, or
    # an address other routes point at. Set from `route_mode` on assign; back-filled below
    # for records written before the field existed.
    subdomain: str | None = None  # null = tracked, no route assigned
    route_mode: Literal["proxy", "dns_only", "direct"] = "proxy"  # proxy = Caddy+AdGuard
    # (default); dns_only = AdGuard rewrite straight to `upstream`, no Caddy route, no TLS;
    # direct = a link: no subdomain, no Caddy, no AdGuard — opened at its upstream (is_link)
    upstream: str | None = None  # host:port (proxy, direct) or a bare IP (dns_only)
    upstream_tls: bool = False  # dial the upstream over HTTPS, cert unverified (e.g. Proxmox)
    scheme: Literal["https", "both", "http"] = "https"  # which port(s) Caddy serves this on.
    # Exists for clients that cannot hold a custom root CA — dumb devices, other containers
    # calling by name, scripts. Not a performance setting. Ignored when route_mode=dns_only.
    container: str | None = None  # container name/id (docker type only)
    origin: str | None = None  # built-in network service this routes ("adguard"/"gateway"/"caddy")
    # The upstream is derived from the live container (logic.suggested_upstream) and
    # rewritten when it starts on a different port — see shared/follow.py. Declared, never
    # inferred: False keeps a stored upstream exactly as set.
    follow_container: bool = False
    dns_answer: str | None = None  # Caddy IP last written to AdGuard for this name
    private: bool = False  # hide from the public dashboard (still fully managed)
    icon: str | None = None  # launcher icon filename in <data_dir>/icons (see shared/icons.py)
    # A machine's projects folder, relative to its SSH user's home ("" for home itself);
    # None for the default (modules/ssh/tool.py, `DEFAULT_PROJECTS_FOLDER`).
    projects_folder: str | None = None


    @model_validator(mode="before")
    @classmethod
    def _derive_kind(cls, data: Any) -> Any:
        """Back-fill `kind` for records written before it existed, from the shape the code
        used to infer it from: an upstream with no port is an address, not a service. Runs
        only when the field is absent, so a stored `kind` always wins — this is a migration
        that needs no migration step, and the next write persists the answer."""
        if isinstance(data, dict) and not data.get("kind"):
            upstream = data.get("upstream") or ""
            data = {**data, "kind": "machine" if upstream and ":" not in upstream else "service"}
        return data


def _path() -> Path:
    return Path(env.data_dir) / "instances.json"


def _records(raw: Any) -> list[Instance]:
    """Parse the stored array. Records that don't parse are logged and skipped.

    Unlike settings.json (which fails startup — see `settings.verify_readable`), this
    file carries display state only, so one hand-edited row must not take the app down.
    A *file*-level parse error still raises `store.CorruptStoreError`: an unreadable
    file is not an empty one, and returning [] would let the next write erase it.
    """
    if not isinstance(raw, list):
        raise store.CorruptStoreError(f"{_path()} must contain a JSON array")
    records: list[Instance] = []
    for item in raw:
        try:
            records.append(Instance(**item))
        except (ValidationError, TypeError) as exc:
            logger.warning(
                "skipping unreadable record in %s: %s (record: %r)", _path(), exc, item
            )
    return records


def list_instances() -> list[Instance]:
    return _records(store.read_json(_path(), []))


def _update(mutate: Callable[[list[Instance]], list[Instance]]) -> None:
    """The one write path for instances.json — read-modify-write under the store lock.
    Without it, an assign or reconcile on the event loop and a PATCH in the threadpool
    can each write back a list missing the other's record."""
    store.update_json(
        _path(), [], lambda raw: [i.model_dump() for i in mutate(_records(raw))]
    )


def get_instance(instance_id: str) -> Instance | None:
    return next((i for i in list_instances() if i.id == instance_id), None)



def require(instance_id: str) -> Instance:
    """The record — or a 404, the one "not found" every lookup by id answers."""
    inst = get_instance(instance_id)
    if inst is None:
        raise LoskaiError(f"instance '{instance_id}' not found", 404)
    return inst

NAME_MAX = 80


def clean_name(name: str) -> str:
    """The name of a route or a link, as it is stored — or a 422. Any words will do, the same
    as another's too: the address under it tells two apart. (A machine's is its hostname.)"""
    name = name.strip()
    if not name:
        raise LoskaiError("a name can't be empty", 422)
    if len(name) > NAME_MAX:
        raise LoskaiError(f"a name is at most {NAME_MAX} characters", 422)
    return name


def get_by_container(container: str) -> Instance | None:
    """The instance linked to a container (one per container) — used to keep a container
    assign idempotent so it never creates a duplicate docker instance."""
    return next((i for i in list_instances() if i.container == container), None)


def get_by_origin(origin: str) -> Instance | None:
    """The instance routing a built-in network service (AdGuard/Gateway/Caddy) — the
    external-service analogue of `get_by_container`, so its assign stays idempotent."""
    return next((i for i in list_instances() if i.origin == origin), None)


def on_address(host: str) -> list[Instance]:
    """Every service whose upstream host is `host` — the routes on the machine at that
    address. Worked out from the upstream, never stored: a machine's only identity on the
    network is its address, so there is no link to keep in step with it."""
    return [
        i for i in list_instances()
        if not is_machine(i) and i.upstream and i.upstream.rpartition(":")[0] == host
    ]


def fqdn(subdomain: str, base_domain: str) -> str:
    """A route's full name — the one Caddy serves and AdGuard answers for."""
    return f"{subdomain}.{base_domain}"


def require_base(base_domain: str | None) -> str:
    """The base domain every route's name needs — or a 400 saying where to set it."""
    if not base_domain:
        raise LoskaiError("base_domain is not set — configure it in Settings", 400)
    return base_domain


def web_scheme(instance: Instance) -> str:
    """The scheme a link to this route uses. An `http` route has no certificate by design,
    so linking it as https would send every visitor into a failed TLS handshake."""
    return "http" if instance.scheme == "http" else "https"


def is_link(instance: Instance) -> bool:
    """True for a link: a name and an address the Dashboard opens directly, with no
    subdomain — so nothing that reads routes (Caddy, AdGuard) ever sees it."""
    return instance.route_mode == "direct"


def icon_url(instance: Instance) -> str | None:
    """Where a record's uploaded icon is served — None for the generic glyph."""
    return f"/api/instances/{instance.id}/icon" if instance.icon else None


def open_url(instance: Instance, base_domain: str | None) -> str | None:
    """Where a person opens this record — the one place it is decided, for the Dashboard,
    the launcher and the route and container rows. A route at its name; a link at its
    address, over https when its upstream speaks it; a machine, an unrouted record, or a
    route while no base domain is set: nowhere."""
    if is_machine(instance):
        return None
    if is_link(instance):
        if not instance.upstream:
            return None
        return f"{'https' if instance.upstream_tls else 'http'}://{instance.upstream}"
    if instance.subdomain and base_domain:
        return f"{web_scheme(instance)}://{fqdn(instance.subdomain, base_domain)}"
    return None


def follows_container(instance: Instance) -> bool:
    """A record whose upstream the follower keeps in step with its container: a proxied
    route, or a link, that declared it. Unassigning a route keeps `follow_container`, so
    the route itself is checked too."""
    return bool(
        instance.follow_container
        and instance.container
        and (is_link(instance) or (instance.subdomain and instance.route_mode == "proxy"))
    )


def is_machine(instance: Instance) -> bool:
    """True if this instance is an *address* rather than a service — the thing routes sit
    on. Declared on the record now, not inferred from the upstream's shape."""
    return instance.kind == "machine"


def upsert_instance(instance: Instance) -> Instance:
    """Insert or replace by `id` — the one write path (create and edit converge here)."""

    def replace(instances: list[Instance]) -> list[Instance]:
        for idx, existing in enumerate(instances):
            if existing.id == instance.id:
                instances[idx] = instance
                return instances
        return [*instances, instance]

    _update(replace)
    return instance


def update_fields(
    instance_id: str, when: Callable[[Instance], bool] | None = None, **fields: Any
) -> Instance | None:
    """Set these fields of one record, and nothing else — under the store lock, so a change
    made since it was read (the follower re-pointing it, an assign) is kept. A caller that
    awaits between reading a record and writing it back must use this, never
    `upsert_instance`. With `when`, only while the record as stored still passes it
    (compare-and-set). Returns the updated record, or None when it is gone or didn't pass."""
    updated: list[Instance] = []

    def apply(instances: list[Instance]) -> list[Instance]:
        for idx, inst in enumerate(instances):
            if inst.id == instance_id and (when is None or when(inst)):
                instances[idx] = inst.model_copy(update=fields)
                updated.append(instances[idx])
        return instances

    _update(apply)
    return updated[0] if updated else None


def follow_upstream(
    instance_id: str, expected: str | None, upstream: str, route_mode: str = "proxy"
) -> Instance | None:
    """Re-point a following route's upstream — compare-and-set under the store lock.

    Writes only while the record still follows its container (`follows_container`), is
    still the `route_mode` the upstream was derived for — a link's address is the
    browser's, a route's may be Caddy's — *and* still holds `expected`. The follower reads, asks Docker (slow), then writes; an edit made in
    between — someone setting the address by hand, or unassigning the route — must win
    over a value derived from the state before it. Unassigning leaves `upstream` and
    `follow_container` as they were, so the route itself has to be checked too.
    Returns the updated record, or None when it no longer qualified."""
    return update_fields(
        instance_id,
        lambda i: follows_container(i) and i.route_mode == route_mode and i.upstream == expected,
        upstream=upstream,
    )


def give_icon(instance_id: str, icon: str) -> Instance | None:
    """Set the icon of a record that has none, and nothing else — under the store lock, so a
    change made while the icon was looked up (the follower re-pointing it) is kept."""
    return update_fields(instance_id, lambda i: not i.icon, icon=icon)


def set_projects_folder(instance_id: str, folder: str | None) -> Instance | None:
    """Set a machine's projects folder, and nothing else — under the store lock."""
    return update_fields(instance_id, is_machine, projects_folder=folder)


def delete_instance(instance_id: str) -> bool:
    deleted = False

    def remove(instances: list[Instance]) -> list[Instance]:
        nonlocal deleted
        remaining = [i for i in instances if i.id != instance_id]
        deleted = len(remaining) != len(instances)
        return remaining

    _update(remove)
    return deleted


def list_routed() -> list[Instance]:
    """The route table = exactly the instances that have a subdomain — mode-agnostic (both
    `proxy` and `dns_only` instances are "routed"; callers that only care about Caddy routes
    filter to `route_mode == "proxy"` themselves)."""
    return [i for i in list_instances() if i.subdomain]


router = APIRouter(prefix="/api", tags=["instances"])


def _require_owned(instance_id: str) -> Instance:
    """The record, for a change by the current account — 404 when there is none, 403 when
    it is another tab's (`access.require_instance`)."""
    inst = require(instance_id)
    access.require_instance(auth.current_user(), inst.kind)
    return inst


class InstancePatch(BaseModel):
    private: bool | None = None
    name: str | None = None


@router.get("/instances/{instance_id}/icon")
def get_icon(instance_id: str):
    """The launcher icon. **Public** — the Dashboard is unauthenticated, so a card has to
    render its icon before anyone logs in (see `auth.PUBLIC_PATTERNS`). Serves only what a
    prior upload sniffed as PNG/JPEG/WebP, under that sniffed content type."""
    inst = get_instance(instance_id)
    if inst is None or not inst.icon:
        raise HTTPException(status_code=404, detail="no icon for this instance")
    try:
        path = icons.path_for(inst.icon)
    except icons.IconError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    if not path.is_file():
        raise HTTPException(status_code=404, detail="icon file is missing")
    return FileResponse(path, media_type=icons.content_type(inst.icon))


@router.post("/instances/{instance_id}/icon")
async def put_icon(instance_id: str, request: Request) -> Instance:
    """Replace this instance's launcher icon — the record's own tab's (`require_instance`).

    The image is the raw request body, not a multipart form: the bytes are sniffed either
    way (see `icons.sniff`), so a form part would add a dependency — `python-multipart` —
    to carry a filename and content type that are both ignored.

    Read with a cap rather than `await request.body()`, so an oversized upload is refused
    after one chunk instead of being buffered in full first."""
    _require_owned(instance_id)

    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > icons.MAX_BYTES:
            raise HTTPException(
                status_code=413,
                detail=f"image is larger than {icons.MAX_BYTES // 1024} KB",
            )
    filename = icons.save(instance_id, bytes(data))
    updated = update_fields(instance_id, icon=filename)
    if updated is None:  # deleted while it uploaded
        icons.remove_all(instance_id)
        raise HTTPException(status_code=404, detail=f"instance '{instance_id}' not found")
    return updated


@router.delete("/instances/{instance_id}/icon")
def delete_icon(instance_id: str) -> Instance:
    """Drop the icon; the card falls back to its generic glyph."""
    inst = _require_owned(instance_id)
    icons.remove_all(instance_id)
    return update_fields(instance_id, icon=None) or inst


@router.patch("/instances/{instance_id}")
def patch_instance(instance_id: str, body: InstancePatch) -> Instance:
    """Update mutable display fields (private flag, display name). Subdomain/upstream
    are changed through the assign flow, never here — and so is a machine's name, which is
    its hostname (`assign.name_machine`)."""
    inst = _require_owned(instance_id)
    if body.name is not None and is_machine(inst) and body.name != inst.name:
        raise HTTPException(status_code=409, detail="A machine's name is its hostname — rename it in its dialog")
    fields = body.model_dump(exclude_none=True)
    if body.name is not None:
        fields["name"] = clean_name(body.name)
    return update_fields(instance_id, **fields) or inst
