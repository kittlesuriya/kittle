# Changelog

All notable changes to the specification and its reference packages are
documented here.

The project follows [Semantic Versioning](https://semver.org/): patch releases
fix behavior without changing the public contract, minor releases add
backwards-compatible functionality, and major releases may contain breaking
changes.

Package versions are currently maintained independently:

- `kittle-core` — `0.7.0`
- `kittle-adapters` — `0.8.0`
- `kittle-ui` — `0.3.2`
- `testing` — private workspace package, `0.2.0`

## Core reference package `0.7.0` — 2026-12-01

### Added

- `defineModuleAccess()` and `buildAccessRegistry()` derive the policy editor
  catalog and runtime ABAC catalogs from the same module definitions. Registry
  construction rejects duplicate module keys and unresolved dependencies.
  Dependency declarations do not grant access.

## Runtime adapters package `0.8.0` — 2026-12-01

### Compatibility

- Updated the `kittle-core` dependency to `^0.7.0`.

## [Unreleased]

## UI package `0.3.2` — 2026-12-18

### Changed

- Typography primitives now use heading-role font tokens, and dense UI sizes
  use the app-configurable Tailwind text scale.
- Documented the supported font-family and text-scale tokens for host apps.
- Updated the TanStack reference app font roles and typography scale mappings.

### Added

- Added typography contract regression coverage for semantic titles and token
  usage.

## UI package `0.3.1` — 2026-12-16

### Fixed

- DataTable columns with `pin: "right"` now pin immediately. Set
  `pinMode: "scroll"` to keep a right-pinned column in its configured order
  until it reaches the edge.
- Pinned columns work with blank headers. When there isn't room for every pin,
  the rightmost pins, including Actions, take priority.
- Pinned stacks show a single soft shadow with no hard divider, only when
  there is more content to scroll on that side.

### Added

- Use `classNames.pinnedCell` to style pinned cells and `classNames.pinnedEdge`
  to customize the edge shadow. Use `pinnedEdge: "after:shadow-none"` to hide it.

## UI package `0.2.13` — 2026-12-12

### Changed

- DataTable data columns with `pin: "left"` or `pin: "right"` now stay in
  their configured order and stick when they reach the selected edge. Use
  `pinMode: "fixed"` to keep the previous immediate pinning behavior.
- The generated Actions column is fixed on the right by default. Set
  `pinActions={false}` to keep it in the scrolling columns.

### Fixed

- Pinned DataTable headers, including an unlabeled Actions header, use an
  opaque surface. Each pinned group shows one shadow where it meets the
  scrolling columns, with matching edges across the header, body, and footer.
- Pinned cells fade in and out on hover at the same speed as the rest of the
  row.

## UI package `0.2.12` — 2026-12-12

### Fixed

- Pinned columns no longer change their width. Sticky cells stop forcing
  `width: column.getSize()` (which resolved to TanStack's 150px default);
  explicit `size`/`minSize`/`meta.width`/`meta.minWidth` are honoured and
  everything else keeps its natural width. The generated actions column carries
  an explicit `size: 50`, so `pinActions` stays compact.
- Sticky offsets are measured from the rendered header cells
  (`ResizeObserver`), so a single pinned column needs no width and multiple
  pinned columns on one side keep gap-free, non-overlapping offsets.
- Pinned cells now match the surface they belong to — header
  (`bg-secondary/10 dark:bg-muted`), body (`bg-card`), footer (`bg-muted/50`)
  — via classes instead of inline `var(--color-*)`, so dark-mode variants apply.
- Row hover still crosses pinned body cells: the row is a `group` and the pinned
  cell reproduces `hover:bg-accent/50` on an internal overlay, keeping the cell
  opaque over scrolled content.

## UI package `0.2.11` — 2026-12-12

### Fixed

- Toned cards no longer let a decorative page backdrop show through. `Card`
  keeps its opaque `bg-card` surface and paints the tint on an internal
  `absolute inset-0 -z-10` overlay (`pointer-events-none`, `aria-hidden`), so
  the wash composites over the card and stays below content. This works
  regardless of the app token's alpha, and light/dark appearance is unchanged.
- `StatCard` hover no longer swaps `bg-card` for a translucent accent
  background; it raises a shadow instead, so hovering cannot re-introduce the
  backdrop bleed.

### Added

- `Card` accepts an optional `tone` prop
  (`default | success | warning | danger | info | accent | muted`) that renders
  the shared overlay.
- `cardVariantTone` gains `overlay` and keeps `card` opaque. Migration:
  `cn("bg-card", cardVariantTone[v].card)` from app code still yields an opaque
  card but no tint — switch `SettingsCard` (tenant and platform
  `settingsComponents.tsx`) to `<Card tone={v}>` after upgrading.
- `SchemaForm` accepts `submitIcon`, `cancelIcon`, and `resetIcon` (defaults:
  check, X, rotate-counter-clockwise). `undefined` keeps the default, `null`
  hides the icon, and a node overrides it. Icons are decorative
  (`aria-hidden`), so button names stay the label text; the ALT+ENTER hint and
  submitting state are preserved.

## UI package `0.2.10` — 2026-12-12

### Fixed

- Built-in DataTable confirmations show an X next to Cancel and an
  operation-specific icon next to Confirm in both sheets and dialogs.
  Existing button labels carry through, and apps can override each footer icon.

## UI package `0.2.9` — 2026-12-12

### Added

- DataTable columns can opt into sticky left or right pinning with
  `ColumnConfig.pin`. Columns remain unpinned by default.
- `DataTable` accepts `pinActions` to optionally pin the generated actions
  column on the right; it remains independent from row selection.
- Custom DataTable operations without a registered icon now show a generic
  default icon, while explicit operation icons continue to override it.

### Improved

- DataTable loading state announces its status to assistive technology.
- DataTable empty-state messaging distinguishes active filters from empty
  filter state, and error retry text is translatable.
- Added coverage for pinned columns and marquee overflow behavior.

## UI package `0.2.8` — 2026-12-05

### Fixed

- DataTable toolbar keeps Columns/Export/Refresh grouped separately from the
  Add/Create action. The outer row wraps with vertical gap and the utility group
  is `shrink-0`, preventing the Add button from overlapping Refresh on narrow
  layouts.

## UI package `0.2.7` — 2026-12-05

### Added

- `DataTable` now exposes `toolbarLabelBreakpoint` to control when Columns,
  Export, Refresh, and Add switch from icon-only to labeled buttons.
- The default remains `sm`, preserving the previous toolbar behavior.

## UI package `0.2.6` — 2026-12-04

### Added

- `DataTable` now accepts `columnReorder` as a boolean or an options object:
  `{ enabled?: boolean; handleBreakpoint?: "always" | "sm" | "md" | "lg" | "xl" | "never" }`.
  The default remains the previous `sm` behavior.
- `classNames.headerReorderHandle` styles the reorder grip.

## UI package `0.2.4` — 2026-11-13

### Added

- Optional custom DataTable filter components via `filterConfig.component`.
  Custom filters receive persisted filter state plus update and clear callbacks,
  while QueryBuilder remains the default when no custom component is provided.

## UI package `0.2.5` — 2026-12-04

### Fixed

- DataTable layout at narrow widths: the primary action collapses to an
  icon-only button below `sm`, first/last pagination controls are hidden on
  mobile, header labels stay on one line (the table scrolls horizontally),
  and drag handles are hidden below `sm`.
- DataTable loading, empty, and error states, the operation sheet/dialog, and
  the pagination container now scale their padding and skeleton widths on
  mobile.
- SchemaForm action buttons stack full-width below `sm`; switch rows and
  `FieldArray` compact rows no longer overflow with long labels.
- Date and DateTime picker popovers, the shared `Popover`, and the user-menu
  dropdown are clamped to the viewport width.
- Sidebar drawer controls now follow `drawerBreakpoint` consistently: the
  hamburger is shown below the breakpoint and the collapse button at/above it,
  the drawer closes when the viewport crosses the breakpoint or the route
  changes, and `showCollapse={false}` can no longer leave the sidebar in an
  unreachable collapsed state.
- Sidebar and secondary-navigation labels truncate within the drawer, the
  mobile drawer has a close button, and Escape closes it.
- `StatCard` values wrap instead of colliding with badges and sparklines.

### Added

- Sidebar toggles expose `aria-expanded`/`aria-controls`, and the page content
  is marked `inert` while the mobile drawer is open.

## UI package `0.2.3` — 2026-11-05

### Added

- `singleselect` SchemaForm field type: renders the searchable `MultiSelect`
  control in single-select mode while storing a scalar value. Opt in with
  `withMeta(schema, { inputType: "singleselect", options })`; the picker clamps
  to one option, closes on select, and reports the value (not an array) to the
  form.
- `singleSelect` part-class slot in `SchemaFormPartClassNames` for styling the
  single-select picker's `MultiSelectClassNames` parts independently of
  `multiSelect`.

### Fixed

- `MultiSelect` now forwards its `id` to the trigger, so `SchemaForm` labels
  associate with multiselect and singleselect controls.

## UI package `0.2.2` — 2026-10-27

### Added

- `kittle-ui/styles.css` entrypoint exporting the marquee animation used by
  sidebar and row-action labels. Import it once alongside the Tailwind sources.
- `MarqueeText` now rests between scroll passes via a shared CSS timing
  function instead of cycling continuously.

## UI package `0.2.1` — 2026-10-23

### Added

- Exported `WidthSize` type and `WIDTH_CLASSES` token map from
  `kittle-ui/core/table` so external drawers and steppers can share the same
  responsive sizing tokens instead of hardcoding Tailwind width classes.
- Exported `getTableDrawerWidthClass(width?)` utility that resolves a
  `WidthSize` key to its Tailwind class string, falling back to `"md"`.
- Added `OperationContext<TData>` interface, passed as the optional second
  argument to `BaseOperationConfig.handler`. Provides `operationType`,
  `width`, `widthClass`, `displayMode`, and `rowData` at the call site so
  handlers can forward design-system width tokens to any external UI (custom
  drawers, steppers, deep-linked routes) without reading private internals.
- `useOperationHandler` now builds and forwards an `OperationContext` on every
  handler invocation — existing `handler(data?)` signatures continue to work
  unchanged (additive second parameter).

### Fixed

- `width` configured on a `handler`-based operation was previously a silent
  no-op. The resolved `widthClass` is now available via `context.widthClass`.

### Internal

- `WIDTH_CLASSES` and `WidthSize` moved from a private constant inside
  `OperationModal.tsx` to the canonical `core/table/types.ts` module.
  `OperationModal` now imports them from that single source of truth.

### Compatibility

- No breaking changes. All existing `handler`, `component`, and `api`
  operation configurations continue to work without modification.

### Added

- Typed `classNames` styling slots across QueryBuilder, SchemaForm, DataTable,
  Sidebar, feedback states, and composite primitives, including generated
  menus, dialogs, calendar controls, and portaled popups.
- `partClassNames` forwarding for nested controls and feedback components,
  without requiring a styling provider or application wrapper.
- Per-field `fieldStyles` in QueryBuilder and SchemaForm, with wildcard array
  paths, exact-path precedence, and isolated recursive form styling.
- Styling examples, exported customization types, and regression coverage for
  slot targeting, class precedence, nested forwarding, and interactions.

### Compatibility

- Existing styles remain the default. Existing `className`, array
  `listClassName`, and primitive popup/backdrop overrides retain their behavior.
- Caller-rendered fields, actions, and operation content remain caller-owned.

## UI package `0.1.0` — 2026-10-17

### Added

- Published the initial `kittle-ui` package: reusable DataTable, SchemaForm,
  QueryBuilder, and Sidebar components plus UI primitives, with typed runtime
  ports so the UI stays router-, permission-, and transport-agnostic.
- Added directory entrypoints for every area (`kittle-ui/core/*` and
  `kittle-ui/react/*`) plus wildcard deep paths, with ESM builds and TypeScript
  declarations for every module.
- Added DataTable client/server pagination, search, filters, grouped columns,
  visibility persistence, selection callbacks, retry/refresh actions, and
  export hooks.
- Added SchemaForm Zod adaptation, metadata/layout helpers, nested arrays,
  conditional visibility, validation modes, server errors, guards, field slots,
  custom renderers, and specialized application field registration.
- Added QueryBuilder simple/advanced modes, nested groups, operator metadata,
  persisted state, custom value renderers, and clear/apply behavior.
- Added Sidebar recursive permission filtering, search, active descendant
  state, collapsible navigation, persistence, keyboard activation, and custom
  item rendering.
- Added brand-neutral UI contracts and the `withUi` HOC for reusable
  application-specific component bundles, including autocomplete, multiselect,
  switch, checkbox, and custom field renderers.

## Runtime adapters package `0.7.0` — 2026-10-03

### Added

- Added a `cacheMode` runtime option to `createSimpleRuntime` and
  `createCrudRuntime` that selects `inMemory` (one JS process owns every read
  and write, and a cache hit performs no database reads) or `shared` (the
  default: shared, linearizable generation fencing across processes and
  instances).
- Threaded the selected mode through list, detail, and every mutation so cache
  reads and write invalidation always agree on one coherence boundary.
- Resolved the process-local adapter once per runtime instead of per request,
  so an `inMemory` runtime reuses a single `InMemoryCacheAdapter` for the
  lifetime of the process, and removed a duplicate no-op cache.

### Documentation

- Documented the `inMemory` / `shared` selection table, the capability each
  mode requires, and when each mode becomes unsafe.

## Core reference package `0.6.0` — 2026-10-03

### Added

- Added the `CacheMode` type and `CacheConfig.mode` so a deployment declares
  `inMemory` (all readers and writers in one process) or `shared` (the default,
  with generation state visible to every process and instance).
- Made the correctness-critical capability gate mode-aware: `inMemory` requires
  linearizable process-local tag generations, while `shared` keeps requiring a
  shared coherence scope, so a process-local adapter cannot satisfy `shared`
  and a shared adapter cannot satisfy `inMemory`.
- Added a mode-named missing-generation error so a misconfigured deployment
  reports `inMemory tag generation unavailable` or `shared tag generation
unavailable` instead of always blaming shared generation.

## Runtime adapters package `0.6.0` — 2026-10-02

### Added

- Preserved adapter-owned session context through tenant-scoped persistence
  decorators for PostgreSQL, MySQL, and D1 providers.
- Added configurable driver-error mapping and error reporting to the framework
  HTTP error handler and CRUD runtime.
- Documented repository-level constraint translation and application error
  reporting integration.

## Core reference package `0.5.0` — 2026-10-02

### Added

- Added an optional persistence-provider decoration hook so adapters can
  preserve opaque transaction/session context across core decorators without
  exposing the underlying provider.

## Runtime adapters package `0.4.1` — 2026-09-24

### Added

- Added stable numeric error identifiers alongside string error codes.
- Added opt-in CRUD exposure for business-rule messages and separately
  controlled business-rule details.
- Added specification-first documentation, implementation guidance, and
  conformance documentation.

### Package quality

- Added package metadata, release guidance, security policy, contribution
  guidance, support documentation, and GitHub issue/PR templates.

## Core reference package `0.3.1` — 2026-09-24

### HTTP and errors

- Added stable numeric identifiers alongside existing framework error codes.
- Added a complete portable specification and conformance model for core
  domain, policy, operations, persistence, idempotency, and execution behavior.

### Documentation

- Reworked core, ports, domain, repository, and package documentation around
  the language-neutral specification.

## Runtime adapters package `0.4.0`

### Added

- Fetch-compatible HTTP CRUD and custom write handlers.
- PostgreSQL, Cloudflare D1, and MySQL Drizzle adapters.
- Cache, shared-generation invalidation, and rate-limit adapters.
- Transactional and atomic-batch idempotency stores.
- Audit, outbox, job, and schedule stores.
- Fastify route integration and trusted client metadata helpers.

### Security and correctness

- Structural tenant scoping and verified ABAC enforcement at adapter boundaries.
- Optimistic concurrency protection for update and delete operations.
- Bounded request bodies, query input, pagination, filtering, sorting, and
  durable payloads.
- Fenced leases, claim tokens, replay protection, and crash-recovery paths.

## Runtime adapters package `0.4.2` — 2026-09-24

### Added

- Added the optional `kittle-adapters/nestjs` controller and dynamic-module
  integration for Nest Express and Fastify applications.
- Reused the Fetch HTTP boundary so security, validation, tenancy, idempotency,
  and error serialization remain centralized.

## Core reference package `0.3.0`

### Added

- Framework-independent entity, operation, domain, and execution primitives.
- Deny-by-default ABAC catalogs, normalized policy bundles, field access plans,
  and security digests.
- Persistence, repository, audit, outbox, cache, idempotency, job, and schedule
  ports.
- Predicate construction and in-memory evaluation.
- Transactional and atomic-batch operation pipelines.
- Durable jobs, schedules, retry policies, lease fencing, and partition
  serialization.
- Structured framework errors with string and numeric identifiers.

## Release checklist

Before publishing a package:

1. Update the relevant package version.
2. Move user-visible entries from `Unreleased` into a versioned section.
3. Run `npm run verify:release` and the package build.
4. Verify packed contents with `npm pack --dry-run`.
5. Publish packages in dependency order: core before adapters;
   `kittle-ui` is independent.

[Unreleased]: https://github.com/kittlesuriya/kittle/compare/main...HEAD
