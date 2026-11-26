'use client'

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { DayPicker } from '@daypicker/react'
import { es, enUS } from '@daypicker/react/locale'
import '@daypicker/react/style.css'
import { WhatsAppIcon } from '@/components/WhatsAppIcon'
import { whatsappHref } from '@/lib/contact'
import { useDict, useLang } from '@/components/LangProvider'
import type { Dict } from '@/lib/dictionaries'

interface PackageQuoteProps {
  /** Precio general del paquete (sin tabla por grupo). */
  price: string
  priceInternational?: string
  /** Tabla de Strapi: ocupación ("2 Personas", "4-8 Personas") → precio por persona. */
  pricePerPerson?: Array<{ occupation: string; price: string }>
  /** Nombre del paquete, para el mensaje de WhatsApp. */
  title: string
  /**
   * Tipo de paquete: aventura, clásico (emblemático) o temporada. Cambia el texto de arriba del modal y el emoji del mensaje.
   * Sin tabla por grupo, el contador del modal va de 1 persona en adelante.
   */
  kind?: PackageKind
  /**
   * Fecha fija del paquete (temporada): el modal no pide fecha y manda esta en el mensaje.
   * text es departureDate de Strapi; start/end (YYYY-MM-DD) se usan si no hay text.
   */
  fixedDate?: FixedDate
}

type FixedDate = { text?: string; start?: string; end?: string }

export type PackageKind = 'adventure' | 'classic' | 'season'

/** Emoji del mensaje de WhatsApp según el tipo de paquete (el texto de arriba del modal viene del diccionario). */
const MODAL_EMOJI: Record<PackageKind, string> = { adventure: '🧗‍♂️', classic: '🧳', season: '🗓️' }

const MODAL_EYEBROW: Record<PackageKind, (t: QuoteText) => string> = {
  adventure: (t) => t.eyebrowAdventure,
  classic: (t) => t.eyebrowClassic,
  season: (t) => t.eyebrowClassic,
}

type QuoteText = Dict['quote']

type Tier = { min: number; max: number; price: string }

/** "2 Personas" → 2–2 · "4-8 Personas" / "4 a 8" → 4–8 · "8+" / "8 o más" → 8–∞. Null si no se entiende. */
function parseOccupation(text: string): { min: number; max: number } | null {
  const nums = (text.match(/\d+/g) ?? []).map(Number)
  if (nums.length === 0) return null
  if (nums.length >= 2) return { min: Math.min(nums[0], nums[1]), max: Math.max(nums[0], nums[1]) }
  const openEnded = /\+|m[aá]s/i.test(text)
  return { min: nums[0], max: openEnded ? Infinity : nums[0] }
}

function buildTiers(rows: PackageQuoteProps['pricePerPerson']): Tier[] | null {
  if (!rows?.length) return null
  const tiers: Tier[] = []
  for (const row of rows) {
    const range = parseOccupation(row.occupation)
    if (!range) return null
    tiers.push({ ...range, price: row.price })
  }
  return tiers.sort((a, b) => a.min - b.min)
}

/** Tope del contador cuando la tabla termina en un rango abierto ("8+", "8 o más personas"). */
const OPEN_ENDED_MAX_PEOPLE = 30

/** Rango del contador: de la tabla (un rango abierto como "8+" permite hasta 30) o 1–fallbackMax sin tabla. */
function peopleRange(tiers: Tier[] | null, fallbackMax: number): { min: number; max: number } {
  if (!tiers) return { min: 1, max: fallbackMax }
  return { min: tiers[0].min, max: Math.max(...tiers.map((t) => (Number.isFinite(t.max) ? t.max : Math.max(t.min, OPEN_ENDED_MAX_PEOPLE)))) }
}

/**
 * Precio y botón en la caja "Detalles del paquete". Los tres tipos cotizan con un modal (personas, fecha, motivo)
 * que abre WhatsApp con todo en el mensaje. Con tabla de precio por grupo (y siempre en aventura) la caja solo
 * muestra el botón; sin tabla, muestra también el precio general.
 */
export default function PackageQuote({ price, priceInternational, pricePerPerson, title, kind = 'season', fixedDate }: PackageQuoteProps) {
  const tiers = useMemo(() => buildTiers(pricePerPerson), [pricePerPerson])
  const t = useDict().quote
  const dialogRef = useRef<HTMLDialogElement>(null)

  const openModalButton = (
    <li>
      <div className="submit-button">
        {/* Abre el modal (personas, fecha, motivo): es un paso previo, por eso flecha y no el ícono de WhatsApp */}
        <button type="button" className="main-btn primary-btn" onClick={() => dialogRef.current?.showModal()}>
          {t.openModal}
          <span className="whatsapp-icon package-quote__next-icon" aria-hidden>
            <i className="fas fa-arrow-right"></i>
          </span>
        </button>
      </div>
      <QuoteModal
        dialogRef={dialogRef}
        title={title}
        tiers={tiers}
        fixedDate={fixedDate}
        copy={{ eyebrow: MODAL_EYEBROW[kind](t), emoji: MODAL_EMOJI[kind] }}
      />
    </li>
  )

  if (kind === 'adventure' || tiers) return openModalButton

  return (
    <>
      <li><span><i className="fal fa-box-usd"></i>{priceInternational ? t.priceNational : t.priceFrom}<span>{price}</span></span></li>
      {priceInternational && <li><span><i className="fal fa-box-usd"></i>{t.priceInternational}<span>{priceInternational}</span></span></li>}
      {openModalButton}
    </>
  )
}

