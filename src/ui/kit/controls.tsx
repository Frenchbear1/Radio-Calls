import { useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

type Btn = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: IconName
  /** primary = ink fill, one per view. plain = outlined. */
  look?: 'primary' | 'plain'
  size?: 'normal' | 'large'
  /** Renders a link that looks the same. */
  href?: string
  wide?: boolean
}
export function Button({ icon, look = 'plain', size = 'normal', href, wide, className = '', children, type = 'button', ...rest }: Btn) {
  const cls = `k-btn k-btn-${look} ${size === 'large' ? 'k-btn-large' : ''} ${wide ? 'k-btn-wide' : ''} ${className}`
  const inner = <>{icon && <Icon name={icon} size={20} />}<span>{children}</span></>
  if (href) return <a className={cls} href={href} aria-label={rest['aria-label']}>{inner}</a>
  return <button type={type} className={cls} {...rest}>{inner}</button>
}

/** Text only, still a 44px target. For the quieter of two choices. */
export function TextButton({ icon, className = '', children, href, type = 'button', ...rest }: Omit<Btn, 'look' | 'size' | 'wide'>) {
  const inner = <>{icon && <Icon name={icon} size={20} />}<span>{children}</span></>
  if (href) return <a className={`k-textbtn ${className}`} href={href}>{inner}</a>
  return <button type={type} className={`k-textbtn ${className}`} {...rest}>{inner}</button>
}

/** Icon alone; label is required and is also the tooltip. */
export function IconButton({ icon, label, look = 'bare', className = '', type = 'button', ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { icon: IconName; label: string; look?: 'bare' | 'solid' }) {
  return (
    <button type={type} className={`k-iconbtn k-iconbtn-${look} ${className}`} aria-label={label} title={label} {...rest}>
      <Icon name={icon} />
    </button>
  )
}

export function SegmentedControl<T extends string>({ label, value, options, onChange, hideLabel }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; hideLabel?: boolean
}) {
  const name = useId()
  return (
    <fieldset className="k-seg">
      <legend className={hideLabel ? 'sr-only' : 'k-label'}>{label}</legend>
      <div className="k-seg-track">
        {options.map((o) => (
          <label key={o.value} className="k-seg-opt" data-on={o.value === value || undefined}>
            <input className="sr-only" type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Field({ label, help, error, className = '', ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string; help?: ReactNode; error?: string }) {
  const id = useId()
  return (
    <div className={`k-field ${className}`}>
      <label className="k-label" htmlFor={id}>{label}</label>
      <input id={id} className="k-input" aria-invalid={error ? true : undefined} aria-describedby={help || error ? `${id}-h` : undefined} {...rest} />
      {(error || help) && <p id={`${id}-h`} className={error ? 'k-error' : 'k-help'}>{error && <Icon name="caution" size={16} />}{error ?? help}</p>}
    </div>
  )
}

export function SearchField({ label, value, onChange, placeholder, autoFocus }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div className="k-search">
      <Icon name="search" />
      <input ref={ref} type="search" enterKeyHint="search" aria-label={label} placeholder={placeholder ?? label} value={value} autoFocus={autoFocus}
        autoComplete="off" autoCorrect="off" spellCheck={false} onChange={(e) => onChange(e.target.value)} />
      {value && <IconButton icon="close" label="Clear search" onClick={() => { onChange(''); ref.current?.focus() }} />}
    </div>
  )
}

/** A whole-row switch: the label is part of the target. */
export function Toggle({ label, help, checked, onChange, disabled }: { label: string; help?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId()
  return (
    <button type="button" role="switch" aria-checked={checked} aria-labelledby={id} aria-describedby={help ? `${id}-h` : undefined} disabled={disabled} className="k-toggle" onClick={() => onChange(!checked)}>
      <span className="k-toggle-text"><span id={id}>{label}</span>{help && <small id={`${id}-h`}>{help}</small>}</span>
      <span className="k-toggle-track" aria-hidden="true"><i /></span>
    </button>
  )
}

/** List row. href → link, onClick → button, neither → static. Wrap in <ul className="k-rows"><li>. */
export function Row({ href, onClick, leading, title, detail, trailing, current }: {
  href?: string; onClick?: () => void; leading?: ReactNode; title: ReactNode; detail?: ReactNode; trailing?: ReactNode; current?: boolean
}) {
  const inner = <>
    {leading && <span className="k-row-lead">{leading}</span>}
    <span className="k-row-text"><span className="k-row-title">{title}</span>{detail && <span className="k-row-detail">{detail}</span>}</span>
    {trailing && <span className="k-row-trail">{trailing}</span>}
  </>
  if (href) return <a className="k-row" href={href} aria-current={current ? 'true' : undefined}>{inner}</a>
  if (onClick) return <button type="button" className="k-row" onClick={onClick} aria-current={current ? 'true' : undefined}>{inner}</button>
  return <div className="k-row">{inner}</div>
}

/** hit / wrong / missing: always icon + word. */
export function Mark({ status, children }: { status: 'hit' | 'wrong' | 'missing'; children?: ReactNode }) {
  const word = { hit: 'Said', wrong: 'Wrong', missing: 'Missing' }[status]
  return <span className={`k-mark k-mark-${status}`}><Icon name={status === 'hit' ? 'check' : status === 'wrong' ? 'cross' : 'gap'} size={16} /><span>{children ?? word}</span></span>
}

/** Link to the FAA paragraph. */
export function RefLink({ source }: { source: { src: string; para: string; title?: string; url: string } }) {
  const name = source.src === '14CFR' ? '14 CFR' : source.src === 'PCG' ? 'Pilot/Controller Glossary' : source.src
  return (
    <a className="k-ref" href={source.url} target="_blank" rel="noreferrer">
      <span>{name} {source.para}</span><Icon name="link" size={16} /><span className="sr-only">, opens the FAA page in a new tab</span>
    </a>
  )
}
