import { useId, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { cn } from "cn";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

// The app's controls, each composed from shadcn components.

export function Tip({ text, keys, children }: { text?: string; keys?: string; children: ReactElement }) {
  if (!text) return children;
  return <Tooltip><TooltipTrigger asChild>{children}</TooltipTrigger><TooltipContent className="max-w-64 text-pretty">{text}{keys && <Kbd>{keys}</Kbd>}</TooltipContent></Tooltip>;
}

type Hint = { tip?: string; keys?: string };
/** A button. With `label` it shows only an icon and is named by the label. */
export function Act({ label, tip = label, keys, variant = "ghost", size, className, ...rest }: ComponentProps<typeof Button> & Hint & { label?: string }) {
  return <Tip text={tip} keys={keys}><Button type="button" aria-label={label} variant={variant} size={size ?? (label ? "icon" : "default")} className={cn(variant === "ghost" && "text-muted-foreground", className)} {...rest} /></Tip>;
}

/** An on or off button. */
export function Flip({ label, tip = label, keys, on, onChange, children }: Hint & { label?: string; on: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return <Tip text={tip} keys={keys}><Toggle aria-label={label} pressed={on} onPressedChange={onChange} className={cn("text-muted-foreground aria-pressed:text-foreground", label && "px-0")}>{children}</Toggle></Tip>;
}

/** One of a few, all visible. */
export function Choice<T extends string>({ label, value, options, onChange, className }: { label: string; value: T; options: (readonly [T, string])[]; onChange: (x: T) => void; className?: string }) {
  return <ToggleGroup type="single" spacing={0} aria-label={label} value={value} onValueChange={(x) => { if (x) onChange(x as T); }} className={cn("max-w-full shrink-0 overflow-x-auto bg-muted p-[3px]", className)}>
    {options.map(([k, n]) => <ToggleGroupItem key={k} value={k} size="sm" className="h-[26px] min-w-0 flex-1 rounded-md! text-muted-foreground data-[state=on]:bg-input/60 data-[state=on]:text-foreground">{n}</ToggleGroupItem>)}</ToggleGroup>;
}

const NONE = "~none"; // the select component reserves the empty value
type Options<T extends string> = (readonly [T, string])[];
export function Menu<T extends string>({ value, options, onChange, disabled, id, label, className }: { value: T; options: Options<T>; onChange: (x: T) => void; disabled?: boolean; id?: string; label?: string; className?: string }) {
  return <Select value={value || NONE} disabled={disabled} onValueChange={(x) => onChange((x === NONE ? "" : x) as T)}>
    <SelectTrigger id={id} aria-label={label} size="sm" className={cn("max-w-44 min-w-0", className)}><SelectValue /></SelectTrigger>
    <SelectContent position="popper" align="end">{options.map(([k, n]) => <SelectItem key={k} value={k || NONE}>{n}</SelectItem>)}</SelectContent></Select>;
}

/** One of many, in a menu beside its name. */
export function Pick<T extends string>({ label, ...rest }: { label: string; value: T; options: Options<T>; onChange: (x: T) => void; disabled?: boolean }) {
  const id = useId();
  return <Field orientation="horizontal" className="my-2 justify-between gap-3"><FieldLabel htmlFor={id} className="flex-none font-normal">{label}</FieldLabel><Menu id={id} {...rest} /></Field>;
}

export function Words({ label, ...rest }: { label: string } & ComponentProps<typeof Input>) {
  const id = useId();
  return <Field className="my-2.5 gap-1.5"><FieldLabel htmlFor={id} className="font-normal">{label}</FieldLabel><Input id={id} autoComplete="off" {...rest} /></Field>;
}

/** A choice explained in a sentence. */
export function Option({ title, text, className, ...rest }: { title: string; text: string } & ComponentProps<typeof Button>) {
  return <Button type="button" variant="ghost" className={cn("h-auto w-full flex-col items-start gap-0 px-2.5 py-2 text-left font-normal whitespace-normal aria-pressed:bg-muted", className)} {...rest}><strong className="font-medium">{title}</strong><span className="text-[13px] text-muted-foreground first-letter:uppercase">{text}</span></Button>;
}

/** Opens Finder's file picker. */
export function Files({ children, disabled, variant = "secondary", className, onFiles, ...rest }: { children: ReactNode; disabled?: boolean; variant?: ComponentProps<typeof Button>["variant"]; className?: string; onFiles: (f: File[]) => void; accept: string; multiple?: boolean }) {
  return <Button asChild variant={variant} className={cn("cursor-pointer aria-disabled:pointer-events-none aria-disabled:opacity-50", className)}><label aria-disabled={disabled}>{children}
    <input type="file" disabled={disabled} {...rest} onChange={(e) => { onFiles([...e.target.files ?? []]); e.target.value = ""; }} /></label></Button>;
}

export function Nothing({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <Empty><EmptyHeader><EmptyMedia variant="icon">{icon}</EmptyMedia><EmptyTitle className="text-lg">{title}</EmptyTitle><EmptyDescription>{children}</EmptyDescription></EmptyHeader></Empty>;
}

/** Asks before something is replaced or thrown away. */
export function Confirm({ open, title, text, yes, onYes, onClose, destructive }: { open: boolean; title: string; text: string; yes: string; onYes: () => void; onClose: () => void; destructive?: boolean }) {
  return <AlertDialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}><AlertDialogContent>
    <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{text}</AlertDialogDescription></AlertDialogHeader>
    <AlertDialogFooter><AlertDialogCancel>Keep</AlertDialogCancel><AlertDialogAction variant={destructive ? "destructive" : "default"} onClick={onYes}>{yes}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>;
}

/** Keys pressed here belong to the control, not to the editor. */
export const inControl = (e: KeyboardEvent) => e.defaultPrevented || !!(e.target as HTMLElement).closest?.("input, textarea, video[controls], [role=combobox], [role=listbox], [role=menu], [role=dialog], [role=alertdialog]");