function PeopleStepper({ labelId, people, min, max, onChange, numberOnly = false, t }: {
  labelId: string
  t: QuoteText
  people: number
  min: number
  max: number
  onChange: (n: number) => void
  /** Solo el número ("4") en vez de "4 personas"; el lector de pantalla sigue oyendo "4 personas". */
  numberOnly?: boolean
}) {
  const peopleText = t.people(people)
  return (
    <div className="package-quote__stepper" role="group" aria-labelledby={labelId}>
      <button
        type="button"
        className="package-quote__btn"
        onClick={() => onChange(Math.max(min, people - 1))}
        disabled={people <= min}
        aria-label={t.lessPerson}
      >
        <i className="far fa-minus" aria-hidden></i>
      </button>
      <output className="package-quote__count" aria-live="polite" aria-label={numberOnly ? peopleText : undefined}>
        {numberOnly ? people : peopleText}
      </output>
      <button
        type="button"
        className="package-quote__btn"
        onClick={() => onChange(Math.min(max, people + 1))}
        disabled={people >= max}
        aria-label={t.morePerson}
      >
        <i className="far fa-plus" aria-hidden></i>
      </button>
    </div>
  )
}

/** Date → "15 de marzo de 2027" / "March 15, 2027". */
function formatDate(date: Date, locale: string): string {
  return date.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })
}

/** Como el calendario de los detalles de tour/paquete (theme.js): semana desde domingo, días en dos letras y "HOY". */
function calendarFormatters(t: QuoteText) {
  return {
    formatWeekdayName: (d: Date) => t.weekdays[d.getDay()],
    formatDay: (d: Date) => (d.toDateString() === new Date().toDateString() ? t.today : String(d.getDate())),
  }
}

/** "2026-12-20" → fecha local (new Date("2026-12-20") sería UTC y en México mostraría el día anterior). */
function parseYmd(value: string | undefined): Date | null {
  const m = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
}

/** Texto de la fecha fija: departureDate tal cual (o formateada si es YYYY-MM-DD); si no, el rango del calendario. */
function fixedDateLabel(fixed: FixedDate, fmt: (d: Date) => string): string {
  const text = fixed.text?.trim()
  if (text) {
    const asDate = parseYmd(text)
    return asDate ? fmt(asDate) : text
  }
  const start = parseYmd(fixed.start)
  const end = parseYmd(fixed.end)
  if (start && end && end.getTime() !== start.getTime()) return `${fmt(start)} – ${fmt(end)}`
  const single = start ?? end
  return single ? fmt(single) : ''
}

