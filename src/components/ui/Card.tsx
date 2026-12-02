import * as React from "react"

import { cn } from "@/lib/utils"

// v2 흰 패널: 1px Line, 둥글기 16, 그림자 없음. 안 여백 24(모바일 16).
// (Profile '기본 정보'·MobileMenu '내 정보' 패널)
const PADDING = {
  default: "p-4 md:p-6",
  compact: "p-4",
  none: "p-0",
} as const

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** default 16→24(md) · compact 16 · none 0 (행 목록을 패널 끝까지 붙일 때) */
  padding?: keyof typeof PADDING
  as?: "div" | "section" | "article"
}

const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className, padding = "default", as = "div", ...props }, ref) => {
    const Comp = as as React.ElementType
    return (
      <Comp
        ref={ref}
        className={cn(
          "rounded-2xl border border-line bg-surface text-ink",
          PADDING[padding],
          className
        )}
        {...props}
      />
    )
  }
)
Card.displayName = "Card"

const CardHeader = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("flex flex-col gap-1 pb-4", className)}
    {...props}
  />
))
CardHeader.displayName = "CardHeader"

/** 패널 제목 17/24 700 −2% (Profile 섹션 h2) */
const CardTitle = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h3
    ref={ref}
    className={cn(
      "m-0 text-[17px] leading-6 font-bold tracking-[-0.02em] text-ink",
      className
    )}
    {...props}
  />
))
CardTitle.displayName = "CardTitle"

/** 패널 설명 14/20 Ink2 */
const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn("m-0 text-[14px] leading-5 text-ink-2", className)}
    {...props}
  />
))
CardDescription.displayName = "CardDescription"

const CardContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("p-0", className)} {...props} />
))
CardContent.displayName = "CardContent"

const CardFooter = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("flex flex-wrap items-center gap-3.5 pt-6", className)}
    {...props}
  />
))
CardFooter.displayName = "CardFooter"

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent }
