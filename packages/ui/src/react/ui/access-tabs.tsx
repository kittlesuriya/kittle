"use client"

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  type ComponentType,
  type ReactNode,
} from "react"

import { useUiRuntime } from "../../core/runtime"
import { cn } from "../../core/cn"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip"

export type TabAccessBehavior = "hide" | "disable"
export type TabPanelMountMode = "lazy" | "eager"
export type TabIcon = ComponentType<{ className?: string }> | ReactNode

export interface AccessTab<TValue extends string = string> {
  value: TValue
  label: ReactNode
  content: ReactNode
  icon?: TabIcon
  badge?: ReactNode
  tooltip?: ReactNode
  order?: number
  disabled?: boolean
  disabledReason?: ReactNode
  moduleKey?: string
  anyOf?: string[]
  permission?: { action: string; subject: string }
  triggerClassName?: string
  contentClassName?: string
}

export interface AccessTabsClassNames {
  root?: string
  list?: string
  trigger?: string
  triggerActive?: string
  triggerDisabled?: string
  icon?: string
  label?: string
  badge?: string
  content?: string
  panel?: string
  loading?: string
  empty?: string
  noAccess?: string
}

export interface AccessTabsProps<TValue extends string = string> {
  tabs: ReadonlyArray<AccessTab<TValue>>
  defaultValue?: TValue
  value?: TValue
  onValueChange?: (value: TValue) => void
  parentModuleKey?: string
  granularPermissions?: Record<string, string[]>
  canAccess?: (tab: AccessTab<TValue>) => boolean
  accessLoading?: boolean
  accessBehavior?: TabAccessBehavior
  variant?: "default" | "line"
  orientation?: "horizontal" | "vertical"
  mountMode?: TabPanelMountMode
  keepMounted?: boolean
  className?: string
  classNames?: AccessTabsClassNames
  loadingState?: ReactNode
  emptyState?: ReactNode
  noAccessState?: ReactNode
}

function isIconComponent(icon: TabIcon): icon is ComponentType<{ className?: string }> {
  return typeof icon === "function"
}

function warn(message: string) {
  if (import.meta.env?.DEV) console.warn(`[AccessTabs] ${message}`)
}

function EmptyMessage({
  children,
  className,
  kind,
}: {
  children: ReactNode
  className?: string
  kind: "empty" | "no-access"
}) {
  return (
    <div
      role="status"
      data-slot={`access-tabs-${kind}`}
      className={className}
    >
      {children}
    </div>
  )
}

export function AccessTabs<TValue extends string = string>({
  tabs,
  defaultValue,
  value,
  onValueChange,
  granularPermissions,
  canAccess,
  accessLoading = false,
  accessBehavior = "hide",
  variant = "default",
  orientation = "horizontal",
  mountMode = "lazy",
  keepMounted = false,
  className,
  classNames,
  loadingState,
  emptyState,
  noAccessState,
}: AccessTabsProps<TValue>) {
  const ability = useUiRuntime().ability
  const controlled = value !== undefined
  const [internalValue, setInternalValue] = useState<TValue | undefined>(
    defaultValue
  )
  const [mountedValues, setMountedValues] = useState<Set<TValue>>(
    () => new Set(defaultValue === undefined ? [] : [defaultValue])
  )
  const fallbackNotified = useRef<string | undefined>(undefined)
  const warningKeys = useRef(new Set<string>())

  const warnOnce = useCallback((key: string, message: string) => {
    if (warningKeys.current.has(key)) return
    warningKeys.current.add(key)
    warn(message)
  }, [])

  const evaluated = useMemo(() => {
    const seen = new Set<TValue>()
    const rows = tabs.map((tab, index) => {
      if (seen.has(tab.value)) {
        warnOnce(
          `duplicate:${tab.value}`,
          `Duplicate tab value "${tab.value}". Tab values must be unique.`
        )
      }
      seen.add(tab.value)
      if (tab.label == null || tab.label === false || tab.label === "") {
        warnOnce(`label:${tab.value}`, `Tab "${tab.value}" has no usable label.`)
      }
      if (tab.content === undefined) {
        warnOnce(`content:${tab.value}`, `Tab "${tab.value}" has no content.`)
      }
      if (tab.order !== undefined && !Number.isFinite(tab.order)) {
        warnOnce(
          `order:${tab.value}`,
          `Tab "${tab.value}" has an invalid order; it will be placed last.`
        )
      }
      if (tab.anyOf && !tab.moduleKey) {
        warnOnce(
          `anyof:${tab.value}`,
          `Tab "${tab.value}" defines anyOf without moduleKey; anyOf is ignored.`
        )
      }

      let allowed = true
      if (tab.moduleKey) {
        const grants = granularPermissions?.[tab.moduleKey]
        if (!granularPermissions) {
          allowed = false
          warnOnce(
            `missing-grants:${tab.moduleKey}`,
            `Tab "${tab.value}" requires module "${tab.moduleKey}", but granularPermissions was not provided; access is denied.`
          )
        } else if (!grants) {
          allowed = false
        } else if (tab.anyOf?.length) {
          allowed = tab.anyOf.some((permission) => grants.includes(permission))
        }
      }

      if (
        allowed &&
        tab.permission &&
        (!ability || !ability.can(tab.permission.action, tab.permission.subject))
      ) {
        allowed = false
      }
      if (allowed && canAccess) {
        try {
          allowed = canAccess(tab)
        } catch (error) {
          allowed = false
          warnOnce(
            `can-access:${tab.value}`,
            `canAccess threw for tab "${tab.value}"; access is denied.`
          )
          if (import.meta.env?.DEV) console.warn(error)
        }
      }

      return { tab, index, allowed, disabled: !!tab.disabled }
    })

    return rows.sort((a, b) => {
      const orderA = Number.isFinite(a.tab.order)
        ? a.tab.order!
        : Number.POSITIVE_INFINITY
      const orderB = Number.isFinite(b.tab.order)
        ? b.tab.order!
        : Number.POSITIVE_INFINITY
      return orderA - orderB || a.index - b.index
    })
  }, [tabs, granularPermissions, ability, canAccess, warnOnce])

  const visible = evaluated.filter(
    (row) => row.allowed || accessBehavior === "disable"
  )
  const selectable = visible.filter((row) => row.allowed && !row.disabled)
  const currentRequest = controlled ? value : internalValue
  const resolved =
    selectable.find((row) => row.tab.value === currentRequest)?.tab.value ??
    selectable[0]?.tab.value

  useEffect(() => {
    if (accessLoading) return
    if (!controlled && resolved !== internalValue) setInternalValue(resolved)
    if (controlled && resolved !== undefined && value !== resolved) {
      const shouldNotify = fallbackNotified.current !== resolved
      fallbackNotified.current = resolved
      warnOnce(
        `controlled:${value}`,
        `Controlled value "${value}" is not an accessible enabled tab; using "${resolved}" as fallback.`
      )
      if (shouldNotify) onValueChange?.(resolved)
    }
    if (value === resolved) fallbackNotified.current = undefined
  }, [
    accessLoading,
    controlled,
    internalValue,
    onValueChange,
    resolved,
    value,
  ])

  useEffect(() => {
    if (resolved !== undefined) {
      setMountedValues((previous) => {
        if (previous.has(resolved)) return previous
        const next = new Set(previous)
        next.add(resolved)
        return next
      })
    }
  }, [resolved])

  useEffect(() => {
    if (mountMode === "eager") {
      setMountedValues((previous) => {
        const next = new Set(previous)
        selectable.forEach((row) => next.add(row.tab.value))
        return next
      })
    }
  }, [mountMode, resolved, selectable])

  if (accessLoading) {
    return loadingState ? (
      <div
        className={cn(classNames?.loading, className, classNames?.root)}
        role="status"
        aria-live="polite"
      >
        {loadingState}
      </div>
    ) : null
  }

  if (tabs.length === 0) {
    return emptyState ? (
      <EmptyMessage kind="empty" className={cn(classNames?.empty, className, classNames?.root)}>
        {emptyState}
      </EmptyMessage>
    ) : null
  }

  if (selectable.length === 0) {
    const denied = evaluated.some((row) => !row.allowed)
    const state = denied ? (noAccessState ?? emptyState) : emptyState
    return state ? (
      <EmptyMessage
        kind={denied ? "no-access" : "empty"}
        className={cn(denied ? classNames?.noAccess : classNames?.empty, className, classNames?.root)}
      >
        {state}
      </EmptyMessage>
    ) : null
  }

  if (selectable.length === 1) {
    const tab = selectable[0]!.tab
    return (
      <div
        className={cn(classNames?.root, className, classNames?.content, tab.contentClassName)}
        data-slot="access-tabs-content"
      >
        {tab.content}
      </div>
    )
  }

  const selected = resolved ?? selectable[0]!.tab.value
  const selectTab = (next: string) => {
    const row = selectable.find((item) => item.tab.value === next)
    if (!row) return
    if (!controlled) setInternalValue(row.tab.value)
    if (row.tab.value !== currentRequest) onValueChange?.(row.tab.value)
  }

  return (
    <div className={cn(classNames?.root, className)} data-slot="access-tabs">
      <Tabs
        value={selected}
        onValueChange={selectTab}
        orientation={orientation}
        className={classNames?.content}
      >
        <TabsList variant={variant} className={classNames?.list}>
          {visible.map(({ tab, allowed, disabled }) => {
            const isDisabled = !allowed || disabled
            const description = disabled
              ? (tab.disabledReason ?? tab.tooltip)
              : tab.tooltip
            const Icon = tab.icon && isIconComponent(tab.icon) ? tab.icon : null
            const trigger = (
              <TabsTrigger
                key={tab.value}
                value={tab.value}
                aria-disabled={isDisabled || undefined}
                tabIndex={isDisabled ? -1 : undefined}
                onClick={(event) => {
                  if (isDisabled) event.preventDefault()
                }}
                title={typeof description === "string" ? description : undefined}
                className={cn(
                  classNames?.trigger,
                  selected === tab.value && classNames?.triggerActive,
                  isDisabled && classNames?.triggerDisabled,
                  tab.triggerClassName
                )}
                data-access-denied={!allowed || undefined}
              >
                {tab.icon != null &&
                  (Icon ? (
                    <Icon className={cn("size-4", classNames?.icon)} aria-hidden />
                  ) : (
              <span className={cn("inline-flex", classNames?.icon)} aria-hidden="true">
                {tab.icon as ReactNode}
              </span>
                  ))}
                <span className={classNames?.label}>{tab.label}</span>
                {tab.badge != null && (
                  <span className={classNames?.badge}>{tab.badge}</span>
                )}
              </TabsTrigger>
            )

            return description ? (
              <Tooltip key={tab.value}>
                <TooltipTrigger render={trigger} />
                <TooltipContent>{description}</TooltipContent>
              </Tooltip>
            ) : (
              trigger
            )
          })}
        </TabsList>
        {selectable.map(({ tab }) => {
          const shouldMount =
            mountMode === "eager" ||
            tab.value === selected ||
            mountedValues.has(tab.value)
          if (!shouldMount) return null
          return (
            <TabsContent
              key={tab.value}
              value={tab.value}
              keepMounted={keepMounted}
              className={cn(classNames?.panel, tab.contentClassName)}
            >
              {tab.content}
            </TabsContent>
          )
        })}
      </Tabs>
    </div>
  )
}