function startOfToday(): Date {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

/**
 * Modal de cotización de paquetes (aventura, emblemáticos y temporada): contador de personas, fecha de salida y motivo opcional;
 * abre WhatsApp con todo en el mensaje.
 */
function QuoteModal({ dialogRef, title, tiers, fixedDate, copy }: {
  dialogRef: RefObject<HTMLDialogElement>
  title: string
  tiers: Tier[] | null
  fixedDate?: FixedDate
  copy: { eyebrow: string; emoji: string }
}) {
  const { min: minPeople, max: maxPeople } = peopleRange(tiers, 30)
  const [name, setName] = useState('')
  const [people, setPeople] = useState(minPeople)
  const [departure, setDeparture] = useState<Date | undefined>()
  const [dateError, setDateError] = useState(false)
  const [reason, setReason] = useState('')
  const [otherReason, setOtherReason] = useState('')
  const titleId = useId()
  const nameId = useId()
  const peopleLabelId = useId()
  const today = useMemo(startOfToday, [])
  // Mes que se está viendo: los días grises de otros meses se ven pero no se pueden elegir
  const [month, setMonth] = useState(today)
  const isOtherMonth = (d: Date) => d.getMonth() !== month.getMonth() || d.getFullYear() !== month.getFullYear()
  const close = () => dialogRef.current?.close()
  const lang = useLang()
  const t = useDict().quote
  const fmt = (d: Date) => formatDate(d, t.dateLocale)

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!fixedDate && !departure) {
      setDateError(true)
      return
    }
    const fixedLabel = fixedDate ? fixedDateLabel(fixedDate, fmt) : ''
    // "Otro" sin texto se manda como "Otro": así el mensaje no pierde lo que se marcó en el modal
    const motive = reason === t.otherReason ? otherReason.trim() || t.otherReason : reason
    const message = [
      t.msgIntroNamed(name.trim()),
      '',
      `${copy.emoji} *${title.trim()}*`,
      `- ${t.msgPeople(people)}`,
      ...(fixedDate
        ? fixedLabel ? [`- ${t.msgDepartureDate}: ${fixedLabel}`] : []
        : departure ? [`- ${t.msgDate}: ${fmt(departure)}`] : []),
      ...(motive ? [`- ${t.msgReason}: ${motive}`] : []),
    ].join('\n')
    window.open(whatsappHref(message), '_blank', 'noopener,noreferrer')
    close()
  }

  // El modal se monta en <body>: dentro de la caja "Detalles del paquete" heredaba los estilos del tema
  // para `ul.info-list li span` (tamaño y peso de letra) y desacomodaba el calendario y la fecha elegida.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  if (!mounted) return null

  return createPortal(
    <dialog
      ref={dialogRef}
      className="quote-modal"
      aria-labelledby={titleId}
      // Clic fuera de la tarjeta (en el fondo oscuro) cierra el modal
      onClick={(e) => { if (e.target === e.currentTarget) close() }}
    >
      <form className="quote-modal__card" onSubmit={handleSubmit}>
        <div className="quote-modal__head">
          <div>
            <span className="quote-modal__eyebrow">{copy.eyebrow}</span>
            <h3 className="quote-modal__title" id={titleId}>{title}</h3>
          </div>
          <button type="button" className="quote-modal__close" onClick={close} aria-label={t.close}>
            <i className="far fa-times" aria-hidden></i>
          </button>
        </div>

        <div className="quote-modal__field">
          <label className="quote-modal__label" htmlFor={nameId}>{t.nameLabel}</label>
          <input
            id={nameId}
            type="text"
            className="quote-modal__input"
            placeholder={t.namePlaceholder}
            autoComplete="name"
            maxLength={60}
            required
            pattern=".*\S.*"
            title={t.nameHint}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <hr className="quote-modal__divider" />

        <div className="quote-modal__field">
          <span className="quote-modal__label" id={peopleLabelId}>{t.howMany}</span>
          <div className="quote-modal__people">
            <i className="fal fa-users" aria-hidden></i>
            <PeopleStepper labelId={peopleLabelId} people={people} min={minPeople} max={maxPeople} onChange={setPeople} numberOnly t={t} />
          </div>
        </div>

        {/* Temporada: la fecha es la del paquete, no se pregunta */}
        {!fixedDate && (
          <>
            <hr className="quote-modal__divider" />

            <fieldset className="quote-modal__field">
              <legend className="quote-modal__label">
                {t.whenLabel}
                <span className="quote-modal__subtitle">{t.whenHint}</span>
              </legend>
              {/* Tarjeta de fondo claro para que el calendario se distinga del resto del modal */}
              <div className="quote-modal__calendar-card">
                <DayPicker
                  className="quote-modal__calendar"
                  mode="single"
                  locale={lang === 'en' ? enUS : es}
                  weekStartsOn={0}
                  navLayout="around"
                  showOutsideDays
                  formatters={calendarFormatters(t)}
                  selected={departure}
                  onSelect={(d) => { setDeparture(d); if (d) setDateError(false) }}
                  month={month}
                  onMonthChange={setMonth}
                  disabled={[{ before: today }, isOtherMonth]}
                  startMonth={today}
                />
              </div>
              {/* Fecha elegida (o aviso si falta) en su propia caja, fuera del calendario */}
              <div className={`quote-modal__selection${dateError ? ' quote-modal__selection--error' : ''}`} aria-live="polite">
                {departure ? (
                  <>
                    <span>
                      <i className="far fa-calendar-alt" aria-hidden></i>
                      <span>{t.desiredDate} <strong>{fmt(departure)}</strong></span>
                    </span>
                    <button type="button" className="quote-modal__clear" onClick={() => setDeparture(undefined)}>{t.change}</button>
                  </>
                ) : dateError && (
                  <span role="alert">{t.dateError}</span>
                )}
              </div>
            </fieldset>
          </>
        )}

        <hr className="quote-modal__divider" />

        <fieldset className="quote-modal__field">
          <legend className="quote-modal__label">{t.reasonLabel} <em>{t.optional}</em></legend>
          <div className="quote-modal__chips">
            {t.reasons.map((r) => (
              <button
                key={r}
                type="button"
                className="quote-modal__chip"
                aria-pressed={reason === r}
                onClick={() => setReason((cur) => (cur === r ? '' : r))}
              >
                {r}
              </button>
            ))}
          </div>
          {reason === t.otherReason && (
            <textarea
              className="quote-modal__input quote-modal__textarea"
              rows={3}
              placeholder={t.otherPlaceholder}
              aria-label={t.otherAria}
              maxLength={200}
              value={otherReason}
              onChange={(e) => setOtherReason(e.target.value)}
              autoFocus
            />
          )}
        </fieldset>

        <button type="submit" className="main-btn primary-btn quote-modal__submit">
          <span className="quote-modal__submit-text">{t.continueWhatsapp}</span>
          <WhatsAppIcon className="whatsapp-icon" />
        </button>
      </form>
    </dialog>,
    document.body,
  )
}
