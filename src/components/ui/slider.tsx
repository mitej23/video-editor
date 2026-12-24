import * as React from "react"
import { cn } from "cn"
import { Slider as SliderPrimitive } from "radix-ui"

/** shadcn's slider for one value, with two additions: the filled part can start at `origin`, and `track` can paint the rail. */
function Slider({
  className,
  value,
  min = 0,
  max = 100,
  origin = min,
  track,
  onValueChange,
  "aria-label": label,
  "aria-valuetext": valueText,
  "aria-description": description,
  ...props
}: Omit<React.ComponentProps<typeof SliderPrimitive.Root>, "value" | "defaultValue" | "onValueChange"> & {
  value: number
  origin?: number
  track?: string
  onValueChange: (value: number) => void
}) {
  const at = (v: number) => ((Math.min(max, Math.max(min, v)) - min) / (max - min || 1)) * 100
  const [from, to] = [at(origin), at(value)].sort((a, b) => a - b)
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      value={[Math.min(max, Math.max(min, value))]}
      min={min}
      max={max}
      onValueChange={([v]) => onValueChange(v)}
      className={cn(
        "relative flex h-6 w-full cursor-pointer touch-none items-center select-none data-disabled:opacity-50",
        className
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className="relative h-1 w-full grow overflow-hidden rounded-full bg-accent"
        style={track ? { background: track } : undefined}
      >
        {!track && (
          <span
            data-slot="slider-range"
            className="absolute h-full bg-primary/80"
            style={{ left: `${from}%`, width: `${to - from}%` }}
          />
        )}
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        data-slot="slider-thumb"
        aria-label={label}
        aria-valuetext={valueText}
        aria-description={description}
        className="relative block size-3.5 shrink-0 rounded-full border border-ring bg-primary ring-ring/50 transition-shadow select-none after:absolute after:-inset-2 hover:ring-3 focus-visible:ring-3 focus-visible:outline-hidden active:ring-3 disabled:pointer-events-none disabled:opacity-50"
      />
    </SliderPrimitive.Root>
  )
}

export { Slider }
