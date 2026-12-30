"use client"

import * as React from "react"
import { Dialog as SheetPrimitive } from "@base-ui/react/dialog"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { ArrowLeftIcon, XIcon } from "lucide-react"

/**
 * Hook to manage focus restoration
 * Stores the trigger element and restores focus when sheet closes
 */
function useFocusRestoration(open: boolean) {
  const triggerRef = React.useRef<HTMLElement | null>(null)

  React.useEffect(() => {
    if (open) {
      // Store the currently focused element (the trigger)
      triggerRef.current = document.activeElement as HTMLElement
    } else {
      // Restore focus to trigger when closing
      const timer = setTimeout(() => {
        if (triggerRef.current && typeof triggerRef.current.focus === 'function') {
          triggerRef.current.focus()
        }
      }, 50)

      return () => clearTimeout(timer)
    }
  }, [open])

  return triggerRef
}

function Sheet({ ...props }: SheetPrimitive.Root.Props) {
  // Enable focus restoration
  useFocusRestoration(props.open ?? false)

  // Panels are part of the page, so the menu stays usable and outside clicks
  // don't close them. The phone menu overrides this.
  return <SheetPrimitive.Root data-slot="sheet" modal={false} disablePointerDismissal {...props} />
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({ ...props }: SheetPrimitive.Portal.Props) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

function SheetOverlay({ className, ...props }: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/10 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs",
        className
      )}
      {...props}
    />
  )
}

/**
 * While an in-page panel is showing: keep the covered page out of reach, and
 * don't let a menu click silently throw away what was typed.
 */
function attachPagePanel(panel: HTMLElement) {
  const page = document.getElementById("main-content")
  const wasInert = page?.hasAttribute("inert")
  page?.setAttribute("inert", "")

  let typed = false
  const markTyped = () => { typed = true }
  const onClick = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return
    const link = (event.target as Element).closest?.("a[href]") as HTMLAnchorElement | null
    if (!link || panel.contains(link) || link.target === "_blank" || link.getAttribute("href")?.startsWith("#")) return

    const samePage = new URL(link.href).pathname === window.location.pathname
    if (!samePage && (!typed || window.confirm("Leave this screen? Anything not saved will be lost."))) return
    event.preventDefault()
    event.stopPropagation()
    // The menu link for the page underneath means "go back to it".
    if (samePage) panel.querySelector<HTMLElement>('[data-slot="sheet-back"]')?.click()
  }

  panel.addEventListener("input", markTyped)
  panel.addEventListener("change", markTyped)
  document.addEventListener("click", onClick, true)
  return () => {
    document.removeEventListener("click", onClick, true)
    panel.removeEventListener("input", markTyped)
    panel.removeEventListener("change", markTyped)
    if (!wasInert) page?.removeAttribute("inert")
  }
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  wide = false,
  ...props
}: SheetPrimitive.Popup.Props & {
  /** For side-by-side layouts such as writing an email beside its preview. */
  wide?: boolean
  side?: "top" | "right" | "bottom" | "left"
  showCloseButton?: boolean
}) {
  const contentRef = React.useRef<HTMLDivElement>(null)

  // Set up focus management when sheet opens
  React.useEffect(() => {
    const content = contentRef.current
    if (!content) return

    // Find the first focusable element (input, button, etc.)
    const focusableElements = content.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]):not([disabled])'
    )

    if (focusableElements.length > 0) {
      // Focus first input/select/textarea, or fallback to any focusable element
      const firstInput = Array.from(focusableElements).find(
        el => ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)
      )
      const elementToFocus = firstInput || focusableElements[0]

      const timer = setTimeout(() => {
        elementToFocus.focus()
      }, 100)

      return () => clearTimeout(timer)
    }
  }, [])

  const inPage = side === "right"
  const setContent = React.useCallback((node: HTMLDivElement | null) => {
    contentRef.current = node
    if (node && inPage) return attachPagePanel(node)
  }, [inPage])
  const host = inPage && typeof document !== "undefined" ? document.getElementById("page-panel") : null

  return (
    <SheetPortal container={host ?? undefined}>
      {!inPage && <SheetOverlay />}
      <SheetPrimitive.Popup
        ref={setContent}
        // Start on the panel itself, so Back is not highlighted
        initialFocus={inPage ? contentRef : undefined}
        data-slot="sheet-content"
        data-side={side}
        className={cn(
          inPage
            ? "absolute inset-0 z-20 flex flex-col gap-4 overflow-y-auto bg-background pb-20 text-sm text-foreground lg:pb-6"
            : cn("fixed z-50 flex flex-col gap-4 bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg transition duration-200 ease-in-out data-ending-style:opacity-0 data-starting-style:opacity-0 data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=bottom]:data-ending-style:translate-y-[2.5rem] data-[side=bottom]:data-starting-style:translate-y-[2.5rem] data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:border-r data-[side=left]:data-ending-style:translate-x-[-2.5rem] data-[side=left]:data-starting-style:translate-x-[-2.5rem] data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=top]:data-ending-style:translate-y-[-2.5rem] data-[side=top]:data-starting-style:translate-y-[-2.5rem]", side === "left" && "w-full"),
          className
        )}
        {...props}
      >
        {inPage ? (
          <>
            {showCloseButton && (
              <div className="sticky top-0 z-10 shrink-0 border-b bg-background px-2 py-1">
                <SheetPrimitive.Close data-slot="sheet-back" render={<Button variant="ghost" className="min-h-[44px]" />}>
                  <ArrowLeftIcon />
                  Back
                </SheetPrimitive.Close>
              </div>
            )}
            {/* A readable column in the middle of the page */}
            <div className={cn("mx-auto flex w-full flex-1 flex-col gap-4", wide ? "max-w-7xl" : "max-w-3xl")}>
              {children}
            </div>
          </>
        ) : (
          <>
            {children}
            {showCloseButton && (
              <SheetPrimitive.Close
                data-slot="sheet-close"
                render={<Button variant="ghost" className="absolute top-3 right-3" size="icon-sm" />}
              >
                <XIcon />
                <span className="sr-only">Close</span>
              </SheetPrimitive.Close>
            )}
          </>
        )}
      </SheetPrimitive.Popup>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-0.5 p-4", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn(
        "font-heading text-base font-medium text-foreground",
        className
      )}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
