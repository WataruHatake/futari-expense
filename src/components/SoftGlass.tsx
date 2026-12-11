import { Button } from '@ui-sdk/react/button'
import { Toolbar, ToolbarButton } from '@ui-sdk/react/toolbar'
import type { ButtonHTMLAttributes, ComponentProps, HTMLAttributes, ReactNode } from 'react'

import { GlassLayer, GlassSwap, type GlassMaterial, type GlassOptics } from '@/components/liquid-glass/glass-layer'

const SUBTLE_CLEAR_OPTICS: GlassOptics = {
  bevel: 0.35,
  light: 0.25,
  rim: 0.3,
  fresnel: 0.2,
  inner: 0.15,
  reflection: 0.15,
  caustic: 0.08,
  mirror: 0.2,
  refraction: 0.45,
  shadow: 0.3,
  shadowSoftness: 0.7,
  shadowOffset: 0.4,
  borderColor: '#000000',
  borderAlpha: 0.08,
  borderWidth: 0.8,
  dark: {
    tint: 0.64,
    tintColor: '#26282a',
    borderColor: '#ffffff',
    borderAlpha: 0.14,
  },
}

const SUBTLE_TINTED_OPTICS: GlassOptics = {
  bevel: 0.35,
  light: 0.28,
  rim: 0.32,
  fresnel: 0.22,
  inner: 0.18,
  reflection: 0.18,
  caustic: 0.1,
  shadow: 0.4,
  shadowSoftness: 0.75,
  shadowOffset: 0.45,
}

const buttonSizes = {
  sm: 'h-8 gap-1.5 px-3.5 text-[13px] [&_svg]:size-3.5',
  md: 'h-10 gap-2 px-4 text-sm [&_svg]:size-4',
  lg: 'h-12 gap-2 px-5 text-[15px] [&_svg]:size-[18px]',
}

const clearFallback =
  'border border-black/8 bg-white/75 text-neutral-900 backdrop-blur-md dark:border-white/12 dark:bg-white/10 dark:text-white data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900'

export type SoftGlassButtonProps = {
  children?: ReactNode
  material?: GlassMaterial
  size?: keyof typeof buttonSizes
  icon?: ReactNode
  iconPosition?: 'start' | 'end'
  pull?: boolean
  className?: string
} & Omit<ComponentProps<typeof Button>, 'children' | 'className' | 'render'>

export function SoftGlassButton({
  children,
  material = 'clear',
  size = 'md',
  icon,
  iconPosition = 'end',
  pull = true,
  className = '',
  type = 'button',
  ...rest
}: SoftGlassButtonProps) {
  const isClear = material === 'clear'
  const corners = /(^|\s)!?rounded-/.test(className) ? '' : 'rounded-full'
  return (
    <Button
      data-glass-host=""
      type={type}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center ${corners} font-semibold whitespace-nowrap select-none outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:shrink-0 ${buttonSizes[size]} ${isClear ? clearFallback : ''} ${className}`}
      {...rest}
    >
      <GlassLayer
        material={material}
        tint={isClear ? 0.78 : undefined}
        blur={isClear ? 6 : 0}
        pull={pull}
        optics={isClear ? SUBTLE_CLEAR_OPTICS : SUBTLE_TINTED_OPTICS}
      />
      {icon && iconPosition === 'start' && <GlassSwap>{icon}</GlassSwap>}
      {children != null && children !== '' && <GlassSwap>{children}</GlassSwap>}
      {icon && iconPosition === 'end' && <GlassSwap>{icon}</GlassSwap>}
    </Button>
  )
}

export function SoftGlassPillGroup({
  children,
  className = '',
  ...rest
}: { children?: ReactNode; className?: string } & Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'className'>) {
  return (
    <Toolbar
      data-glass-host=""
      className={`inline-flex shrink-0 items-center rounded-full p-1 font-semibold whitespace-nowrap select-none ${clearFallback} ${className}`}
      {...rest}
    >
      <GlassLayer material="clear" tint={0.78} blur={6} optics={SUBTLE_CLEAR_OPTICS} />
      {children}
    </Toolbar>
  )
}

export function SoftGlassPillItem({
  children,
  className = '',
  type = 'button',
  ...rest
}: { children?: ReactNode; className?: string } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'className'>) {
  return (
    <ToolbarButton
      type={type}
      className={`inline-flex h-8 min-w-8 shrink-0 cursor-pointer items-center justify-center rounded-full px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0 ${className}`}
      {...rest}
    >
      <GlassSwap>{children}</GlassSwap>
    </ToolbarButton>
  )
}
